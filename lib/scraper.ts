import 'server-only'

export type SearchResult = { title: string; link: string; snippet: string; query: string }
export type QueryOutcome = { query: string; returned: number; error: string | null }
export type SearchOutcome = { results: SearchResult[]; queries: QueryOutcome[] }

// From September onwards most open calls are for NEXT year, so searching "2026" in
// December mostly finds events that have already happened.
const NOW = new Date()
const YEAR = NOW.getMonth() >= 8 ? NOW.getFullYear() + 1 : NOW.getFullYear()

export const SEARCH_QUERIES = [
  `hackathon Zimbabwe ${YEAR} apply`,
  'site:devpost.com hackathon Africa OR remote open',
  'site:zindi.africa competition',
  'Eight2Five Innovation Hub OR "Impact Hub Harare" call for applications',
  'free AI certification Microsoft Learn OR "AWS Educate" OR "Google Cloud skills boost"',
  `"Deep Learning Indaba" OR "UN Academic Impact" fellowship ${YEAR}`,
  'site:opportunitiesforafricans.com tech fellowship OR internship OR hackathon',
  `research fellowship African computer science graduates ${YEAR} deadline`,
]

// Social posts and directory listings are almost never a usable source page.
const BLOCKED_HOSTS = /(^|\.)(x\.com|twitter\.com|facebook\.com|instagram\.com|tiktok\.com|youtube\.com|youtu\.be|pinterest\.com|findglocal\.com|reddit\.com)$/i
export function isBlockedHost(raw: string): boolean {
  try {
    return BLOCKED_HOSTS.test(new URL(raw).hostname)
  } catch {
    return true
  }
}

export { canonicalizeUrl, hashUrl } from '@/lib/url'
import { canonicalizeUrl } from '@/lib/url'

type RawResult = { title: string; link: string; snippet: string }
type Provider = { name: 'serper' | 'tavily'; key: string }

/** Uses whichever search key is set. SEARCH_PROVIDER=serper|tavily forces a choice when both exist. */
function pickProvider(): Provider | null {
  const serper = process.env.SERPER_API_KEY
  const tavily = process.env.TAVILY_API_KEY
  const forced = process.env.SEARCH_PROVIDER
  if (forced === 'tavily' && tavily) return { name: 'tavily', key: tavily }
  if (forced === 'serper' && serper) return { name: 'serper', key: serper }
  if (serper) return { name: 'serper', key: serper }
  if (tavily) return { name: 'tavily', key: tavily }
  return null
}

async function searchOne(provider: Provider, q: string, recent = true): Promise<RawResult[]> {
  if (provider.name === 'serper') {
    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: { 'X-API-KEY': provider.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q, ...(recent ? { tbs: 'qdr:w' } : {}), num: 8 }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) throw new Error(`Serper ${res.status}`)
    const data = (await res.json()) as { organic?: { title: string; link: string; snippet?: string }[] }
    return (data.organic ?? []).map((r) => ({ title: r.title, link: r.link, snippet: r.snippet ?? '' }))
  }

  // Tavily. No time_range on purpose: it drops pages with no detectable publish date,
  // which includes many opportunity pages. Expired and already-seen items are filtered later.
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { Authorization: `Bearer ${provider.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: q, search_depth: 'basic', max_results: 8 }),
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`Tavily ${res.status}`)
  const data = (await res.json()) as { results?: { title: string; url: string; content?: string }[] }
  return (data.results ?? []).map((r) => ({ title: r.title, link: r.url, snippet: r.content ?? '' }))
}

/** One web search with no date filter (for research such as past winners). Throws if no search key is set. */
export async function searchWeb(q: string): Promise<RawResult[]> {
  const provider = pickProvider()
  if (!provider) throw new Error('No search key configured. Add SERPER_API_KEY or TAVILY_API_KEY to .env.local (or your Vercel env vars).')
  return searchOne(provider, q, false)
}

export async function searchOpportunities(): Promise<SearchOutcome> {
  const provider = pickProvider()
  if (!provider) {
    throw new Error(
      'No search key configured. Add SERPER_API_KEY or TAVILY_API_KEY to .env.local (or your Vercel env vars) to enable live scans.',
    )
  }

  const responses = await Promise.allSettled(SEARCH_QUERIES.map((q) => searchOne(provider, q)))

  const seen = new Set<string>()
  const results: SearchResult[] = []
  const queries: QueryOutcome[] = []
  responses.forEach((r, i) => {
    const query = SEARCH_QUERIES[i]
    if (r.status !== 'fulfilled') {
      queries.push({ query, returned: 0, error: r.reason instanceof Error ? r.reason.message : 'failed' })
      return
    }
    queries.push({ query, returned: r.value.length, error: null })
    for (const item of r.value) {
      if (!item.link || isBlockedHost(item.link)) continue
      const key = canonicalizeUrl(item.link)
      if (seen.has(key)) continue
      seen.add(key)
      results.push({ title: item.title, link: item.link, snippet: item.snippet, query })
    }
  })

  if (results.length === 0 && responses.every((r) => r.status === 'rejected')) {
    throw new Error(`All search queries failed. Check your ${provider.name === 'serper' ? 'SERPER_API_KEY' : 'TAVILY_API_KEY'}.`)
  }
  return { results, queries }
}

const MAX_PAGE_CHARS = 14_000

export async function fetchPageMarkdown(url: string, maxChars = MAX_PAGE_CHARS): Promise<string | null> {
  try {
    const headers: Record<string, string> = { Accept: 'text/plain' }
    if (process.env.JINA_API_KEY) headers.Authorization = `Bearer ${process.env.JINA_API_KEY}`
    const res = await fetch(`https://r.jina.ai/${url}`, {
      headers,
      signal: AbortSignal.timeout(25_000),
    })
    if (!res.ok) return null
    const text = await res.text()
    return text.slice(0, maxChars)
  } catch {
    return null
  }
}
