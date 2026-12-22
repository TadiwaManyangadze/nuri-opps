import { z } from 'zod'
import type { Category } from '@/lib/types'
import { canonicalizeUrl } from '@/lib/url'

/* ----------------------------------------------------------------------------------------------
 * Prep room: a workspace for going after one opportunity. All logic here is pure so it can be
 * tested; the UI only renders it. Dates are stored as "YYYY-MM-DD" in Zimbabwe time (UTC+2, no DST).
 * ---------------------------------------------------------------------------------------------- */

const HOUR = 3_600_000
const DAY = 24 * HOUR
const CAT_OFFSET = 2 * HOUR

export const toDay = (ms: number) => new Date(ms + CAT_OFFSET).toISOString().slice(0, 10)
const uid = () => globalThis.crypto.randomUUID().slice(0, 8)

export const LINK_KEYS = ['repo', 'demo', 'video', 'slides', 'submission'] as const
export type LinkKey = (typeof LINK_KEYS)[number]
export const LINK_LABELS: Record<LinkKey, string> = {
  repo: 'Code repository',
  demo: 'Live demo',
  video: 'Demo video',
  slides: 'Slides (optional)',
  submission: 'Submission page',
}

const httpUrl = z
  .string()
  .max(500)
  .refine((v) => v === '' || /^https?:\/\/\S+$/i.test(v), 'Use a full link starting with http:// or https://')

const short = (n: number) => z.string().max(n)

/** The AI's review of the idea against the criteria. `for_idea` is the idea text it reviewed, so we can tell when it is out of date. */
const reviewSchemaStored = z
  .object({
    at: short(40),
    for_idea: short(2000),
    items: z.array(z.object({ criterion_id: short(40), score: z.number().int().min(1).max(5), why: short(400), improve: short(400) }).strict()).max(20),
    strengths: z.array(short(400)).max(6),
    risks: z.array(short(400)).max(6),
    scope: short(800),
    demo: short(800),
    judge_questions: z.array(short(300)).max(6),
  })
  .strict()

/** Winners of earlier editions, each with the page it came from. */
const winnersSchemaStored = z
  .object({
    at: short(40),
    edition: short(40).nullable(),
    items: z
      .array(
        z
          .object({
            project: short(200),
            team: short(200).nullable(),
            track: short(200).nullable(),
            prize: short(200).nullable(),
            what_it_does: short(600),
            why_it_won: short(600).nullable(),
            url: z.string().max(600).regex(/^https?:\/\//i),
          })
          .strict(),
      )
      .max(10),
    patterns: z.array(z.object({ text: short(400), count: z.number().int().min(2).max(20) }).strict()).max(6),
    sources: z.array(z.object({ title: short(300), url: z.string().max(600).regex(/^https?:\/\//i) }).strict()).max(8),
    note: short(300).nullable(),
  })
  .strict()

export const prepSchema = z
  .object({
    version: z.literal(1),
    idea: z.string().max(2000),
    criteria: z
      .array(z.object({ id: z.string().max(40), text: z.string().min(1).max(300), score: z.number().int().min(0).max(5) }).strict())
      .max(20),
    tracks: z.array(z.string().min(1).max(200)).max(12),
    rules: z.array(z.string().min(1).max(400)).max(20),
    tasks: z
      .array(
        z
          .object({
            id: z.string().max(40),
            title: z.string().min(1).max(200),
            due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
            done: z.boolean(),
            auto: z.boolean(),
          })
          .strict(),
      )
      .max(60),
    team: z
      .array(
        z
          .object({ id: z.string().max(40), name: z.string().max(100), role: z.string().max(100), contact: z.string().max(200) })
          .strict(),
      )
      .max(12),
    team_size: z.object({ min: z.number().int().min(1).max(50).nullable(), max: z.number().int().min(1).max(50).nullable() }).strict(),
    links: z.object({ repo: httpUrl, demo: httpUrl, video: httpUrl, slides: httpUrl, submission: httpUrl }).strict(),
    notes: z.string().max(4000),
    researched_at: z.string().max(40).nullable(),
    review: reviewSchemaStored.nullable().optional(),
    winners: winnersSchemaStored.nullable().optional(),
  })
  .strict()

export type Prep = z.infer<typeof prepSchema>
export type PrepTask = Prep['tasks'][number]

export function emptyPrep(): Prep {
  return {
    version: 1,
    idea: '',
    criteria: [],
    tracks: [],
    rules: [],
    tasks: [],
    team: [],
    team_size: { min: null, max: null },
    links: { repo: '', demo: '', video: '', slides: '', submission: '' },
    notes: '',
    researched_at: null,
    review: null,
    winners: null,
  }
}

export const linkError = (v: string) => (v === '' || /^https?:\/\/\S+$/i.test(v.trim()) ? null : 'Use a full link starting with http:// or https://')

/* ---------------------------------------------------------------------------------- the plan */

type Step = { id: string; title: string; at: number } | { id: string; title: string; deadlineBufferHours: number }

const PLANS: Record<Category, { full: Step[]; short: Step[] }> = {
  Hackathon: {
    full: [
      { id: 'rules', title: 'Read the rules, tracks and judging criteria', at: 0.05 },
      { id: 'register', title: 'Register and confirm you are eligible', at: 0.08 },
      { id: 'team', title: 'Lock your team and agree who does what', at: 0.2 },
      { id: 'idea', title: 'Choose one idea and write its one-sentence pitch', at: 0.25 },
      { id: 'scope', title: 'Cut the scope to the smallest demo that proves it works', at: 0.3 },
      { id: 'build', title: 'Build the core feature end to end', at: 0.65 },
      { id: 'test', title: 'Test it and fix the worst problems', at: 0.8 },
      { id: 'video', title: 'Record the demo video', at: 0.88 },
      { id: 'write', title: 'Write the submission: description, repo and links', at: 0.93 },
      { id: 'submit', title: 'Submit, leaving a buffer before the deadline', deadlineBufferHours: 6 },
    ],
    short: [
      { id: 'rules', title: 'Read the rules and judging criteria', at: 0.05 },
      { id: 'team-idea', title: 'Agree the idea and who does what', at: 0.15 },
      { id: 'build', title: 'Build the smallest demo that works', at: 0.6 },
      { id: 'video-write', title: 'Record the demo and write the submission', at: 0.85 },
      { id: 'submit', title: 'Submit, leaving a buffer before the deadline', deadlineBufferHours: 3 },
    ],
  },
  Certification: {
    full: [
      { id: 'enrol', title: 'Create your account and check the requirements', at: 0.05 },
      { id: 'schedule', title: 'Block study time in your calendar', at: 0.1 },
      { id: 'learn', title: 'Complete the learning path', at: 0.7 },
      { id: 'practice', title: 'Take a practice test and review your mistakes', at: 0.85 },
      { id: 'exam', title: 'Take the final assessment', at: 0.95 },
      { id: 'share', title: 'Save your certificate and add it to LinkedIn', deadlineBufferHours: 0 },
    ],
    short: [
      { id: 'enrol', title: 'Create your account and check the requirements', at: 0.1 },
      { id: 'learn', title: 'Work through the learning path', at: 0.6 },
      { id: 'exam', title: 'Take the final assessment', deadlineBufferHours: 4 },
    ],
  },
  Research: {
    full: [
      { id: 'read', title: 'Read the call and check you are eligible', at: 0.05 },
      { id: 'outline', title: 'Outline your proposal or abstract', at: 0.2 },
      { id: 'draft', title: 'Write the first full draft', at: 0.5 },
      { id: 'feedback', title: 'Get feedback from a mentor or peer', at: 0.7 },
      { id: 'polish', title: 'Fix references and match the required template', at: 0.85 },
      { id: 'submit', title: 'Submit, leaving a buffer before the deadline', deadlineBufferHours: 24 },
    ],
    short: [
      { id: 'read', title: 'Read the call and check you are eligible', at: 0.1 },
      { id: 'draft', title: 'Write the draft', at: 0.6 },
      { id: 'submit', title: 'Polish and submit, leaving a buffer', deadlineBufferHours: 4 },
    ],
  },
}

/** A plan counted back from the deadline. Due dates never go backwards and never pass the deadline. */
export function buildPlan(category: Category, deadline: string | null, now: number): PrepTask[] {
  const end = deadline ? new Date(deadline).getTime() : NaN
  const dated = Number.isFinite(end) && end > now
  const window = dated ? end - now : 0
  const steps = PLANS[category][dated && window < 36 * HOUR ? 'short' : 'full']

  let previous = now
  return steps.map((step) => {
    let due: string | null = null
    if (dated) {
      const raw = 'at' in step ? now + step.at * window : end - step.deadlineBufferHours * HOUR
      const ms = Math.min(end, Math.max(previous, raw, now))
      previous = ms
      due = toDay(ms)
    }
    return { id: step.id, title: step.title, due, done: false, auto: true }
  })
}

/** Rebuild the schedule from today. Finished steps stay finished; your own tasks are kept. */
export function regeneratePlan(prep: Prep, category: Category, deadline: string | null, now: number): Prep {
  const doneIds = new Set(prep.tasks.filter((t) => t.done).map((t) => t.id))
  const fresh = buildPlan(category, deadline, now).map((t) => ({ ...t, done: doneIds.has(t.id) }))
  const custom = prep.tasks.filter((t) => !t.auto)
  return { ...prep, tasks: sortTasks([...fresh, ...custom]) }
}

export function sortTasks(tasks: PrepTask[]): PrepTask[] {
  return [...tasks].sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? '9999').localeCompare(b.due ?? '9999'))
}

export const isOverdue = (t: PrepTask, now: number) => !t.done && t.due !== null && t.due < toDay(now)
export const nextTask = (prep: Prep) => sortTasks(prep.tasks).find((t) => !t.done) ?? null

export function addTask(prep: Prep, title: string, due: string | null): Prep {
  const clean = title.trim().slice(0, 200)
  if (!clean || prep.tasks.length >= 60) return prep
  return { ...prep, tasks: [...prep.tasks, { id: `c-${uid()}`, title: clean, due, done: false, auto: false }] }
}

/* -------------------------------------------------------------------------------------- team */

const ROLE_NEEDS: { label: string; keywords: string[] }[] = [
  { label: 'Frontend / UI', keywords: ['frontend', 'front-end', 'ui', 'web', 'mobile', 'app'] },
  { label: 'Backend / data', keywords: ['backend', 'back-end', 'api', 'data', 'database', 'devops', 'infra'] },
  { label: 'ML / AI', keywords: ['ml', 'ai', 'machine', 'model', 'nlp', 'vision'] },
  { label: 'Design / UX', keywords: ['design', 'ux', 'figma', 'brand'] },
  { label: 'Pitch & presentation', keywords: ['pitch', 'present', 'speaker', 'lead', 'product', 'business', 'storytell'] },
]

const roleWords = (role: string) => role.toLowerCase().split(/[^a-z0-9-]+/).filter(Boolean)

/** Roles nobody on the team covers yet. Silent once the team is as big as the event allows. */
export function missingRoles(prep: Prep): string[] {
  if (prep.team_size.max !== null && prep.team.length >= prep.team_size.max) return []
  const words = new Set(prep.team.flatMap((m) => roleWords(m.role)))
  return ROLE_NEEDS.filter((n) => !n.keywords.some((k) => words.has(k))).map((n) => n.label)
}

export const ROLE_SUGGESTIONS = ROLE_NEEDS.map((n) => n.label)

/* ----------------------------------------------------------------------------------- criteria */

export function coverage(prep: Prep) {
  const total = prep.criteria.length
  const rated = prep.criteria.filter((c) => c.score > 0)
  const average = total === 0 ? 0 : prep.criteria.reduce((s, c) => s + c.score, 0) / total
  const weakest = rated.filter((c) => c.score < 3).sort((a, b) => a.score - b.score)
  return { total, rated: rated.length, average, weakest }
}

/* ---------------------------------------------------------------------------------- readiness */

export type ReadinessPart = { key: string; label: string; weight: number; value: number; detail: string }

/** Where you stand, 0 to 100. Weights: plan 50, idea 10, criteria 15, team 15, submission pack 10. */
export function readiness(prep: Prep) {
  const doneTasks = prep.tasks.filter((t) => t.done).length
  const cov = coverage(prep)
  const need = prep.team_size.min ?? 1
  const packKeys: LinkKey[] = ['repo', 'demo', 'video', 'submission']
  const packFilled = packKeys.filter((k) => prep.links[k].trim() !== '').length

  const parts: ReadinessPart[] = [
    { key: 'plan', label: 'Plan', weight: 50, value: prep.tasks.length ? doneTasks / prep.tasks.length : 0, detail: `${doneTasks} of ${prep.tasks.length} steps done` },
    { key: 'idea', label: 'Idea', weight: 10, value: prep.idea.trim().length >= 40 ? 1 : 0, detail: prep.idea.trim().length >= 40 ? 'Written' : 'Describe it in a few sentences' },
    {
      key: 'criteria',
      label: 'Fit to criteria',
      weight: 15,
      value: cov.total ? cov.average / 5 : 0,
      detail: cov.total ? `${cov.rated} of ${cov.total} rated` : 'Add the judging criteria',
    },
    { key: 'team', label: 'Team', weight: 15, value: Math.min(1, prep.team.length / need), detail: `${prep.team.length} of ${need} member${need === 1 ? '' : 's'}` },
    { key: 'pack', label: 'Submission pack', weight: 10, value: packFilled / packKeys.length, detail: `${packFilled} of ${packKeys.length} links` },
  ]
  const percent = Math.round(parts.reduce((s, p) => s + p.weight * p.value, 0))
  return { percent, parts }
}

/* ------------------------------------------------------------------------------ AI research */

export type PrepResearch = {
  criteria: string[]
  tracks: string[]
  rules: string[]
  team_min: number | null
  team_max: number | null
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

function appendNew(existing: string[], incoming: string[], cap: number) {
  const seen = new Set(existing.map(norm))
  const out = [...existing]
  for (const raw of incoming) {
    const text = raw.trim()
    if (text && !seen.has(norm(text)) && out.length < cap) {
      seen.add(norm(text))
      out.push(text)
    }
  }
  return out
}

/** Adds what the official page says without touching your own entries or ratings. */
export function mergeResearch(prep: Prep, research: PrepResearch, now: number): Prep {
  const known = new Set(prep.criteria.map((c) => norm(c.text)))
  const room = 20 - prep.criteria.length
  const newCriteria = research.criteria
    .map((t) => t.trim().slice(0, 300))
    .filter((t, i, all) => t && !known.has(norm(t)) && all.findIndex((x) => norm(x) === norm(t)) === i)
    .slice(0, Math.max(0, room))
    .map((text) => ({ id: `k-${uid()}`, text, score: 0 }))
  return {
    ...prep,
    criteria: [...prep.criteria, ...newCriteria],
    tracks: appendNew(prep.tracks, research.tracks.map((t) => t.slice(0, 200)), 12),
    rules: appendNew(prep.rules, research.rules.map((t) => t.slice(0, 400)), 20),
    team_size: {
      min: prep.team_size.min ?? research.team_min,
      max: prep.team_size.max ?? research.team_max,
    },
    researched_at: new Date(now).toISOString(),
  }
}

/** A short text summary for the Apply Copilot, so its advice fits this specific event. */
export function prepSummary(prep: Prep): string {
  const cov = coverage(prep)
  const gaps = missingRoles(prep)
  const next = nextTask(prep)
  return [
    prep.idea.trim() && `Their idea: ${prep.idea.trim().slice(0, 600)}`,
    prep.criteria.length > 0 &&
      `Judging criteria (their self-rating of how well the idea covers each, 0 = not rated, 5 = strong):\n${prep.criteria.map((c) => `- ${c.text} [${c.score}/5]`).join('\n')}`,
    cov.weakest.length > 0 && `Weakest areas: ${cov.weakest.map((c) => c.text).join('; ')}`,
    prep.tracks.length > 0 && `Tracks: ${prep.tracks.join('; ')}`,
    prep.rules.length > 0 && `Rules and submission requirements:\n${prep.rules.map((r) => `- ${r}`).join('\n')}`,
    `Team: ${prep.team.length ? prep.team.map((m) => `${m.name} (${m.role || 'role not set'})`).join(', ') : 'nobody yet'}${gaps.length ? `. Roles not covered: ${gaps.join(', ')}` : ''}`,
    prep.review && prep.review.risks.length > 0 && `Risks an AI reviewer flagged in their idea: ${prep.review.risks.join('; ')}`,
    prep.winners && prep.winners.patterns.length > 0 && `What past winners had in common: ${prep.winners.patterns.map((p) => p.text).join('; ')}`,
    next && `Next step in their plan: ${next.title}${next.due ? ` (due ${next.due})` : ''}`,
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 3000)
}


/* ---------------------------------------------------------------------------- idea review */

export type IdeaReview = NonNullable<Prep['review']>
export type Winners = NonNullable<Prep['winners']>

/** The shape the AI returns, before we check it against your real criteria. */
export type RawReview = {
  criteria: { index: number; score: number; why: string; improve: string }[]
  strengths: string[]
  risks: string[]
  scope: string
  demo: string
  judge_questions: string[]
}

const clip = (s: string, n: number) => s.trim().slice(0, n)
const clipList = (list: string[], n: number, each: number) => list.map((x) => clip(x, each)).filter(Boolean).slice(0, n)

/**
 * Checks the AI's answer against your real criteria. Scores are clamped to 1-5, each criterion is
 * scored at most once, and anything pointing at a criterion that does not exist is dropped.
 */
export function normalizeReview(raw: RawReview, prep: Pick<Prep, 'idea' | 'criteria'>, now: number): IdeaReview {
  const seen = new Set<number>()
  const items: IdeaReview['items'] = []
  for (const c of raw.criteria) {
    const target = prep.criteria[c.index]
    if (!target || seen.has(c.index)) continue
    seen.add(c.index)
    items.push({
      criterion_id: target.id,
      score: Math.min(5, Math.max(1, Math.round(c.score))),
      why: clip(c.why, 400),
      improve: clip(c.improve, 400),
    })
  }
  return {
    at: new Date(now).toISOString(),
    for_idea: prep.idea.slice(0, 2000),
    items,
    strengths: clipList(raw.strengths, 6, 400),
    risks: clipList(raw.risks, 6, 400),
    scope: clip(raw.scope, 800),
    demo: clip(raw.demo, 800),
    judge_questions: clipList(raw.judge_questions, 6, 300),
  }
}

/** True once you have edited the idea since the review was written. */
export const reviewIsStale = (prep: Pick<Prep, 'idea' | 'review'>) => Boolean(prep.review) && prep.review!.for_idea.trim() !== prep.idea.trim()

/** Fills only the criteria you have not rated yet with the AI's scores. Your own ratings are never changed. */
export function applyAiScores(prep: Prep): Prep {
  if (!prep.review) return prep
  const ai = new Map(prep.review.items.map((i) => [i.criterion_id, i.score]))
  return { ...prep, criteria: prep.criteria.map((c) => (c.score === 0 && ai.has(c.id) ? { ...c, score: ai.get(c.id)! } : c)) }
}

/** What is needed before a review makes sense. */
export function reviewBlocker(prep: Pick<Prep, 'idea' | 'criteria'>): string | null {
  if (prep.criteria.length === 0) return 'Add the judging criteria first, so there is something to review against.'
  if (prep.idea.trim().length < 40) return 'Write your idea first (a few sentences).'
  return null
}

/* ------------------------------------------------------------------------- past winners */

const CALL_WORDS = /\b(call for (applications?|papers|proposals|entries)|applications? (are )?(now )?open|apply now|registration (is )?open|now open|fully funded|edition)\b/gi

/** "Deep Learning Indaba 2027: Call for Papers" becomes "Deep Learning Indaba". */
export function eventNameOf(title: string): string {
  let t = title.replace(/\([^)]*\)/g, ' ').replace(/\b20\d{2}(\s*[/-]\s*(20)?\d{2})?\b/g, ' ').replace(CALL_WORDS, ' ')
  t = t.split(/\s[:|–—-]\s|:\s/)[0]
  const forIdx = t.toLowerCase().indexOf(' for ')
  if (forIdx > 0 && t.slice(0, forIdx).trim().split(/\s+/).length >= 3) t = t.slice(0, forIdx)
  return t.replace(/\s+/g, ' ').trim() || title.trim()
}

export function winnerQueries(title: string, now: number): string[] {
  const name = eventNameOf(title)
  const year = new Date(now).getUTCFullYear()
  return [`${name} winners`, `${name} ${year - 1} winners projects`, `${name} past winning projects showcase`]
}

export type WinnerPage = { title: string; url: string }
export type RawWinners = {
  found: boolean
  edition: string | null
  winners: { source: number; project: string; team: string | null; track: string | null; prize: string | null; what_it_does: string; why_it_won: string | null }[]
  patterns: { text: string; supported_by: number[] }[]
}

/**
 * Keeps only what can be traced to a page we actually read. A winner must point at a real source
 * (numbered from 1), and a "pattern" must be backed by at least two different winners.
 */
export function groundWinners(raw: RawWinners, pages: WinnerPage[], now: number): Winners {
  const items: Winners['items'] = []
  const remap = new Map<number, number>() // position in the AI's list (1-based) -> position in ours (1-based)
  const names = new Set<string>()
  raw.winners.forEach((w, i) => {
    const page = pages[w.source - 1]
    const project = clip(w.project, 200)
    const key = project.toLowerCase()
    if (!page || !project || !w.what_it_does.trim() || names.has(key) || items.length >= 10) return
    names.add(key)
    items.push({
      project,
      team: w.team ? clip(w.team, 200) : null,
      track: w.track ? clip(w.track, 200) : null,
      prize: w.prize ? clip(w.prize, 200) : null,
      what_it_does: clip(w.what_it_does, 600),
      why_it_won: w.why_it_won?.trim() ? clip(w.why_it_won, 600) : null,
      url: page.url,
    })
    remap.set(i + 1, items.length)
  })

  const patterns: Winners['patterns'] = []
  for (const p of raw.patterns) {
    const backers = new Set(p.supported_by.map((n) => remap.get(n)).filter((n): n is number => n !== undefined))
    if (backers.size >= 2 && p.text.trim() && patterns.length < 6) patterns.push({ text: clip(p.text, 400), count: backers.size })
  }

  const usedUrls = new Set(items.map((i) => i.url))
  return {
    at: new Date(now).toISOString(),
    edition: raw.edition ? clip(raw.edition, 40) : null,
    items,
    patterns,
    sources: pages.filter((p) => usedUrls.has(p.url)).map((p) => ({ title: clip(p.title, 300), url: p.url })).slice(0, 8),
    note: items.length === 0 ? 'No winners from earlier editions were named on the pages we could read.' : null,
  }
}

/** A short note on past winners, to give the idea review something to compare against. */
export function winnersSummary(w: Winners | null | undefined): string {
  if (!w || w.items.length === 0) return ''
  return [
    `Past winners${w.edition ? ` (${w.edition})` : ''}:`,
    ...w.items.slice(0, 5).map((i) => `- ${i.project}${i.track ? ` [${i.track}]` : ''}: ${i.what_it_does}${i.why_it_won ? ` (why: ${i.why_it_won})` : ''}`),
    ...(w.patterns.length ? ['Seen across several winners:', ...w.patterns.map((p) => `- ${p.text}`)] : []),
  ].join('\n').slice(0, 2500)
}


/** Orders search results by how likely they are to list winners; drops duplicates. */
export function rankWinnerCandidates<T extends { title: string; link: string; snippet?: string }>(results: T[], limit: number): T[] {
  const score = (r: T) => {
    const t = `${r.title} ${r.snippet ?? ''} ${r.link}`.toLowerCase()
    let s = 0
    if (/\b(winners?|winning)\b/.test(t)) s += 3
    if (/\b(showcase|gallery|finalists?|results|past|previous|hall of fame)\b/.test(t)) s += 2
    if (/\b(projects?|prize|awarded)\b/.test(t)) s += 1
    return s
  }
  const seen = new Set<string>()
  return results
    .map((r, i) => ({ r, i, s: score(r) }))
    .filter(({ r }) => {
      const key = canonicalizeUrl(r.link)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .filter(({ s }) => s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map(({ r }) => r)
}


/** Tidies what the AI pulled out of a page or of pasted text: trimmed, clipped, and with sane team sizes. */
export function cleanResearch(r: {
  criteria: string[]; tracks: string[]; rules: string[]; team_min: number | null; team_max: number | null
}): PrepResearch {
  const list = (items: string[], max: number, each: number) =>
    items.map((x) => x.trim().slice(0, each)).filter(Boolean).slice(0, max)
  const size = (n: number | null) => (n !== null && Number.isInteger(n) && n >= 1 && n <= 50 ? n : null)
  let team_min = size(r.team_min)
  let team_max = size(r.team_max)
  if (team_min !== null && team_max !== null && team_min > team_max) [team_min, team_max] = [null, null] // contradictory: trust neither
  return { criteria: list(r.criteria, 12, 300), tracks: list(r.tracks, 10, 200), rules: list(r.rules, 12, 400), team_min, team_max }
}

export const PASTE_MIN = 30
export const PASTE_MAX = 40_000
