'use client'

import { useState } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Opportunity } from '@/lib/types'
import { useNow } from './primitives'

function Bar({ label, value, note }: { label: string; value: number | null; note: string }) {
  const tone = value === null ? 'bg-muted' : value >= 75 ? 'bg-primary' : value >= 50 ? 'bg-foreground/70' : 'bg-urgent'
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-foreground">{label}</span>
        <span className="font-mono text-xs text-muted-foreground">{value === null ? 'n/a' : `${value}/100`}</span>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-secondary"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value ?? undefined}
      >
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${value ?? 0}%` }} />
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">{note}</p>
    </div>
  )
}

/** Runway is computed from the deadline, not by the AI: more days left means more time to prepare. */
function runway(deadline: string | null, now: number) {
  if (!deadline || now === 0) return { value: null, note: deadline ? '' : 'Rolling deadline, no time pressure.' }
  const days = (new Date(deadline).getTime() - now) / 86_400_000
  if (days <= 0) return { value: 0, note: 'Closed.' }
  const value = Math.round(Math.min(1, days / 14) * 100)
  return { value, note: days < 1 ? 'Under a day left.' : `About ${Math.round(days)} day${Math.round(days) === 1 ? '' : 's'} to prepare.` }
}

export function ScoreBreakdown({
  opp,
  onRescore,
}: {
  opp: Opportunity
  onRescore: (id: string) => Promise<void>
}) {
  const now = useNow()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const b = opp.fit_breakdown
  const r = runway(opp.deadline, now)

  async function rescore() {
    setBusy(true)
    setError(null)
    try {
      await onRescore(opp.id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not re-score')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col gap-3 border-b border-border p-6" aria-labelledby="fit-heading">
      <div className="flex items-center justify-between gap-2">
        <h3 id="fit-heading" className="text-sm font-semibold text-foreground">
          Why {opp.fit_score}%?
        </h3>
        <Button variant="outline" size="sm" onClick={rescore} disabled={busy}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          {b ? 'Re-score with my profile' : 'Break down this score'}
        </Button>
      </div>

      <p className="text-sm leading-relaxed text-muted-foreground text-pretty">
        {opp.fit_reasoning ?? 'No fit analysis available yet.'}
      </p>

      {b ? (
        <div className="flex flex-col gap-4">
          <Bar label="Skills match" value={b.skills} note={b.skills_note} />
          <Bar label="Interest alignment" value={b.interests} note={b.interests_note} />
          <Bar label="Eligibility (location & rules)" value={b.eligibility} note={b.eligibility_note} />
          <Bar label="Time to prepare" value={r.value} note={r.note} />
          <p className="text-xs text-muted-foreground">
            The AI judges the overall score; these bars show what drove it. They are not a weighted sum. Time to prepare is calculated from the deadline.
          </p>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          This opportunity was saved before score breakdowns existed. Break it down to see what drives the number.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}
