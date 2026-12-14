/** Plain-English next steps for the things that go wrong in a scan. Order matters: specific rules first. */
const RULES: [RegExp, string][] = [
  [/Daily manual scan limit/i, 'You can run 10 manual scans a day. The automatic scan still runs every morning at 07:00.'],
  [
    /NO AI KEY/,
    'The running app cannot see your AI key, even if it is in .env.local. Fully stop the app (close its terminal window), run pnpm dev again, and open the address it prints. Run pnpm run doctor to confirm the key is detected.',
  ],
  [
    /SERPER|TAVILY|search key/i,
    'Live scans need a search key. Add SERPER_API_KEY (serper.dev) or TAVILY_API_KEY (tavily.com, free, no card) to .env.local, then stop and restart pnpm dev.',
  ],
  [
    /\b404\b|not found|no longer available|requires prior/i,
    'Google does not offer that AI model to your key. Add GOOGLE_MODEL=gemini-3.5-flash-lite to .env.local, then stop and restart pnpm dev.',
  ],
  [
    /\b429\b|quota|rate.?limit|resource.?exhausted/i,
    "Google's free AI limit was reached (about 15 requests a minute, 500 a day). Wait a minute and try again.",
  ],
  [
    /unauthenticated|authenticat|unauthori[sz]ed|\b401\b|\b403\b|api key|permission/i,
    'The AI step was rejected. Check GOOGLE_GENERATIVE_AI_API_KEY (or AI_GATEWAY_API_KEY) in .env.local, then restart pnpm dev.',
  ],
  [/fetch failed|network|timed? ?out|timeout|ENOTFOUND|ECONN/i, 'A network request failed. Check your connection and try again.'],
]

export function scanHint(error: string): string {
  for (const [pattern, hint] of RULES) if (pattern.test(error)) return hint
  return 'Open Insights → Source health to see the full scan history.'
}

/** Why a scan that finished may still have added nothing, read from its own summary line. */
export function zeroHint(summary: string): string {
  const n = (label: string) => Number(summary.match(new RegExp(`(\\d+) ${label}`))?.[1] ?? 0)
  if (n('candidates') === 0) return 'Nothing was found to read. Check your search key (TAVILY_API_KEY or SERPER_API_KEY), your connection, and config/sources.json.'
  if (n('pages read') === 0) return 'Every result was already in your list. Try again tomorrow, when new pages appear.'
  if (n('expired') >= n('pages read') / 2) return 'Most pages were for events that have already closed. That is normal outside peak season; check again in a few days.'
  if (n('not relevant') >= n('pages read') / 2) return 'Most pages were not real, open opportunities. Open Insights → Source health to see which searches are weak.'
  if (n('duplicate') > 0) return 'What it found was already in your list under another address, so nothing new was added.'
  return 'Open Insights → Source health to see how each search performed.'
}
