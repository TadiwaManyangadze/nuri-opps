import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { extractOpportunity } from '@/lib/gemini'
import { aiMinIntervalMs, createPacer, describeAi } from '@/lib/model'
import { fetchPageMarkdown, hashUrl, searchOpportunities, type QueryOutcome, type SearchResult } from '@/lib/scraper'
import { dropDuplicates } from '@/lib/dedupe'
import { gatherTrustedCandidates } from '@/lib/sources'
import { formatDigest, isTelegramConfigured, sendTelegramMessage } from '@/lib/telegram'
import type { Profile, QueryStat, ScanProgressEvent } from '@/lib/types'

type RunScanOptions = {
  supabase: SupabaseClient
  profile: Profile
  trigger: 'cron' | 'manual'
  maxPages?: number
  onProgress?: (event: ScanProgressEvent) => void
}

const CONCURRENCY = 3

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>) {
  const results: R[] = []
  let index = 0
  async function worker() {
    while (index < items.length) {
      const current = index++
      results[current] = await fn(items[current])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

export async function runScan({
  supabase,
  profile,
  trigger,
  maxPages = 20,
  onProgress,
}: RunScanOptions) {
  const userId = profile.id
  const emit = (event: ScanProgressEvent) => onProgress?.(event)

  const { data: log } = await supabase
    .from('scan_logs')
    .insert({ user_id: userId, trigger })
    .select('id')
    .single()

  const finish = async (fields: Record<string, unknown>) => {
    if (!log) return
    await supabase
      .from('scan_logs')
      .update({ ...fields, finished_at: new Date().toISOString() })
      .eq('id', log.id)
      .eq('user_id', userId)
  }

  try {
    emit({ type: 'stage', stage: 'Reading your trusted sources and searching the web', progress: 8 })
    const [searchRun, trustedRun] = await Promise.allSettled([searchOpportunities(), gatherTrustedCandidates(profile)])
    const trusted = trustedRun.status === 'fulfilled' ? trustedRun.value : { results: [] as SearchResult[], queries: [] as QueryOutcome[] }
    if (searchRun.status === 'rejected' && trusted.results.length === 0) throw searchRun.reason
    const search =
      searchRun.status === 'fulfilled'
        ? searchRun.value
        : {
            results: [] as SearchResult[],
            queries: [{ query: 'web search', returned: 0, error: searchRun.reason instanceof Error ? searchRun.reason.message : 'failed' }] as QueryOutcome[],
          }
    // Trusted sources come first so they win ties for the page budget.
    const seenLinks = new Set<string>()
    const results = [...trusted.results, ...search.results].filter((r) => {
      const key = hashUrl(r.link)
      if (seenLinks.has(key)) return false
      seenLinks.add(key)
      return true
    })
    const queries = [...trusted.queries, ...search.queries]

    emit({ type: 'stage', stage: 'Deduplicating', detail: `${results.length} results`, progress: 20 })
    const { data: existing } = await supabase
      .from('opportunities')
      .select('url_hash, title, apply_url')
      .eq('user_id', userId)
    const existingRows = (existing ?? []) as { url_hash: string; title: string; apply_url: string }[]
    const known = new Set(existingRows.map((r) => r.url_hash))
    // Pages the AI already rejected recently. If the table is missing (SQL not run yet) the scan still works.
    let memoryOk = true
    {
      const since = new Date(Date.now() - 90 * 86_400_000).toISOString()
      const { data: seenRows, error: seenError } = await supabase
        .from('scan_seen')
        .select('url_hash, verdict, seen_at')
        .eq('user_id', userId)
        .gte('seen_at', since)
      if (seenError) {
        memoryOk = false
        console.warn('[nuriopps] scan_seen unavailable (run supabase/schema.sql):', seenError.message)
      }
      const irrelevantSince = Date.now() - 30 * 86_400_000
      for (const row of (seenRows ?? []) as { url_hash: string; verdict: string; seen_at: string }[]) {
        if (row.verdict === 'expired' || new Date(row.seen_at).getTime() >= irrelevantSince) known.add(row.url_hash)
      }
    }
    const unseen = results.filter((r) => !known.has(hashUrl(r.link)))
    // Round-robin across queries so one query cannot use up the whole page budget.
    const byQuery = new Map<string, typeof unseen>()
    for (const r of unseen) byQuery.set(r.query, [...(byQuery.get(r.query) ?? []), r])
    const lanes = [...byQuery.values()]
    const interleaved: typeof unseen = []
    for (let i = 0; interleaved.length < unseen.length; i++) {
      for (const lane of lanes) if (lane[i]) interleaved.push(lane[i])
    }
    const fresh = interleaved.slice(0, maxPages)

    const pace = createPacer(aiMinIntervalMs())
    let completed = 0
    const failures: string[] = []
    const extracted = await mapWithConcurrency(fresh, CONCURRENCY, async (result) => {
      let data = null
      const failuresBefore = failures.length
      try {
        const markdown = await fetchPageMarkdown(result.link)
        const content = markdown ?? `${result.title}\n\n${result.snippet}`
        await pace()
        data = await extractOpportunity({ url: result.link, pageMarkdown: content, profile })
      } catch (error) {
        console.error('[nuriopps] extraction failed for', result.link, error)
        failures.push(error instanceof Error ? error.message : 'unknown error')
      }
      completed++
      emit({
        type: 'stage',
        stage: 'Reading & scoring',
        detail: `${completed}/${fresh.length} · ${new URL(result.link).hostname}`,
        progress: 20 + Math.round((completed / Math.max(fresh.length, 1)) * 65),
      })
      if (!data && failures.length === failuresBefore) failures.push('No data was extracted from the page')
      return data ? { data, sourceUrl: result.link, query: result.query } : null
    })

    // If the AI step failed for EVERY page, that is a setup problem (key, quota), not "no results".
    if (fresh.length > 0 && failures.length === fresh.length) {
      throw new Error(`The AI step failed for all ${fresh.length} pages. Using: ${describeAi()}. First error: ${failures[0].slice(0, 200)}`)
    }

    const now = Date.now()
    const valid = extracted.filter((e): e is NonNullable<typeof e> => e !== null)
    const notRelevantCount = valid.filter(({ data }) => !data.is_relevant).length
    const isOpen = ({ data }: (typeof valid)[number]) =>
      !data.is_expired && (!data.deadline || new Date(data.deadline).getTime() > now)
    const expiredCount = valid.filter((e) => e.data.is_relevant && !isOpen(e)).length
    const kept = valid.filter((e) => e.data.is_relevant && isOpen(e))

    if (memoryOk) {
      const verdicts = valid
        .filter((e) => !(e.data.is_relevant && isOpen(e)))
        .map((e) => ({
          user_id: userId,
          url_hash: hashUrl(e.sourceUrl),
          verdict: e.data.is_relevant ? 'expired' : 'irrelevant',
          seen_at: new Date().toISOString(),
        }))
      if (verdicts.length > 0) {
        const { error: memError } = await supabase.from('scan_seen').upsert(verdicts, { onConflict: 'user_id,url_hash' })
        if (memError) console.warn('[nuriopps] could not save scan memory:', memError.message)
      }
    }

    const candidateRows = kept.map(({ data, sourceUrl }) => {
      const applyUrl = /^https?:\/\//.test(data.apply_url) ? data.apply_url : sourceUrl
      const deadline = data.deadline && !Number.isNaN(Date.parse(data.deadline))
        ? new Date(data.deadline).toISOString()
        : null
      return {
        user_id: userId,
        title: data.title.slice(0, 200),
        category: data.category,
        organizer: data.organizer.slice(0, 120),
        location_mode: data.location_mode,
        deadline,
        requirements: data.requirements.slice(0, 8),
        prize_or_value: data.prize_or_value.slice(0, 160),
        fit_score: Math.min(100, Math.max(1, Math.round(data.fit_score))),
        fit_reasoning: data.fit_reasoning,
        fit_breakdown: data.fit_breakdown,
        tailored_pitch: data.tailored_pitch,
        apply_url: applyUrl,
        url_hash: hashUrl(sourceUrl),
        source: trigger,
      }
    })

    // The same opportunity is often published at several addresses: keep one copy.
    const { kept: rows, dropped: duplicates } = dropDuplicates(candidateRows, existingRows)

    // Per-query yield, shown in the Source health panel.
    const queryStats: QueryStat[] = queries.map((q) => ({
      query: q.query,
      returned: q.returned,
      error: q.error,
      new: unseen.filter((r) => r.query === q.query).length,
      read: fresh.filter((r) => r.query === q.query).length,
      relevant: kept.filter((k) => k.query === q.query).length,
    }))

    emit({ type: 'stage', stage: 'Saving to pipeline', detail: `${rows.length} relevant`, progress: 90 })
    let added = 0
    if (rows.length > 0) {
      const { data: inserted, error } = await supabase
        .from('opportunities')
        .upsert(rows, { onConflict: 'user_id,url_hash', ignoreDuplicates: true })
        .select('id')
      if (error) throw new Error(error.message)
      added = inserted?.length ?? 0
    }

    await supabase
      .from('profiles')
      .update({ last_scan_at: new Date().toISOString() })
      .eq('id', userId)

    if (added > 0 && profile.telegram_enabled && profile.telegram_chat_id && isTelegramConfigured()) {
      emit({ type: 'stage', stage: 'Sending Telegram digest', progress: 96 })
      try {
        await sendTelegramMessage(profile.telegram_chat_id, formatDigest(rows))
      } catch (error) {
        console.error('[nuriopps] telegram digest failed', error)
      }
    }

    const summary = [
      `${added} new`,
      `${results.length} candidates`,
      `${results.length - unseen.length} already known`,
      `${fresh.length} pages read`,
      `${valid.length} analysed`,
      `${kept.length} kept`,
      notRelevantCount ? `${notRelevantCount} not relevant` : null,
      expiredCount ? `${expiredCount} expired` : null,
      duplicates ? `${duplicates} duplicate${duplicates === 1 ? '' : 's'} skipped` : null,
      failures.length ? `${failures.length} failed` : null,
    ]
      .filter(Boolean)
      .join(' · ')

    await finish({
      status: 'success',
      results_found: results.length,
      opportunities_added: added,
      message: summary,
      query_stats: queryStats,
    })
    emit({ type: 'done', added, found: results.length, progress: 100, summary })
    return { added, found: results.length }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Scan failed'
    await finish({ status: 'error', message: message.slice(0, 500) })
    emit({ type: 'error', message })
    throw error
  }
}
