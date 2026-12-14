import assert from 'node:assert/strict'
import { dropDuplicates, duplicateGroups, isDuplicate, pickKeeper, titleTokens } from '../lib/dedupe'

const test = (name: string, fn: () => void) => { fn(); console.log('ok  ', name) }
const o = (title: string, url = 'https://x.test/' + Math.random()) => ({ title, apply_url: url })

test('the same call published three ways is one opportunity', () => {
  const a = o('Deep Learning Indaba 2027: Call for Papers', 'https://deeplearningindaba.com/2027/call-for-papers/')
  const b = o('Call for Papers: Deep Learning Indaba 2027', 'https://www.ai4d.ai/calls/call-for-papers-deep-learning-indaba-2027')
  const c = o('Call for Papers – Deep Learning Indaba 2027 (Research in Africa Showcase)', 'https://aggregator.test/indaba-cfp')
  assert.ok(isDuplicate(a, b))
  assert.ok(isDuplicate(a, c) || isDuplicate(b, c))
  assert.equal(duplicateGroups([a, b, c]).length, 1)
})

test('an event page and its call are kept separate; short names never merge by containment', () => {
  assert.equal(isDuplicate(o('Deep Learning Indaba 2027'), o('Deep Learning Indaba 2027 Call for Papers')), false)
  assert.equal(isDuplicate(o('Google Cloud Skills Boost'), o('Google Cloud Skills Boost: Generative AI Learning Path')), false)
})

test('different editions are NOT duplicates', () => {
  assert.equal(isDuplicate(o('Deep Learning Indaba 2026 Call for Papers'), o('Deep Learning Indaba 2027 Call for Papers')), false)
})

test('two editions at one evergreen address are still different editions', () => {
  const url = 'https://indaba.test/call-for-papers'
  assert.equal(isDuplicate(o('Deep Learning Indaba 2026 Call for Papers', url), o('Deep Learning Indaba 2027 Call for Papers', url)), false)
  assert.ok(isDuplicate(o('Deep Learning Indaba 2027 Call for Papers', url), o('Call for Papers: Deep Learning Indaba 2027', url)))
})

test('different calls from the same event are NOT duplicates', () => {
  assert.equal(isDuplicate(o('Deep Learning Indaba 2027 Call for Papers'), o('Deep Learning Indaba 2027 Call for Reviewers')), false)
  assert.equal(isDuplicate(o('Deep Learning Indaba 2027 Call for Papers'), o('Deep Learning Indaba 2027 Call for Workshops')), false)
})

test('unrelated opportunities are not duplicates, even with a shared word', () => {
  assert.equal(isDuplicate(o('Zindi AI for agriculture challenge'), o('Google AI skills fellowship')), false)
})

test('same address plus a similar title is a duplicate; same address alone is not', () => {
  const url = 'https://site.test/hub?utm_source=x'
  assert.ok(isDuplicate(o('Mercedes-Benz beVisioneers Fellowship', url), o('beVisioneers Fellowship Program (Funded)', 'https://www.site.test/hub/')))
  assert.equal(isDuplicate(o('Nursing bursary', url), o('Robotics hackathon', url)), false)
})

test('titleTokens ignores case, accents, punctuation and filler words', () => {
  assert.deepEqual(titleTokens('The Deep-Learning Indaba, 2027: Applications OPEN now!'), ['deep', 'learning', 'indaba', '2027'])
})

test('dropDuplicates skips saved copies, and keeps the better-scored copy within a batch', () => {
  const existing = [o('Zindi Jenga AI Challenge 2027')]
  const batch = [
    { ...o('Jenga AI Challenge 2027 (Zindi)'), fit_score: 60 },
    { ...o('Brand new fellowship for engineers'), fit_score: 70 },
    { ...o('Fellowship for engineers: brand new'), fit_score: 90 },
  ]
  const { kept, dropped } = dropDuplicates(batch, existing)
  assert.equal(dropped, 2)
  assert.equal(kept.length, 1)
  assert.equal(kept[0].fit_score, 90)
})

test('pickKeeper prefers the copy you worked on, then saved, then best fit, then oldest', () => {
  const base = { status: 'discovered', saved: false, fit_score: 70, discovered_at: '2026-12-01T00:00:00Z', tailored_pitch: null, checked_requirements: [] as number[] } as const
  const plain = { ...base, id: 'plain' }
  const worked = { ...base, id: 'worked', status: 'drafting' as const }
  const saved = { ...base, id: 'saved', saved: true }
  const better = { ...base, id: 'better', fit_score: 95 }
  assert.equal((pickKeeper([plain, better, saved, worked] as any) as any).id, 'worked')
  assert.equal((pickKeeper([plain, better, saved] as any) as any).id, 'saved')
  assert.equal((pickKeeper([plain, better] as any) as any).id, 'better')
  assert.equal((pickKeeper([{ ...plain, id: 'newer', discovered_at: '2026-12-09T00:00:00Z' }, plain] as any) as any).id, 'plain')
})

import { planCleanup } from '../lib/dedupe'
test('planCleanup removes duplicates, keeps the worked-on copy, carries the star, and never touches demo rows', () => {
  const base = { saved: false, fit_score: 70, discovered_at: '2026-12-01T00:00:00Z', tailored_pitch: null, checked_requirements: [] as number[], source: 'manual', status: 'discovered' as const }
  const items = [
    { ...base, id: '1', title: 'Deep Learning Indaba 2027: Call for Papers', apply_url: 'https://a.test/1', saved: true },
    { ...base, id: '2', title: 'Call for Papers: Deep Learning Indaba 2027', apply_url: 'https://b.test/2', status: 'drafting' as const },
    { ...base, id: '3', title: 'Deep Learning Indaba 2027 Call for Papers', apply_url: 'https://c.test/3' },
    { ...base, id: '4', title: 'Zindi Jenga AI Challenge', apply_url: 'https://zindi.test/4' },
    { ...base, id: 's1', title: 'Deep Learning Indaba 2027 Call for Papers', apply_url: 'https://demo.test', source: 'sample' },
  ]
  const plan = planCleanup(items as any)
  assert.equal(plan.groups, 1)
  assert.deepEqual(plan.deleteIds.sort(), ['1', '3'])
  assert.deepEqual(plan.starKeepers, ['2'], 'the drafting copy survives and inherits the star')
  assert.ok(!plan.deleteIds.includes('s1') && !plan.deleteIds.includes('4'))
})
