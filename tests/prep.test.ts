import assert from 'node:assert/strict'
import {
  cleanResearch, rankWinnerCandidates, applyAiScores, eventNameOf, groundWinners, normalizeReview, reviewBlocker, reviewIsStale, winnerQueries, winnersSummary,
  addTask, buildPlan, coverage, emptyPrep, isOverdue, linkError, mergeResearch, missingRoles, nextTask, prepSchema, prepSummary,
  readiness, regeneratePlan, toDay, type Prep,
} from '../lib/prep'

const test = (name: string, fn: () => void) => { fn(); console.log('ok  ', name) }
const HOUR = 3_600_000
const DAY = 24 * HOUR
const NOW = Date.parse('2026-12-12T08:00:00Z')
const at = (ms: number) => new Date(ms).toISOString()

test('toDay uses Zimbabwe time (UTC+2): late evening UTC is already tomorrow', () => {
  assert.equal(toDay(Date.parse('2026-12-12T21:59:00Z')), '2026-12-12')
  assert.equal(toDay(Date.parse('2026-12-12T22:00:00Z')), '2026-12-13')
})

test('hackathon plan over 20 days: ordered, never past the deadline, submit buffer respected', () => {
  const deadline = at(NOW + 20 * DAY)
  const plan = buildPlan('Hackathon', deadline, NOW)
  assert.equal(plan.length, 10)
  const dues = plan.map((t) => t.due!)
  assert.deepEqual([...dues].sort(), dues, 'dates never go backwards')
  assert.ok(dues.every((d) => d <= toDay(Date.parse(deadline))), 'nothing is after the deadline')
  assert.equal(plan.at(-1)!.id, 'submit')
  assert.equal(plan.at(-1)!.due, toDay(Date.parse(deadline) - 6 * HOUR))
  assert.ok(plan.every((t) => t.auto && !t.done))
  assert.equal(new Set(plan.map((t) => t.id)).size, plan.length, 'unique ids')
})

test('a tight deadline that crosses midnight never schedules a later step earlier than an earlier one', () => {
  // 41h window: "write the submission" lands on the 14th, while end minus 6h falls on the 13th.
  const deadline = at(NOW + 41 * HOUR)
  const plan = buildPlan('Hackathon', deadline, NOW)
  const dues = plan.map((t) => t.due!)
  assert.deepEqual([...dues].sort(), dues, dues.join(' '))
  assert.equal(plan.find((t) => t.id === 'write')!.due, plan.find((t) => t.id === 'submit')!.due, 'submit waits for the step before it')
})

test('a short window (under 36h) switches to the short plan, still ending at the deadline', () => {
  const deadline = at(NOW + 30 * HOUR)
  const plan = buildPlan('Hackathon', deadline, NOW)
  assert.equal(plan.length, 5)
  assert.ok(plan.every((t) => t.due! <= toDay(Date.parse(deadline))))
  assert.equal(plan.at(-1)!.due, toDay(Date.parse(deadline) - 3 * HOUR))
})

test('no deadline or an expired one gives an undated plan instead of nonsense dates', () => {
  for (const d of [null, at(NOW - DAY)]) {
    const plan = buildPlan('Research', d, NOW)
    assert.ok(plan.length >= 3)
    assert.ok(plan.every((t) => t.due === null))
  }
})

test('every category has a sensible plan, ending with its own final step', () => {
  const deadline = at(NOW + 14 * DAY)
  assert.equal(buildPlan('Certification', deadline, NOW).at(-1)!.id, 'share')
  assert.equal(buildPlan('Research', deadline, NOW).at(-1)!.id, 'submit')
  assert.equal(buildPlan('Research', deadline, NOW).at(-1)!.due, toDay(Date.parse(deadline) - 24 * HOUR), 'research submits a day early')
})

test('regeneratePlan keeps finished steps and your own tasks, and reschedules the rest', () => {
  const deadline = at(NOW + 20 * DAY)
  let prep: Prep = { ...emptyPrep(), tasks: buildPlan('Hackathon', deadline, NOW) }
  prep.tasks[0].done = true // 'rules'
  prep = addTask(prep, 'Ask the organisers about API credits', '2026-12-20')
  const later = NOW + 5 * DAY
  const rebuilt = regeneratePlan(prep, 'Hackathon', deadline, later)
  assert.equal(rebuilt.tasks.find((t) => t.id === 'rules')!.done, true, 'finished step stays finished')
  assert.ok(rebuilt.tasks.some((t) => t.title.startsWith('Ask the organisers') && !t.auto), 'custom task kept')
  assert.equal(rebuilt.tasks.filter((t) => t.auto).length, 10)
  const build = rebuilt.tasks.find((t) => t.id === 'build')!
  assert.ok(build.due! > prep.tasks.find((t) => t.id === 'build')!.due!, 'remaining steps are squeezed into the time left')
})

test('addTask ignores blanks and trims long titles', () => {
  const p = emptyPrep()
  assert.equal(addTask(p, '   ', null), p)
  assert.equal(addTask(p, 'x'.repeat(500), null).tasks[0].title.length, 200)
})

test('overdue and next-task logic', () => {
  const prep: Prep = { ...emptyPrep(), tasks: [
    { id: 'a', title: 'Late', due: '2026-12-01', done: false, auto: false },
    { id: 'b', title: 'Done late', due: '2026-12-01', done: true, auto: false },
    { id: 'c', title: 'Soon', due: '2026-12-15', done: false, auto: false },
    { id: 'd', title: 'Undated', due: null, done: false, auto: false },
  ] }
  assert.equal(isOverdue(prep.tasks[0], NOW), true)
  assert.equal(isOverdue(prep.tasks[1], NOW), false, 'done tasks are never overdue')
  assert.equal(isOverdue(prep.tasks[3], NOW), false, 'undated tasks are never overdue')
  assert.equal(nextTask(prep)!.id, 'a')
})

test('missingRoles: covers what the team has, stops nagging when the team is full', () => {
  const base = emptyPrep()
  assert.equal(missingRoles(base).length, 5)
  const team = { ...base, team: [
    { id: '1', name: 'Tadi', role: 'Frontend developer', contact: '' },
    { id: '2', name: 'Rudo', role: 'Data engineer', contact: '' },
    { id: '3', name: 'Chipo', role: 'UX designer', contact: '' },
  ] }
  assert.deepEqual(missingRoles(team), ['ML / AI', 'Pitch & presentation'])
  assert.deepEqual(missingRoles({ ...team, team_size: { min: 1, max: 3 } }), [], 'team is as big as allowed')
})

test('readiness: empty is 0, fully prepared is 100, and parts add up', () => {
  assert.equal(readiness(emptyPrep()).percent, 0)
  const full: Prep = {
    ...emptyPrep(),
    idea: 'An offline-first crop disease detector that works on cheap phones for smallholder farmers.',
    criteria: [{ id: 'k1', text: 'Impact', score: 5 }, { id: 'k2', text: 'Innovation', score: 5 }],
    tasks: [{ id: 't', title: 'x', due: null, done: true, auto: false }],
    team: [{ id: 'm', name: 'Tadi', role: 'Frontend', contact: '' }],
    links: { repo: 'https://github.com/a/b', demo: 'https://d.test', video: 'https://v.test', slides: '', submission: 'https://s.test' },
  }
  const r = readiness(full)
  assert.equal(r.percent, 100)
  assert.equal(r.parts.reduce((s, p) => s + p.weight, 0), 100)
  const half = readiness({ ...full, tasks: [...full.tasks, { id: 'u', title: 'y', due: null, done: false, auto: false }] })
  assert.equal(half.percent, 75, 'plan is worth 50, so half the plan loses 25')
})

test('coverage finds the weakest rated criteria, ignoring unrated ones', () => {
  const prep: Prep = { ...emptyPrep(), criteria: [
    { id: '1', text: 'Impact', score: 2 }, { id: '2', text: 'Innovation', score: 5 }, { id: '3', text: 'Feasibility', score: 0 }, { id: '4', text: 'Design', score: 1 },
  ] }
  const c = coverage(prep)
  assert.deepEqual(c.weakest.map((x) => x.text), ['Design', 'Impact'])
  assert.equal(c.rated, 3)
})

test('mergeResearch adds new criteria/rules, never overwrites your ratings, and de-duplicates', () => {
  const prep: Prep = { ...emptyPrep(), criteria: [{ id: 'k1', text: 'Innovation (30%)', score: 4 }], rules: ['Teams of 2-4'] }
  const merged = mergeResearch(prep, {
    criteria: ['innovation (30%)!', 'Impact (40%)', 'Impact (40%)', '  '],
    tracks: ['Agritech', 'agritech'],
    rules: ['teams of 2 4', 'Submit a public repo'],
    team_min: 2, team_max: 4,
  }, NOW)
  assert.deepEqual(merged.criteria.map((c) => [c.text, c.score]), [['Innovation (30%)', 4], ['Impact (40%)', 0]])
  assert.deepEqual(merged.tracks, ['Agritech'])
  assert.deepEqual(merged.rules, ['Teams of 2-4', 'Submit a public repo'])
  assert.deepEqual(merged.team_size, { min: 2, max: 4 })
  assert.equal(merged.researched_at, at(NOW))
  const keepMine = mergeResearch({ ...merged, team_size: { min: 1, max: 5 } }, { criteria: [], tracks: [], rules: [], team_min: 2, team_max: 4 }, NOW)
  assert.deepEqual(keepMine.team_size, { min: 1, max: 5 }, 'your own team size wins')
})

test('prepSchema accepts a real room and rejects bad links, unknown keys and oversized input', () => {
  const good: Prep = { ...emptyPrep(), tasks: buildPlan('Hackathon', at(NOW + 9 * DAY), NOW) }
  assert.ok(prepSchema.safeParse(good).success)
  assert.equal(prepSchema.safeParse({ ...good, links: { ...good.links, repo: 'javascript:alert(1)' } }).success, false)
  assert.equal(prepSchema.safeParse({ ...good, links: { ...good.links, repo: 'ftp://x' } }).success, false)
  assert.equal(prepSchema.safeParse({ ...good, extra: 1 }).success, false)
  assert.equal(prepSchema.safeParse({ ...good, idea: 'x'.repeat(2001) }).success, false)
  assert.equal(prepSchema.safeParse({ ...good, team: Array.from({ length: 13 }, (_, i) => ({ id: `${i}`, name: 'n', role: '', contact: '' })) }).success, false)
  assert.equal(prepSchema.safeParse({ ...good, tasks: [{ id: 'x', title: 't', due: 'tomorrow', done: false, auto: false }] }).success, false)
})

test('linkError mirrors the schema for inline form validation', () => {
  assert.equal(linkError(''), null)
  assert.equal(linkError('https://github.com/a/b'), null)
  assert.match(linkError('github.com/a/b')!, /http/)
  assert.match(linkError('javascript:alert(1)')!, /http/)
})

test('prepSummary gives the Copilot the idea, weak spots, team gaps and the next step', () => {
  const prep: Prep = {
    ...emptyPrep(), idea: 'A crop disease detector.',
    criteria: [{ id: '1', text: 'Impact', score: 2 }],
    team: [{ id: 'm', name: 'Tadi', role: 'Frontend', contact: '' }],
    tasks: [{ id: 'a', title: 'Lock your team', due: '2026-12-20', done: false, auto: true }],
  }
  const s = prepSummary(prep)
  assert.match(s, /crop disease detector/)
  assert.match(s, /Impact \[2\/5\]/)
  assert.match(s, /Weakest areas: Impact/)
  assert.match(s, /Roles not covered: .*Design/)
  assert.match(s, /Lock your team \(due 2026-12-20\)/)
  assert.ok(s.length <= 3000)
})


/* -------------------------------------------------------------- idea review + past winners */

test('eventNameOf strips years, call-to-action wording and subtitles', () => {
  assert.equal(eventNameOf('Deep Learning Indaba 2027: Call for Papers'), 'Deep Learning Indaba')
  assert.equal(eventNameOf('Google Cloud Gemini Hackathon'), 'Google Cloud Gemini Hackathon')
  assert.equal(eventNameOf('Mercedes-Benz beVisioneers Fellowship Program 2027 for young innovators (Fully Funded)'), 'Mercedes-Benz beVisioneers Fellowship Program')
  assert.equal(eventNameOf('Zindi Jenga AI Challenge 2026/27 - Applications open'), 'Zindi Jenga AI Challenge')
  assert.equal(eventNameOf('2027'), '2027', 'never returns an empty search')
})

test('winnerQueries asks for last year, not the current one', () => {
  const q = winnerQueries('Deep Learning Indaba 2027: Call for Papers', Date.parse('2026-12-12T00:00:00Z'))
  assert.equal(q.length, 3)
  assert.ok(q.every((x) => x.startsWith('Deep Learning Indaba')))
  assert.ok(q.some((x) => x.includes('2025')), 'previous-edition year')
})

const critPrep: Prep = { ...emptyPrep(), idea: 'An offline-first crop disease detector that works on cheap phones for farmers.', criteria: [
  { id: 'k1', text: 'Innovation', score: 4 }, { id: 'k2', text: 'Impact', score: 0 }, { id: 'k3', text: 'Feasibility', score: 0 },
] }

test('normalizeReview clamps scores, ignores unknown criteria, and scores each criterion once', () => {
  const r = normalizeReview({
    criteria: [
      { index: 0, score: 9, why: 'w'.repeat(900), improve: 'i' },
      { index: 0, score: 1, why: 'duplicate', improve: '' },
      { index: 1, score: 0, why: 'low', improve: 'add numbers' },
      { index: 7, score: 3, why: 'no such criterion', improve: '' },
    ],
    strengths: ['a', ' ', 'b'], risks: Array.from({ length: 12 }, (_, i) => `risk ${i}`), scope: 's', demo: 'd', judge_questions: ['q'],
  }, critPrep, NOW)
  assert.deepEqual(r.items.map((i) => [i.criterion_id, i.score]), [['k1', 5], ['k2', 1]])
  assert.equal(r.items[0].why.length, 400)
  assert.deepEqual(r.strengths, ['a', 'b'])
  assert.equal(r.risks.length, 6)
  assert.equal(r.for_idea, critPrep.idea)
  assert.ok(prepSchema.safeParse({ ...critPrep, review: r }).success, 'what we store passes validation')
})

test('a review goes stale when the idea changes, and applying it never overwrites your ratings', () => {
  const review = normalizeReview({ criteria: [{ index: 0, score: 2, why: '', improve: '' }, { index: 1, score: 3, why: '', improve: '' }], strengths: [], risks: [], scope: '', demo: '', judge_questions: [] }, critPrep, NOW)
  const withReview: Prep = { ...critPrep, review }
  assert.equal(reviewIsStale(withReview), false)
  assert.equal(reviewIsStale({ ...withReview, idea: withReview.idea + ' Now with SMS alerts.' }), true)
  assert.equal(reviewIsStale(critPrep), false, 'no review, nothing to be stale')
  const applied = applyAiScores(withReview)
  assert.equal(applied.criteria[0].score, 4, 'your own 4 is kept, not replaced by the AI 2')
  assert.equal(applied.criteria[1].score, 3, 'unrated criterion takes the AI score')
  assert.equal(applied.criteria[2].score, 0, 'no AI score for it, stays unrated')
})

test('reviewBlocker says what is missing before a review is possible', () => {
  assert.match(reviewBlocker({ idea: 'x'.repeat(60), criteria: [] })!, /criteria first/)
  assert.match(reviewBlocker({ idea: 'short', criteria: critPrep.criteria })!, /Write your idea/)
  assert.equal(reviewBlocker(critPrep), null)
})

const pages = [{ title: 'Indaba 2025 winners', url: 'https://indaba.test/winners' }, { title: 'Blog recap', url: 'https://blog.test/recap' }, { title: 'Unused page', url: 'https://unused.test' }]
const raw = {
  found: true, edition: '2025',
  winners: [
    { source: 1, project: 'CropScan', team: 'Team A', track: 'Agritech', prize: '1st', what_it_does: 'Offline leaf disease detector.', why_it_won: 'Worked without internet on a cheap phone.' },
    { source: 2, project: 'Mama Voice', team: null, track: 'Health', prize: null, what_it_does: 'Voice assistant in Shona for clinics.', why_it_won: null },
    { source: 9, project: 'Ghost Project', team: null, track: null, prize: null, what_it_does: 'Points at a page that does not exist.', why_it_won: null },
    { source: 1, project: 'cropscan', team: null, track: null, prize: null, what_it_does: 'Duplicate of the first.', why_it_won: null },
    { source: 1, project: 'Empty', team: null, track: null, prize: null, what_it_does: '   ', why_it_won: null },
  ],
  patterns: [
    { text: 'Winners worked offline or on low-end phones', supported_by: [1, 2] },
    { text: 'Backed by one winner only', supported_by: [1] },
    { text: 'Leans on a winner that was dropped', supported_by: [1, 3] },
    { text: 'Same winner counted twice', supported_by: [2, 2] },
  ],
}

test('groundWinners keeps only winners traceable to a page we read', () => {
  const w = groundWinners(raw, pages, NOW)
  assert.deepEqual(w.items.map((i) => i.project), ['CropScan', 'Mama Voice'])
  assert.equal(w.items[0].url, 'https://indaba.test/winners')
  assert.equal(w.items[1].why_it_won, null, 'we never invent a reason')
  assert.deepEqual(w.sources.map((s) => s.url), ['https://indaba.test/winners', 'https://blog.test/recap'], 'unused pages are not listed as sources')
  assert.equal(w.note, null)
  assert.ok(prepSchema.safeParse({ ...critPrep, winners: w }).success)
})

test('a pattern needs two different winners behind it, after bad winners are dropped', () => {
  const w = groundWinners(raw, pages, NOW)
  assert.deepEqual(w.patterns, [{ text: 'Winners worked offline or on low-end phones', count: 2 }])
})

test('no winners found gives an honest note instead of an empty or invented list', () => {
  const w = groundWinners({ found: false, edition: null, winners: [], patterns: [] }, pages, NOW)
  assert.equal(w.items.length, 0)
  assert.match(w.note!, /No winners/)
  assert.ok(prepSchema.safeParse({ ...critPrep, winners: w }).success)
})

test('rooms saved before these features still validate; bad winner links do not', () => {
  const old: any = { ...emptyPrep() }
  delete old.review; delete old.winners
  assert.ok(prepSchema.safeParse(old).success)
  const bad = groundWinners(raw, pages, NOW)
  assert.equal(prepSchema.safeParse({ ...critPrep, winners: { ...bad, items: [{ ...bad.items[0], url: 'javascript:alert(1)' }] } }).success, false)
})

test('winnersSummary feeds the review: includes winners and patterns, and is empty when there are none', () => {
  const w = groundWinners(raw, pages, NOW)
  const s = winnersSummary(w)
  assert.match(s, /CropScan \[Agritech\]/)
  assert.match(s, /worked offline or on low-end phones/i)
  assert.equal(winnersSummary(null), '')
  assert.equal(winnersSummary(groundWinners({ found: false, edition: null, winners: [], patterns: [] }, pages, NOW)), '')
})


test('rankWinnerCandidates puts winner pages first, drops duplicates and pages with no signal', () => {
  const results = [
    { title: 'Home | Indaba', link: 'https://indaba.test/', snippet: 'Welcome to the Deep Learning Indaba' },
    { title: 'Indaba 2025 winners announced', link: 'https://indaba.test/winners?utm_source=x', snippet: '' },
    { title: 'Project showcase', link: 'https://devpost.test/gallery', snippet: 'finalists and projects' },
    { title: 'Indaba 2025 winners announced', link: 'https://www.indaba.test/winners', snippet: '' },
    { title: 'Cookie policy', link: 'https://indaba.test/cookies', snippet: '' },
  ]
  const top = rankWinnerCandidates(results, 5)
  assert.deepEqual(top.map((r) => r.link), ['https://indaba.test/winners?utm_source=x', 'https://devpost.test/gallery'])
  assert.equal(rankWinnerCandidates(results, 1).length, 1)
})


test('cleanResearch trims, clips, drops blanks, caps list sizes and rejects silly team sizes', () => {
  const c = cleanResearch({
    criteria: ['  Impact (40%)  ', '', '   ', 'x'.repeat(500), ...Array.from({ length: 20 }, (_, i) => `c${i}`)],
    tracks: ['Agritech', ' '], rules: ['r'.repeat(900)], team_min: 2, team_max: 4,
  })
  assert.equal(c.criteria[0], 'Impact (40%)')
  assert.equal(c.criteria[1].length, 300)
  assert.equal(c.criteria.length, 12)
  assert.deepEqual(c.tracks, ['Agritech'])
  assert.equal(c.rules[0].length, 400)
  assert.deepEqual([c.team_min, c.team_max], [2, 4])
  for (const [min, max] of [[0, 99], [-3, 2.5], [200, null]] as const) {
    const bad = cleanResearch({ criteria: [], tracks: [], rules: [], team_min: min as number | null, team_max: max as number | null })
    assert.ok(bad.team_min === null || bad.team_min >= 1)
    assert.ok(bad.team_max === null || (bad.team_max >= 1 && bad.team_max <= 50))
  }
  const contradictory = cleanResearch({ criteria: [], tracks: [], rules: [], team_min: 6, team_max: 2 })
  assert.deepEqual([contradictory.team_min, contradictory.team_max], [null, null], 'min above max: trust neither')
})
