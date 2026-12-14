import assert from 'node:assert/strict'
import { rankWeek } from '../lib/briefing'
import { computeAnalytics } from '../lib/analytics'
import { isValidSlug, LINKEDIN_RE, makeSlug } from '../lib/card'
import type { Opportunity } from '../lib/types'

const NOW = Date.UTC(2026, 11, 10, 8, 0, 0)
const H = 3_600_000
let n = 0
function opp(over: Partial<Opportunity>): Opportunity {
  n++
  return {
    id: `id${n}`, user_id: 'u', title: `Opp ${n}`, category: 'Hackathon', organizer: null, location_mode: 'Remote',
    deadline: new Date(NOW + 48 * H).toISOString(), requirements: ['a', 'b', 'c'], checked_requirements: [0],
    prize_or_value: null, fit_score: 70, fit_reasoning: null, fit_breakdown: null, prep: null, tailored_pitch: null,
    apply_url: 'https://x.test', status: 'discovered', saved: false, source: 'manual',
    discovered_at: new Date(NOW).toISOString(), updated_at: new Date(NOW).toISOString(), ...over,
  }
}
const test = (name: string, fn: () => void) => { fn(); console.log('ok  ', name) }

test('briefing: excludes expired, far-future, submitted and won', () => {
  const list = [
    opp({ deadline: new Date(NOW - H).toISOString() }),
    opp({ deadline: new Date(NOW + 20 * 24 * H).toISOString() }),
    opp({ status: 'submitted' }),
    opp({ status: 'won' }),
    opp({ title: 'keep' }),
  ]
  const out = rankWeek(list, NOW)
  assert.equal(out.length, 1)
  assert.equal(out[0].opp.title, 'keep')
})

test('briefing: sooner deadline beats higher fit when gap is large', () => {
  const soon = opp({ title: 'soon', fit_score: 60, deadline: new Date(NOW + 10 * H).toISOString() })
  const later = opp({ title: 'later', fit_score: 95, deadline: new Date(NOW + 12 * 24 * H).toISOString() })
  assert.equal(rankWeek([later, soon], NOW)[0].opp.title, 'soon')
})

test('briefing: limit and rolling items rank below urgent ones', () => {
  const list = [opp({ title: 'rolling', deadline: null, fit_score: 70 }), ...Array.from({ length: 5 }, () => opp({ fit_score: 70 }))]
  const out = rankWeek(list, NOW, { limit: 3 })
  assert.equal(out.length, 3)
  assert.ok(!out.some((i) => i.opp.title === 'rolling'))
})

test('briefing: samples can be excluded (used for Telegram)', () => {
  const out = rankWeek([opp({ source: 'sample' })], NOW, { includeSamples: false })
  assert.equal(out.length, 0)
})

test('briefing: reason counts open checklist items', () => {
  const out = rankWeek([opp({})], NOW)
  assert.match(out[0].reason, /2 of 3 checklist items open/)
  assert.match(out[0].reason, /Closes in 2d/)
})

test('analytics: funnel is monotonically non-increasing and ignores samples', () => {
  const list = [
    opp({ status: 'discovered' }), opp({ status: 'shortlisted' }), opp({ status: 'drafting' }),
    opp({ status: 'submitted' }), opp({ status: 'won' }), opp({ status: 'won', source: 'sample' }),
  ]
  const a = computeAnalytics(list)
  assert.equal(a.total, 5)
  assert.equal(a.excludedSamples, 1)
  assert.deepEqual(a.funnel.map((f) => f.reached), [5, 4, 3, 2, 1])
  assert.equal(a.funnel[0].pctOfTotal, 100)
  assert.equal(a.lowSample, true)
})

test('analytics: fit buckets partition all opportunities', () => {
  const list = [opp({ fit_score: 40 }), opp({ fit_score: 65 }), opp({ fit_score: 84 }), opp({ fit_score: 85, status: 'submitted' }), opp({ fit_score: 100, status: 'won' })]
  const a = computeAnalytics(list)
  assert.deepEqual(a.fitBuckets.map((b) => b.total), [1, 2, 2])
  assert.equal(a.fitBuckets.reduce((s, b) => s + b.total, 0), 5)
  assert.equal(a.fitBuckets[2].submittedPlus, 2)
  assert.equal(a.fitBuckets[2].won, 1)
})

test('analytics: empty input does not divide by zero', () => {
  const a = computeAnalytics([])
  assert.equal(a.total, 0)
  assert.ok(a.funnel.every((f) => f.pctOfTotal === 0))
  assert.equal(a.avgFit.submittedPlus, null)
})

test('card: slug generation and validation', () => {
  const s = makeSlug('Tendai Moyo-Ncube')
  assert.ok(isValidSlug(s), s)
  assert.match(s, /^tendai-moyo-ncube-/)
  assert.ok(isValidSlug(makeSlug('')))
  assert.ok(isValidSlug(makeSlug('Ñandú Ångström')))
  assert.equal(isValidSlug('../etc/passwd'), false)
  assert.equal(isValidSlug('A_B'), false)
  assert.equal(isValidSlug('ab'), false)
})

test('card: linkedin url must be a real linkedin profile', () => {
  assert.ok(LINKEDIN_RE.test('https://www.linkedin.com/in/tendai-moyo'))
  assert.ok(LINKEDIN_RE.test('https://linkedin.com/in/tendai-moyo/'))
  assert.equal(LINKEDIN_RE.test('http://linkedin.com/in/x1'), false)
  assert.equal(LINKEDIN_RE.test('https://linkedin.com.evil.com/in/abc'), false)
  assert.equal(LINKEDIN_RE.test('javascript:alert(1)'), false)
})

import { profileSchema } from '../lib/profile-schema'
const base = { skills: ['a'], card_enabled: true }
test('profile schema: accepts valid card fields, maps empty strings to null', () => {
  const r = profileSchema.safeParse({ ...base, linkedin_url: 'https://www.linkedin.com/in/tendai-moyo', card_looking_for: '' })
  assert.ok(r.success)
  assert.equal(r.data.card_looking_for, null)
  const r2 = profileSchema.safeParse({ linkedin_url: '' })
  assert.ok(r2.success && r2.data.linkedin_url === null)
})
test('profile schema: rejects bad linkedin, long text and unknown keys (slug cannot be set by client)', () => {
  assert.equal(profileSchema.safeParse({ linkedin_url: 'https://evil.com/in/x' }).success, false)
  assert.equal(profileSchema.safeParse({ card_looking_for: 'x'.repeat(241) }).success, false)
  assert.equal(profileSchema.safeParse({ card_slug: 'admin' }).success, false)
  assert.equal(profileSchema.safeParse({ id: 'someone-else' }).success, false)
})
