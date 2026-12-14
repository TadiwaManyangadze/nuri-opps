import { z } from 'zod'
import type { Category } from '@/lib/types'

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
    next && `Next step in their plan: ${next.title}${next.due ? ` (due ${next.due})` : ''}`,
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 3000)
}
