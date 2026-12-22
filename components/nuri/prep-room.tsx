'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, ClipboardCheck, Copy, Loader2, Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  addTask, coverage, isOverdue, PASTE_MAX, PASTE_MIN, reviewBlocker, reviewIsStale, LINK_KEYS, LINK_LABELS, linkError, mergeResearch, missingRoles, nextTask, prepSchema,
  readiness, regeneratePlan, ROLE_SUGGESTIONS, type Prep, type PrepResearch,
} from '@/lib/prep'
import type { Opportunity } from '@/lib/types'
import { cn } from '@/lib/utils'
import { CategoryBadge, Countdown } from './primitives'
import { ReviewResult, useIdeaReview, useWinners, WinnersResult } from './prep-insights'

type OnUpdate = (id: string, patch: { prep: Prep }) => Promise<void>

const fmtDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

/* ------------------------------------------------------------------------- saving draft */

type SaveState = 'saved' | 'saving' | 'error' | 'invalid'

/** Keeps edits instant in the UI and saves them half a second after you stop typing. */
function usePrepDraft(opp: Opportunity, onUpdate: OnUpdate) {
  const [prep, setPrep] = useState<Prep>(opp.prep as Prep)
  const [state, setState] = useState<SaveState>('saved')
  const latest = useRef(prep)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dirty = useRef(false)
  const inflight = useRef(0)
  // The parent hands us a new function on every render. Keep the latest in a ref so saving and the
  // leave-the-room flush do not restart (or fire early) each time the list refreshes.
  const onUpdateRef = useRef(onUpdate)
  useEffect(() => {
    onUpdateRef.current = onUpdate
  })

  const save = useCallback(
    async (next: Prep) => {
      dirty.current = false
      if (!prepSchema.safeParse(next).success) return setState('invalid')
      setState('saving')
      inflight.current += 1
      try {
        await onUpdateRef.current(opp.id, { prep: next })
        setState('saved')
      } catch {
        setState('error')
      } finally {
        inflight.current -= 1
      }
    },
    [opp.id],
  )

  const change = useCallback(
    (fn: (p: Prep) => Prep) => {
      const next = fn(latest.current)
      latest.current = next
      dirty.current = true
      setPrep(next)
      setState('saving')
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => void save(next), 500)
    },
    [save],
  )

  // A step ticked off from Telegram arrives as new data. Adopt it only when you are not mid-edit and
  // nothing is saving, so it can never overwrite what you are typing.
  useEffect(() => {
    const incoming = opp.prep
    if (!incoming || dirty.current || inflight.current > 0) return
    if (JSON.stringify(incoming) !== JSON.stringify(latest.current)) {
      latest.current = incoming
      setPrep(incoming)
      setState('saved')
    }
  }, [opp.prep])

  // Leaving the room (or switching to another) must not lose the last edit.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
      if (dirty.current && prepSchema.safeParse(latest.current).success) void onUpdateRef.current(opp.id, { prep: latest.current })
    },
    [opp.id],
  )

  return { prep, change, state }
}

/* ------------------------------------------------------------------------ small parts */

function Section({ id, title, hint, action, children }: { id: string; title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h3 id={id} className="text-base font-semibold text-foreground">
            {title}
          </h3>
          {hint && <p className="max-w-prose text-sm text-muted-foreground">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function AddRow({ label, placeholder, onAdd, max, count }: { label: string; placeholder: string; onAdd: (v: string) => void; max: number; count: number }) {
  const [value, setValue] = useState('')
  const id = useId()
  const submit = () => {
    if (!value.trim()) return
    onAdd(value.trim())
    setValue('')
  }
  return (
    <div className="flex gap-2">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Input
        id={id}
        value={value}
        placeholder={count >= max ? `Limit of ${max} reached` : placeholder}
        disabled={count >= max}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            submit()
          }
        }}
        className="h-9"
      />
      <Button variant="outline" onClick={submit} disabled={!value.trim() || count >= max} className="h-9 shrink-0">
        <Plus className="size-4" aria-hidden="true" />
        Add
      </Button>
    </div>
  )
}

function StringList({
  label, items, onChange, placeholder, max, empty,
}: { label: string; items: string[]; onChange: (items: string[]) => void; placeholder: string; max: number; empty: string }) {
  return (
    <div className="flex flex-col gap-2">
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {items.map((item, i) => (
            <li key={`${i}-${item}`} className="flex items-start gap-2 rounded-md bg-secondary/60 px-3 py-2 text-sm text-foreground">
              <span className="flex-1">{item}</span>
              <button
                type="button"
                onClick={() => onChange(items.filter((_, j) => j !== i))}
                className="mt-0.5 shrink-0 cursor-pointer text-muted-foreground hover:text-foreground"
                aria-label={`Remove: ${item}`}
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <AddRow label={label} placeholder={placeholder} max={max} count={items.length} onAdd={(v) => onChange([...items, v])} />
    </div>
  )
}

function RatingRow({ text, score, onScore, onRemove }: { text: string; score: number; onScore: (n: number) => void; onRemove: () => void }) {
  return (
    <li className="flex flex-col gap-2 rounded-md border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-sm text-foreground">{text}</span>
      <div className="flex shrink-0 items-center gap-2">
        <div role="radiogroup" aria-label={`How well your idea covers: ${text}`} className="inline-flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={score === n}
              aria-label={`${n} out of 5`}
              onClick={() => onScore(score === n ? 0 : n)}
              className={cn(
                'nuri-row size-8 cursor-pointer rounded-md border text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring',
                score === n
                  ? 'border-primary bg-primary text-primary-foreground'
                  : score >= n
                    ? 'border-primary/40 bg-primary/10 text-foreground'
                    : 'border-input text-muted-foreground hover:bg-secondary',
              )}
            >
              {n}
            </button>
          ))}
        </div>
        <button type="button" onClick={onRemove} className="cursor-pointer text-muted-foreground hover:text-foreground" aria-label={`Remove criterion: ${text}`}>
          <Trash2 className="size-4" />
        </button>
      </div>
    </li>
  )
}

/* --------------------------------------------------------------------------- the room */

function RoomBody({
  opp, onUpdate, onOpenDetails, cardSlug, autoRead,
}: { opp: Opportunity; onUpdate: OnUpdate; onOpenDetails: (id: string) => void; cardSlug: string | null; autoRead: boolean }) {
  const { prep, change, state } = usePrepDraft(opp, onUpdate)
  const [researching, setResearching] = useState(false)
  const [researchNote, setResearchNote] = useState<string | null>(null)
  const [showPaste, setShowPaste] = useState(false)
  const [pasted, setPasted] = useState('')
  const [pasting, setPasting] = useState(false)
  const [copied, setCopied] = useState(false)
  const [newDue, setNewDue] = useState('')
  const [newTask, setNewTask] = useState('')
  const now = Date.now()
  const winnersRun = useWinners(opp.id, change)
  const reviewRun = useIdeaReview(opp.id, prep, change)
  const blocker = reviewBlocker(prep)

  const ready = useMemo(() => readiness(prep), [prep])
  const cov = useMemo(() => coverage(prep), [prep])
  const gaps = useMemo(() => missingRoles(prep), [prep])
  const next = nextTask(prep)
  const open = prep.tasks.filter((t) => !t.done).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))
  const done = prep.tasks.filter((t) => t.done)

  async function research() {
    setResearching(true)
    setResearchNote(null)
    try {
      const res = await fetch(`/api/opportunities/${opp.id}/prep/research`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not read the page')
      applyResearch(data as PrepResearch, 'the page')
    } catch (e) {
      // The page could not be read, so offer the next best thing straight away.
      setResearchNote(`${e instanceof Error ? e.message : 'Could not read the page'} You can paste the rules below instead.`)
      setShowPaste(true)
    } finally {
      setResearching(false)
    }
  }

  function applyResearch(r: PrepResearch, source: string) {
    const found = r.criteria.length + r.rules.length + r.tracks.length
    change((p) => mergeResearch(p, r, Date.now()))
    setResearchNote(
      found === 0
        ? `Nothing in ${source} states any criteria or rules. Check the official page and add what matters.`
        : `Added from ${source}: ${r.criteria.length} criteria, ${r.tracks.length} tracks, ${r.rules.length} rules. Check them against the official page.`,
    )
  }

  async function pasteRules() {
    setPasting(true)
    setResearchNote(null)
    try {
      const res = await fetch(`/api/opportunities/${opp.id}/prep/paste`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: pasted }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not read that text')
      applyResearch(data as PrepResearch, 'what you pasted')
      setPasted('')
      setShowPaste(false)
    } catch (e) {
      setResearchNote(e instanceof Error ? e.message : 'Could not read that text')
    } finally {
      setPasting(false)
    }
  }

  async function copyCard() {
    if (!cardSlug) return
    await navigator.clipboard.writeText(`${window.location.origin}/u/${cardSlug}`)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const setTask = (id: string, patch: Partial<Prep['tasks'][number]>) =>
    change((p) => ({ ...p, tasks: p.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }))

  // A brand-new room reads the official page once, so you start with the criteria filled in.
  const autoRan = useRef(false)
  useEffect(() => {
    if (autoRead && !autoRan.current && !prep.researched_at && prep.criteria.length === 0) {
      autoRan.current = true
      void research()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const statusText = { saved: 'All changes saved', saving: 'Saving…', error: 'Could not save. It will retry on your next change.', invalid: 'Fix the highlighted link to save.' }[state]

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {/* header + readiness */}
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-2">
            <h2 className="text-xl font-semibold text-balance text-foreground">{opp.title}</h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <CategoryBadge category={opp.category} />
              <Countdown deadline={opp.deadline} />
              {opp.organizer && <span className="text-xs text-muted-foreground">{opp.organizer}</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenDetails(opp.id)}>
              Details &amp; Copilot
            </Button>
            <a
              href={opp.apply_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Official page
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
              <span className="sr-only"> (opens in new tab)</span>
            </a>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:gap-6">
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-semibold tabular-nums text-foreground" aria-label={`${ready.percent} percent ready`}>
              {ready.percent}%
            </span>
            <span className="text-sm text-muted-foreground">ready</span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="h-1.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label="Readiness" aria-valuemin={0} aria-valuemax={100} aria-valuenow={ready.percent}>
              <div className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${ready.percent}%` }} />
            </div>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {ready.parts.map((p) => (
                <li key={p.key}>
                  <span className="font-medium text-foreground">{p.label}</span> · {p.detail}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {next && (
          <p className="rounded-md bg-secondary/60 px-3 py-2 text-sm text-foreground">
            <span className="font-medium">Next step:</span> {next.title}
            {next.due && <span className={cn('ml-1', isOverdue(next, now) ? 'font-medium text-urgent' : 'text-muted-foreground')}>· {isOverdue(next, now) ? 'overdue, was due' : 'due'} {fmtDay(next.due)}</span>}
          </p>
        )}
        <p className="text-xs text-muted-foreground" role="status" aria-live="polite">
          {statusText}
        </p>
      </div>

      {/* plan */}
      <Section
        id="plan-h"
        title="Plan"
        hint="Counted back from the deadline. Tick steps off as you go."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => change((p) => regeneratePlan(p, opp.category, opp.deadline, Date.now()))}
            title="Reschedules the remaining steps from today. Finished steps and your own tasks are kept."
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Rebuild schedule
          </Button>
        }
      >
        {open.length === 0 && done.length > 0 && <p className="text-sm text-foreground">Every step is done. Time to submit.</p>}
        <ul className="flex flex-col divide-y divide-border">
          {open.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
              <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-sm text-foreground">
                <Checkbox checked={false} onCheckedChange={() => setTask(t.id, { done: true })} className="mt-0.5" />
                <span>{t.title}</span>
              </label>
              {isOverdue(t, now) && <span className="text-xs font-medium text-urgent">Overdue</span>}
              <input
                type="date"
                aria-label={`Due date for: ${t.title}`}
                value={t.due ?? ''}
                onChange={(e) => setTask(t.id, { due: e.target.value || null })}
                className="h-8 rounded-md border border-input bg-card px-2 text-xs text-foreground"
              />
              {!t.auto && (
                <button type="button" onClick={() => change((p) => ({ ...p, tasks: p.tasks.filter((x) => x.id !== t.id) }))} className="cursor-pointer text-muted-foreground hover:text-foreground" aria-label={`Delete task: ${t.title}`}>
                  <Trash2 className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
        {done.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">Completed ({done.length})</summary>
            <ul className="mt-2 flex flex-col gap-1.5">
              {done.map((t) => (
                <li key={t.id}>
                  <label className="flex cursor-pointer items-start gap-3 text-muted-foreground line-through">
                    <Checkbox checked onCheckedChange={() => setTask(t.id, { done: false })} className="mt-0.5" />
                    <span>{t.title}</span>
                  </label>
                </li>
              ))}
            </ul>
          </details>
        )}
        <form
          className="flex flex-wrap gap-2 border-t border-border pt-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!newTask.trim()) return
            change((p) => addTask(p, newTask, newDue || null))
            setNewTask('')
            setNewDue('')
          }}
        >
          <label htmlFor="new-task" className="sr-only">
            Add your own task
          </label>
          <Input id="new-task" value={newTask} onChange={(e) => setNewTask(e.target.value)} placeholder="Add your own task, e.g. ask about API credits" className="h-9 min-w-48 flex-1" maxLength={200} />
          <input type="date" aria-label="Due date for the new task" value={newDue} onChange={(e) => setNewDue(e.target.value)} className="h-9 rounded-md border border-input bg-card px-2 text-sm text-foreground" />
          <Button type="submit" variant="outline" className="h-9" disabled={!newTask.trim()}>
            <Plus className="size-4" aria-hidden="true" />
            Add task
          </Button>
        </form>
      </Section>

      {/* criteria */}
      <Section
        id="criteria-h"
        title="Judging criteria and rules"
        hint="Winning teams build for how they will be judged. Rate how well your idea covers each criterion, honestly."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowPaste((v) => !v)} aria-expanded={showPaste}>
              Paste the rules
            </Button>
            <Button variant="outline" size="sm" onClick={research} disabled={researching}>
              {researching ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="size-3.5" aria-hidden="true" />}
              {researching ? 'Reading…' : prep.researched_at ? 'Read the page again' : 'Read from the official page'}
            </Button>
          </div>
        }
      >
        {showPaste && (
          <div className="flex flex-col gap-2 rounded-lg border border-border p-4">
            <label htmlFor="paste-rules" className="text-sm font-medium text-foreground">
              Paste the rules or judging criteria from the official page
            </label>
            <Textarea
              id="paste-rules"
              rows={7}
              maxLength={PASTE_MAX}
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder="Open the official page, select the text about judging, rules, eligibility and team size, copy it, and paste it here."
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" onClick={pasteRules} disabled={pasting || pasted.trim().length < PASTE_MIN}>
                {pasting && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                {pasting ? 'Reading…' : 'Extract criteria and rules'}
              </Button>
              <span className="text-xs text-muted-foreground">
                {pasted.length.toLocaleString('en-US')} of {PASTE_MAX.toLocaleString('en-US')} characters. Only the criteria and rules it finds are saved, not your pasted text.
              </span>
            </div>
          </div>
        )}
        {researchNote && (
          <p role="status" className="rounded-md bg-secondary/60 px-3 py-2 text-sm text-foreground">
            {researchNote}
          </p>
        )}
        {prep.criteria.length === 0 ? (
          <p className="text-sm text-muted-foreground">No criteria yet. Read them from the official page, or add them yourself below.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {prep.criteria.map((c) => (
              <RatingRow
                key={c.id}
                text={c.text}
                score={c.score}
                onScore={(n) => change((p) => ({ ...p, criteria: p.criteria.map((x) => (x.id === c.id ? { ...x, score: n } : x)) }))}
                onRemove={() => change((p) => ({ ...p, criteria: p.criteria.filter((x) => x.id !== c.id) }))}
              />
            ))}
          </ul>
        )}
        <AddRow
          label="Add a judging criterion"
          placeholder="Add a criterion, e.g. Impact (30%)"
          max={20}
          count={prep.criteria.length}
          onAdd={(text) => change((p) => ({ ...p, criteria: [...p.criteria, { id: `k-${Math.random().toString(36).slice(2, 8)}`, text: text.slice(0, 300), score: 0 }] }))}
        />

        <div className="grid gap-5 border-t border-border pt-4 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <h4 className="text-sm font-medium text-foreground">Tracks and challenges</h4>
            <StringList label="Add a track" items={prep.tracks} onChange={(tracks) => change((p) => ({ ...p, tracks }))} placeholder="Add a track" max={12} empty="No tracks listed." />
          </div>
          <div className="flex flex-col gap-2">
            <h4 className="text-sm font-medium text-foreground">Rules and submission requirements</h4>
            <StringList label="Add a rule" items={prep.rules} onChange={(rules) => change((p) => ({ ...p, rules }))} placeholder="Add a rule or requirement" max={20} empty="No rules listed." />
          </div>
        </div>
      </Section>

      {/* past winners */}
      <Section
        id="winners-h"
        title="Past winners"
        hint="Learn from what won before. We search the web, read the best pages, and list only winners a page actually names."
        action={
          <Button variant="outline" size="sm" onClick={winnersRun.run} disabled={winnersRun.loading}>
            {winnersRun.loading ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="size-3.5" aria-hidden="true" />}
            {winnersRun.loading ? 'Searching…' : prep.winners ? 'Search again' : 'Find past winners'}
          </Button>
        }
      >
        {winnersRun.loading && <p className="text-sm text-muted-foreground">Searching and reading pages. This can take up to 30 seconds.</p>}
        {winnersRun.error && (
          <p role="alert" className="text-sm text-destructive">
            {winnersRun.error}
          </p>
        )}
        {prep.winners ? (
          <WinnersResult winners={prep.winners} />
        ) : (
          !winnersRun.loading && <p className="text-sm text-muted-foreground">Works best for events that run every year. New or one-off events usually have none.</p>
        )}
      </Section>

      {/* idea */}
      <Section id="idea-h" title="Your idea" hint="Two or three sentences: who it helps, what it does, and why it works.">
        <label htmlFor="idea" className="sr-only">
          Your idea
        </label>
        <Textarea id="idea" rows={4} maxLength={2000} value={prep.idea} onChange={(e) => change((p) => ({ ...p, idea: e.target.value }))} placeholder="An offline-first crop disease detector that works on cheap phones, for smallholder farmers who cannot reach an extension officer." />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" onClick={reviewRun.run} disabled={reviewRun.loading || Boolean(blocker)}>
            {reviewRun.loading ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="size-3.5" aria-hidden="true" />}
            {reviewRun.loading ? 'Reviewing…' : prep.review ? (reviewIsStale(prep) ? 'Review the updated idea' : 'Review again') : 'Review my idea against the criteria'}
          </Button>
          {blocker && <p className="text-xs text-muted-foreground">{blocker}</p>}
          {!blocker && prep.winners && prep.winners.items.length > 0 && <p className="text-xs text-muted-foreground">The review will also compare your idea with past winners.</p>}
        </div>
        {reviewRun.error && (
          <p role="alert" className="text-sm text-destructive">
            {reviewRun.error}
          </p>
        )}
        <ReviewResult prep={prep} change={change} />
        {cov.weakest.length > 0 && (
          <p className="text-sm text-foreground" role="status">
            <span className="font-medium">Weakest against the criteria:</span> {cov.weakest.map((c) => `${c.text} (${c.score}/5)`).join(', ')}. Strengthen these in your demo, or pick a track that rewards what you are best at.
          </p>
        )}
      </Section>

      {/* team */}
      <Section
        id="team-h"
        title="Team"
        hint={
          prep.team_size.min || prep.team_size.max
            ? `This event allows ${prep.team_size.min ?? 1} to ${prep.team_size.max ?? 'any number of'} people.`
            : 'Name who is in, and what each person owns.'
        }
      >
        <datalist id="roles">
          {ROLE_SUGGESTIONS.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
        {prep.team.length > 0 && (
          <ul className="flex flex-col gap-2">
            {prep.team.map((m) => (
              <li key={m.id} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                <Input aria-label="Name" value={m.name} onChange={(e) => change((p) => ({ ...p, team: p.team.map((x) => (x.id === m.id ? { ...x, name: e.target.value } : x)) }))} className="h-9" />
                <Input aria-label={`Role for ${m.name}`} list="roles" value={m.role} placeholder="Role" onChange={(e) => change((p) => ({ ...p, team: p.team.map((x) => (x.id === m.id ? { ...x, role: e.target.value } : x)) }))} className="h-9" />
                <Input aria-label={`Contact for ${m.name}`} value={m.contact} placeholder="WhatsApp or email" onChange={(e) => change((p) => ({ ...p, team: p.team.map((x) => (x.id === m.id ? { ...x, contact: e.target.value } : x)) }))} className="h-9" />
                <button type="button" onClick={() => change((p) => ({ ...p, team: p.team.filter((x) => x.id !== m.id) }))} className="cursor-pointer justify-self-start text-muted-foreground hover:text-foreground sm:self-center" aria-label={`Remove ${m.name}`}>
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <AddRow
          label="Add a team member"
          placeholder="Add a teammate by name"
          max={12}
          count={prep.team.length}
          onAdd={(name) => change((p) => ({ ...p, team: [...p.team, { id: `m-${Math.random().toString(36).slice(2, 8)}`, name: name.slice(0, 100), role: '', contact: '' }] }))}
        />
        {gaps.length > 0 && (
          <p className="text-sm text-foreground">
            <span className="font-medium">Still uncovered:</span> {gaps.join(', ')}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
          {cardSlug ? (
            <Button variant="outline" size="sm" onClick={copyCard}>
              <Copy className="size-3.5" aria-hidden="true" />
              {copied ? 'Link copied' : 'Copy my builder card link'}
            </Button>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {cardSlug ? 'Share it to recruit a teammate. It lists your skills and what you are looking for.' : 'Turn on your builder card in My profile to get a link you can share to recruit teammates.'}
          </p>
        </div>
      </Section>

      {/* submission pack */}
      <Section id="pack-h" title="Submission pack" hint="Everything a judge will click. Fill these in before the last day, not on it.">
        <div className="grid gap-4 sm:grid-cols-2">
          {LINK_KEYS.map((k) => {
            const err = linkError(prep.links[k])
            return (
              <div key={k} className="flex flex-col gap-1.5">
                <label htmlFor={`link-${k}`} className="text-sm font-medium text-foreground">
                  {LINK_LABELS[k]}
                </label>
                <Input id={`link-${k}`} inputMode="url" placeholder="https://" value={prep.links[k]} aria-invalid={Boolean(err)} aria-describedby={err ? `link-${k}-err` : undefined} onChange={(e) => change((p) => ({ ...p, links: { ...p.links, [k]: e.target.value.trim() } }))} className="h-9" />
                {err && (
                  <p id={`link-${k}-err`} className="text-xs text-destructive">
                    {err}
                  </p>
                )}
              </div>
            )
          })}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="notes" className="text-sm font-medium text-foreground">
            Notes
          </label>
          <Textarea id="notes" rows={3} maxLength={4000} value={prep.notes} onChange={(e) => change((p) => ({ ...p, notes: e.target.value }))} placeholder="Judges' names, demo-day logistics, passwords you will need, questions to ask the organisers." />
        </div>
      </Section>
    </div>
  )
}

/* -------------------------------------------------------------------------- list + view */

export function PrepView({
  opportunities, selectedId, onSelect, onUpdate, onStart, onOpenDetails, cardSlug, autoReadId,
}: {
  opportunities: Opportunity[]
  selectedId: string | null
  onSelect: (id: string) => void
  onUpdate: OnUpdate
  onStart: (id: string) => void
  onOpenDetails: (id: string) => void
  cardSlug: string | null
  autoReadId: string | null
}) {
  const real = opportunities.filter((o) => o.source !== 'sample')
  const rooms = real
    .filter((o) => o.prep !== null || o.status === 'shortlisted' || o.status === 'drafting')
    .sort((a, b) => {
      const finished = (o: Opportunity) => (o.status === 'submitted' || o.status === 'won' ? 1 : 0)
      return finished(a) - finished(b) || (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999')
    })
  const startable = real.filter((o) => o.prep === null && !rooms.includes(o) && o.status !== 'submitted' && o.status !== 'won')
  const selected = rooms.find((o) => o.id === selectedId) ?? rooms[0] ?? null

  if (rooms.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-input px-6 py-16 text-center">
        <ClipboardCheck className="size-8 text-muted-foreground" aria-hidden="true" />
        <div className="flex max-w-md flex-col gap-1.5">
          <p className="text-base font-semibold text-foreground">No prep rooms yet</p>
          <p className="text-sm text-muted-foreground">
            A prep room gives you a plan counted back from the deadline, the judging criteria, your team and a submission pack for one opportunity. Open any opportunity and choose “Start prep room”.
          </p>
        </div>
        {startable.length > 0 && <Starter options={startable} onStart={onStart} />}
      </div>
    )
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
      <nav aria-label="Prep rooms" className="flex flex-col gap-3 lg:sticky lg:top-20 lg:self-start">
        <ul className="flex flex-col gap-1.5">
          {rooms.map((o) => {
            const pct = o.prep ? readiness(o.prep).percent : null
            const active = selected?.id === o.id
            return (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => onSelect(o.id)}
                  aria-current={active ? 'true' : undefined}
                  className={cn(
                    'nuri-row flex w-full cursor-pointer flex-col gap-1.5 rounded-lg border p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active ? 'border-foreground/30 bg-card' : 'border-transparent hover:bg-secondary/60',
                  )}
                >
                  <span className="text-sm leading-snug font-medium text-foreground">{o.title}</span>
                  <span className="flex items-center justify-between gap-2">
                    <CategoryBadge category={o.category} />
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">{pct === null ? 'Not started' : `${pct}%`}</span>
                  </span>
                  <Countdown deadline={o.deadline} />
                </button>
              </li>
            )
          })}
        </ul>
        {startable.length > 0 && <Starter options={startable} onStart={onStart} />}
      </nav>

      {selected && (
        <div key={selected.id}>
          {selected.prep ? (
            <RoomBody opp={selected} onUpdate={onUpdate} onOpenDetails={onOpenDetails} cardSlug={cardSlug} autoRead={selected.id === autoReadId} />
          ) : (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-6">
              <h2 className="text-xl font-semibold text-foreground">{selected.title}</h2>
              <p className="text-sm text-muted-foreground">You shortlisted this. Start its prep room to get a plan counted back from the deadline.</p>
              <Button onClick={() => onStart(selected.id)}>Start prep room</Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Starter({ options, onStart }: { options: Opportunity[]; onStart: (id: string) => void }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        Start a room for…
      </label>
      <select
        id={id}
        value=""
        onChange={(e) => e.target.value && onStart(e.target.value)}
        className="h-9 w-full cursor-pointer rounded-md border border-input bg-card px-2.5 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value="">Choose an opportunity</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.title}
          </option>
        ))}
      </select>
    </div>
  )
}
