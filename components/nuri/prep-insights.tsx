'use client'

import { useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { applyAiScores, reviewIsStale, type IdeaReview, type Prep, type Winners } from '@/lib/prep'
import { cn } from '@/lib/utils'

type Change = (fn: (p: Prep) => Prep) => void

async function post<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string }).error ?? 'Something went wrong')
  return data as T
}

const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/* ----------------------------------------------------------------------------- idea review */

export function useIdeaReview(oppId: string, prep: Prep, change: Change) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run() {
    setLoading(true)
    setError(null)
    try {
      const review = await post<IdeaReview>(`/api/opportunities/${oppId}/prep/review`, prep)
      change((p) => ({ ...p, review }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not review your idea')
    } finally {
      setLoading(false)
    }
  }
  return { run, loading, error }
}

function List({ title, items, tone }: { title: string; items: string[]; tone?: 'risk' }) {
  if (items.length === 0) return null
  return (
    <div className="flex flex-col gap-1.5">
      <h5 className="text-sm font-medium text-foreground">{title}</h5>
      <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
        {items.map((t, i) => (
          <li key={i} className="flex gap-2">
            <span className={cn('mt-2 size-1 shrink-0 rounded-full', tone === 'risk' ? 'bg-urgent' : 'bg-muted-foreground/60')} aria-hidden="true" />
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ReviewResult({ prep, change }: { prep: Prep; change: Change }) {
  const review = prep.review
  if (!review) return null
  const stale = reviewIsStale(prep)
  const byId = new Map(review.items.map((i) => [i.criterion_id, i]))
  const fillable = prep.criteria.some((c) => c.score === 0 && byId.has(c.id))

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-secondary/40 p-4" aria-label="AI review of your idea">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground">Review of your idea · {fmt(review.at)}</h4>
        {stale && <span className="text-xs font-medium text-urgent">Your idea has changed since this review. Review it again.</span>}
      </div>

      <ul className="flex flex-col gap-3">
        {prep.criteria.map((c) => {
          const item = byId.get(c.id)
          if (!item) return null
          const higher = c.score > 0 && c.score - item.score >= 2
          return (
            <li key={c.id} className="flex flex-col gap-1 border-b border-border pb-3 last:border-b-0 last:pb-0">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-medium text-foreground">{c.text}</span>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  You {c.score || '–'}/5 · Reviewer {item.score}/5
                </span>
              </div>
              {higher && <p className="text-xs font-medium text-urgent">You rate this higher than the reviewer does. Worth a second look.</p>}
              <p className="text-sm text-muted-foreground">{item.why}</p>
              {item.improve && (
                <p className="text-sm text-foreground">
                  <span className="font-medium">To improve:</span> {item.improve}
                </p>
              )}
            </li>
          )
        })}
      </ul>

      {fillable && (
        <div>
          <Button variant="outline" size="sm" onClick={() => change((p) => applyAiScores(p))}>
            Fill my unrated criteria with these scores
          </Button>
          <p className="mt-1 text-xs text-muted-foreground">Your own ratings are never changed.</p>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <List title="Strengths" items={review.strengths} />
        <List title="Risks" items={review.risks} tone="risk" />
      </div>
      {review.scope && (
        <div className="flex flex-col gap-1">
          <h5 className="text-sm font-medium text-foreground">What to cut to finish in time</h5>
          <p className="text-sm text-muted-foreground">{review.scope}</p>
        </div>
      )}
      {review.demo && (
        <div className="flex flex-col gap-1">
          <h5 className="text-sm font-medium text-foreground">Make the demo count</h5>
          <p className="text-sm text-muted-foreground">{review.demo}</p>
        </div>
      )}
      <List title="Questions judges may ask" items={review.judge_questions} />
      <p className="text-xs text-muted-foreground">An AI reviewer’s opinion of your idea text, not a prediction of results. Use it to find weak spots, not as a verdict.</p>
    </div>
  )
}

/* ---------------------------------------------------------------------------- past winners */

export function useWinners(oppId: string, change: Change) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run() {
    setLoading(true)
    setError(null)
    try {
      const winners = await post<Winners>(`/api/opportunities/${oppId}/prep/winners`)
      change((p) => ({ ...p, winners }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not look up past winners')
    } finally {
      setLoading(false)
    }
  }
  return { run, loading, error }
}

export function WinnersResult({ winners }: { winners: Winners }) {
  return (
    <div className="flex flex-col gap-4">
      {winners.items.length === 0 ? (
        <p role="status" className="rounded-md bg-secondary/60 px-3 py-2 text-sm text-foreground">
          {winners.note ?? 'No past winners found.'} Check the organiser’s own site or social pages, and note what you find under Notes.
        </p>
      ) : (
        <>
          {winners.patterns.length > 0 && (
            <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-secondary/40 p-4">
              <h4 className="text-sm font-semibold text-foreground">What winners had in common</h4>
              <ul className="flex flex-col gap-1 text-sm text-foreground">
                {winners.patterns.map((p, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="mt-2 size-1 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                    <span>
                      {p.text} <span className="text-xs text-muted-foreground">(seen in {p.count} winners)</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ul className="flex flex-col gap-3">
            {winners.items.map((w) => (
              <li key={`${w.project}-${w.url}`} className="flex flex-col gap-1 rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">{w.project}</span>
                  <span className="text-xs text-muted-foreground">{[winners.edition, w.track, w.prize].filter(Boolean).join(' · ')}</span>
                </div>
                <p className="text-sm text-muted-foreground">{w.what_it_does}</p>
                {w.why_it_won && (
                  <p className="text-sm text-foreground">
                    <span className="font-medium">Why it won:</span> {w.why_it_won}
                  </p>
                )}
                <a href={w.url} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1 text-xs text-primary underline-offset-4 hover:underline">
                  Source page
                  <ArrowUpRight className="size-3" aria-hidden="true" />
                  <span className="sr-only"> (opens in new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="text-xs text-muted-foreground">
        Found by web search and read by AI, last run {fmt(winners.at)}. Every entry links to the page it came from. Check the source before you rely on a detail.
      </p>
    </div>
  )
}
