import assert from 'node:assert/strict'
import Module from 'node:module'

// `server-only` throws outside Next.js; stub it for tests.
const load = (Module as any)._load
;(Module as any)._load = function (request: string, ...rest: any[]) {
  return request === 'server-only' ? {} : load.call(this, request, ...rest)
}
const { mergeCv } = require('../lib/cv-merge') as typeof import('../lib/cv-merge')
const { profileContext } = require('../lib/gemini') as typeof import('../lib/gemini')
type CvSuggestion = import('../lib/cv-merge').CvSuggestion

const test = (name: string, fn: () => void) => { fn(); console.log('ok  ', name) }
const cv: CvSuggestion = {
  full_name: 'Tadiwanashe M', headline: 'CS graduate building ML tools', location: 'Harare, Zimbabwe',
  skills: ['Machine Learning', 'data analysis', 'Public speaking'], tech_stack: ['Python', 'Next.js', 'python'], interests: ['Agriculture'],
  past_projects: 'Built a crop-disease classifier.', cv_summary: 'EDUCATION: BSc CS 2025\nPROJECTS: crop-disease classifier',
}
const profile = { full_name: 'Tadi', headline: null, location: null, skills: ['machine learning'], tech_stack: [], interests: [], past_projects: '', cv_summary: null }

test('mergeCv keeps what you wrote, fills blanks, unions lists without case duplicates', () => {
  const { patch, counts, filled } = mergeCv(profile, cv)
  assert.equal(patch.full_name, 'Tadi', 'existing name is never overwritten')
  assert.equal(patch.headline, 'CS graduate building ML tools')
  assert.deepEqual(patch.skills, ['machine learning', 'data analysis', 'Public speaking'], '"Machine Learning" is not added twice')
  assert.deepEqual(patch.tech_stack, ['Python', 'Next.js'], 'duplicates inside the CV collapse')
  assert.deepEqual(counts, { skills: 2, tech_stack: 2, interests: 1 })
  assert.deepEqual(filled.sort(), ['headline', 'location', 'past_projects'])
})

test('a newer CV replaces the stored summary', () => {
  const { patch } = mergeCv({ ...profile, cv_summary: 'old' }, cv)
  assert.match(patch.cv_summary ?? '', /EDUCATION/)
})

test('profileContext includes the CV summary, capped, and omits it when absent', () => {
  const base: any = { ...profile, full_name: 'T', location: 'Harare', skills: [], tech_stack: [], interests: [], past_projects: null }
  assert.ok(!profileContext(base).includes('CV summary'))
  const long = { ...base, cv_summary: 'x'.repeat(5000) }
  assert.ok(profileContext(long).length < 1500, 'short by default for bulk scoring')
  assert.ok(profileContext(long, { cvChars: 3500 }).length > 3400, 'longer for the Copilot')
})
