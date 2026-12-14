import assert from 'node:assert/strict'
import { scanHint, zeroHint } from '../lib/scan-hints'

const test = (name: string, fn: () => void) => { fn(); console.log('ok  ', name) }

test('each real error we have seen maps to the right advice', () => {
  const cases: [string, RegExp][] = [
    ['Daily manual scan limit reached. The cron scan still runs at 07:00 CAT.', /10 manual scans/],
    ['The AI step failed for all 12 pages. Using: NO AI KEY: the running server cannot see GOOGLE_GENERATIVE_AI_API_KEY', /cannot see your AI key/],
    ['No search key configured. Add SERPER_API_KEY or TAVILY_API_KEY', /search key/],
    ['The AI step failed for all 12 pages. Using: Google Gemini (gemini-2.5-flash-lite). First error: Not Found 404', /GOOGLE_MODEL/],
    ['The AI step failed for all 12 pages. Using: Google Gemini (x). First error: 429 RESOURCE_EXHAUSTED quota exceeded', /free AI limit/],
    ['The AI step failed for all 12 pages. Using: Vercel AI Gateway. First error: Unauthenticated request to AI Gateway.', /AI step was rejected/],
    ['TypeError: fetch failed', /network request failed/],
  ]
  for (const [error, expected] of cases) assert.match(scanHint(error), expected, error)
})

test('a generic "AI step failed" with no known cause does not claim a bad key', () => {
  assert.match(scanHint('The AI step failed for all 3 pages. First error: model overloaded'), /Source health/)
})

test('zeroHint reads the summary line and explains the zero', () => {
  assert.match(zeroHint('Done: 0 new · 0 candidates · 0 already known · 0 pages read'), /Nothing was found/)
  assert.match(zeroHint('Done: 0 new · 30 candidates · 30 already known · 0 pages read'), /already in your list/)
  assert.match(zeroHint('Done: 0 new · 40 candidates · 0 already known · 12 pages read · 12 analysed · 0 kept · 9 expired'), /already closed/)
  assert.match(zeroHint('Done: 0 new · 40 candidates · 0 already known · 12 pages read · 12 analysed · 0 kept · 10 not relevant'), /not real, open/)
  assert.match(zeroHint('Done: 0 new · 40 candidates · 0 already known · 12 pages read · 12 analysed · 3 kept · 2 duplicates skipped'), /another address/)
})
