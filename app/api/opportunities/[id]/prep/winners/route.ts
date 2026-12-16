import { z } from 'zod'
import { extractWinners } from '@/lib/gemini'
import { eventNameOf, groundWinners, rankWinnerCandidates, winnerQueries } from '@/lib/prep'
import { fetchPageMarkdown, isBlockedHost, searchWeb } from '@/lib/scraper'
import { getSessionContext, unauthorized } from '@/lib/session'
import { canonicalizeUrl } from '@/lib/url'

export const maxDuration = 60

const MAX_PAGES = 4

/**
 * Looks for winners of earlier editions: web search, read the best pages, let the AI list only what
 * those pages name. Every winner keeps the link to the page it came from.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, user } = await getSessionContext()
  if (!user) return unauthorized()
  if (!z.uuid().safeParse(id).success) return Response.json({ error: 'Invalid id' }, { status: 400 })

  const { data: opp } = await supabase
    .from('opportunities')
    .select('title, apply_url')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle()
  if (!opp) return Response.json({ error: 'Not found' }, { status: 404 })

  const now = Date.now()
  const searches = await Promise.allSettled(winnerQueries(opp.title, now).map((q) => searchWeb(q)))
  if (searches.every((s) => s.status === 'rejected')) {
    const reason = (searches[0] as PromiseRejectedResult).reason
    return Response.json({ error: reason instanceof Error ? reason.message : 'Search failed' }, { status: 422 })
  }

  const found = searches.flatMap((s) => (s.status === 'fulfilled' ? s.value : [])).filter((r) => !isBlockedHost(r.link))
  const ranked = rankWinnerCandidates(found, MAX_PAGES)
  // The event's own page often links to or lists last year's winners, so read it too.
  const own = canonicalizeUrl(opp.apply_url)
  const urls = [opp.apply_url, ...ranked.map((r) => r.link)]
    .filter((u) => !isBlockedHost(u))
    .filter((u, i, all) => all.findIndex((x) => canonicalizeUrl(x) === canonicalizeUrl(u)) === i) // each page once
    .slice(0, MAX_PAGES + 1)
  const titles = new Map(ranked.map((r) => [canonicalizeUrl(r.link), r.title]))

  const fetched = await Promise.allSettled(urls.map((u) => fetchPageMarkdown(u, 12_000)))
  const pages = urls
    .map((url, i) => ({ url, title: titles.get(canonicalizeUrl(url)) ?? (canonicalizeUrl(url) === own ? opp.title : url), text: fetched[i].status === 'fulfilled' ? fetched[i].value : null }))
    .filter((p): p is { url: string; title: string; text: string } => Boolean(p.text && p.text.length > 200))
    .map((p, i) => ({ ...p, n: i + 1 }))

  if (pages.length === 0) {
    return Response.json(groundWinners({ found: false, edition: null, winners: [], patterns: [] }, [], now))
  }

  try {
    const raw = await extractWinners({ eventName: eventNameOf(opp.title), pages })
    return Response.json(groundWinners(raw, pages.map((p) => ({ title: p.title, url: p.url })), now))
  } catch (error) {
    console.error('[nuriopps] winners lookup failed', error)
    return Response.json({ error: 'The AI could not read those pages right now. Try again in a minute.' }, { status: 502 })
  }
}
