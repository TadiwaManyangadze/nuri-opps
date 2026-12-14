import raw from '@/config/sources.json'
import { canonicalizeUrl, fetchPageMarkdown, isBlockedHost, type QueryOutcome, type SearchResult } from '@/lib/scraper'
import type { Profile } from '@/lib/types'

export type SourceType = 'feed' | 'listing' | 'page'
export type Source = { name: string; url: string; type: SourceType; pathIncludes?: string; maxItems?: number }
export type Candidate = { title: string; link: string; snippet: string; published?: number }

const DEFAULT_MAX_ITEMS = 6
const MAX_FEED_AGE_DAYS = 90
const UA = 'Mozilla/5.0 (compatible; NuriOpps/1.0; personal opportunity tracker)'

export const SOURCES: Source[] = (raw as { sources: Source[] }).sources

/* ------------------------------------------------------------------ parsing (pure) */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ndash: '–', mdash: '—', hellip: '…' }
export function decodeEntities(s: string) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)
}
const stripTags = (s: string) => decodeEntities(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
const unCdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')

function tag(block: string, name: string) {
  const m = block.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i'))
  return m ? unCdata(m[1]).trim() : ''
}

/** RSS 2.0 <item> and Atom <entry>. */
export function parseFeed(xml: string): Candidate[] {
  const out: Candidate[] = []
  for (const m of xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)) {
    const block = m[0]
    const title = stripTags(tag(block, 'title'))
    let link = tag(block, 'link')
    if (!link) link = block.match(/<link\b[^>]*\bhref=["']([^"']+)["']/i)?.[1] ?? ''
    link = decodeEntities(link.trim())
    if (!title || !/^https?:\/\//i.test(link)) continue
    const dateText = tag(block, 'pubDate') || tag(block, 'published') || tag(block, 'updated')
    const t = dateText ? Date.parse(dateText) : NaN
    const snippet = stripTags(tag(block, 'description') || tag(block, 'summary') || tag(block, 'content')).slice(0, 400)
    out.push({ title, link, snippet, published: Number.isNaN(t) ? undefined : t })
  }
  return out
}

const hostOf = (u: string) => new URL(u).hostname.toLowerCase().replace(/^www\./, '')
const rootOf = (host: string) => host.split('.').slice(-2).join('.')
/** Same site, including subdomains (xyz.devpost.com counts as devpost.com). */
export function sameSite(a: string, b: string) {
  try {
    const [ha, hb] = [hostOf(a), hostOf(b)]
    return ha === hb || rootOf(ha) === rootOf(hb)
  } catch {
    return false
  }
}

const JUNK_PATH = /\/(about|login|log-in|signin|sign-in|signup|register|pricing|privacy|terms|contact|search|tag|tags|category|categories|author|page|feed|wp-content|wp-json|cart|account|donate)(\/|$|\?)|\.(jpg|jpeg|png|gif|svg|webp|pdf|zip|css|js|ico)(\?|$)/i

/** Links from HTML <a href> or markdown [text](url), resolved against the page address. */
export function extractLinks(body: string, base: string): Candidate[] {
  const found: Candidate[] = []
  const push = (href: string, text: string) => {
    try {
      const url = new URL(decodeEntities(href.trim()), base)
      if (!/^https?:$/.test(url.protocol)) return
      url.hash = ''
      found.push({ title: text, link: url.toString(), snippet: '' })
    } catch {
      /* ignore malformed links */
    }
  }
  for (const m of body.matchAll(/<a\b[^>]*\bhref=["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) push(m[1], stripTags(m[2]))
  for (const m of body.matchAll(/\[([^\]]{2,200})\]\((https?:[^)\s]+)\)/g)) push(m[2], stripTags(m[1]))
  const seen = new Set<string>()
  return found.filter((c) => {
    const key = canonicalizeUrl(c.link)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const slugTitle = (u: string) => decodeURIComponent(new URL(u).pathname.split('/').filter(Boolean).pop() ?? '').replace(/[-_]+/g, ' ')

/* ------------------------------------------------------------------ ranking (pure) */

const GENERIC = [
  'hackathon', 'competition', 'challenge', 'fellowship', 'scholarship', 'research', 'call for', 'paper', 'workshop', 'summit', 'conference',
  'bootcamp', 'accelerator', 'grant', 'internship', 'certificat', 'training', 'programme', 'program', 'innovation', 'startup', 'ai ', ' ai',
  'machine learning', 'data', 'software', 'developer', 'tech', 'cyber', 'cloud', 'indaba', 'bevisioneers',
]

export function profileTerms(profile: Pick<Profile, 'skills' | 'tech_stack' | 'interests'>) {
  const phrases = [...profile.skills, ...profile.tech_stack, ...profile.interests].map((t) => t.toLowerCase().trim()).filter((t) => t.length >= 3)
  const words = phrases.flatMap((p) => p.split(/[^a-z0-9+#.]+/)).filter((w) => w.length >= 4)
  return [...new Set([...phrases, ...words])]
}

/** Higher = more likely to matter to this person. Zero means "no signal": the item is skipped. */
export function titleScore(text: string, terms: string[]) {
  const t = ` ${text.toLowerCase()} `
  let score = 0
  for (const g of GENERIC) if (t.includes(g)) score += 2
  for (const term of terms) if (t.includes(term)) score += 3
  return score
}

/* ------------------------------------------------------------------ gathering */

type Deps = {
  fetchText: (url: string) => Promise<string>
  fetchMarkdown: (url: string) => Promise<string | null>
  now: () => number
}

const defaultDeps: Deps = {
  fetchText: async (url) => {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
      signal: AbortSignal.timeout(15_000),
      redirect: 'follow',
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.text()).slice(0, 2_000_000)
  },
  fetchMarkdown: (url) => fetchPageMarkdown(url, 80_000),
  now: Date.now,
}

async function collect(source: Source, deps: Deps): Promise<{ raw: number; items: Candidate[] }> {
  if (source.type === 'page') return { raw: 1, items: [{ title: source.name, link: source.url, snippet: '' }] }

  let items: Candidate[]
  if (source.type === 'feed') {
    const xml = await deps.fetchText(source.url)
    items = parseFeed(xml)
    if (items.length === 0) throw new Error('No feed items found. Is this an RSS/Atom address?')
    const cutoff = deps.now() - MAX_FEED_AGE_DAYS * 86_400_000
    items = items.filter((i) => i.published === undefined || i.published >= cutoff)
  } else {
    try {
      items = extractLinks(await deps.fetchText(source.url), source.url)
    } catch {
      items = []
    }
    if (items.length < 3) {
      // Many modern sites render their lists with JavaScript; the page reader handles those.
      const md = await deps.fetchMarkdown(source.url)
      if (!md) throw new Error('Could not read the page')
      items = extractLinks(md, source.url)
    }
    items = items
      .filter((i) => sameSite(i.link, source.url) && !isBlockedHost(i.link))
      .filter((i) => canonicalizeUrl(i.link) !== canonicalizeUrl(source.url))
      .filter((i) => !JUNK_PATH.test(new URL(i.link).pathname + new URL(i.link).search))
      .filter((i) => !source.pathIncludes || i.link.includes(source.pathIncludes))
      .map((i) => ({ ...i, title: i.title.length >= 12 ? i.title : slugTitle(i.link) || i.title }))
  }
  return { raw: items.length, items }
}

/**
 * Candidate pages from the user's trusted sources. A failing source never stops the scan:
 * it is reported as an error row in Source health.
 */
export async function gatherTrustedCandidates(
  profile: Pick<Profile, 'skills' | 'tech_stack' | 'interests'>,
  sources: Source[] = SOURCES,
  deps: Deps = defaultDeps,
): Promise<{ results: SearchResult[]; queries: QueryOutcome[] }> {
  const terms = profileTerms(profile)
  const settled = await Promise.allSettled(sources.map((s) => collect(s, deps)))
  const results: SearchResult[] = []
  const queries: QueryOutcome[] = []
  const seen = new Set<string>()

  settled.forEach((r, i) => {
    const source = sources[i]
    const query = `source: ${source.name}`
    if (r.status === 'rejected') {
      queries.push({ query, returned: 0, error: r.reason instanceof Error ? r.reason.message : 'failed' })
      return
    }
    queries.push({ query, returned: r.value.raw, error: null })

    const ranked =
      source.type === 'page'
        ? r.value.items
        : r.value.items
            .map((item, idx) => ({ item, idx, score: titleScore(`${item.title} ${item.snippet}`, terms) }))
            .filter((x) => x.score > 0)
            .sort((a, b) => b.score - a.score || a.idx - b.idx)
            .map((x) => x.item)
            .slice(0, source.maxItems ?? DEFAULT_MAX_ITEMS)

    for (const item of ranked) {
      if (isBlockedHost(item.link)) continue
      const key = canonicalizeUrl(item.link)
      if (seen.has(key)) continue
      seen.add(key)
      results.push({ title: item.title, link: item.link, snippet: item.snippet, query })
    }
  })
  return { results, queries }
}
