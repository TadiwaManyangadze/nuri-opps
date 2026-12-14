'use client'

import { useState } from 'react'
import { ArrowUpRight, CalendarPlus, Check, ClipboardCheck, Copy, Download, Loader2, RefreshCw, Sparkles } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { downloadIcs, googleCalendarUrl } from '@/lib/calendar'
import { STATUSES, STATUS_LABELS, type Opportunity, type Status } from '@/lib/types'
import { ApplyCopilot } from './apply-copilot'
import { ScoreBreakdown } from './score-breakdown'
import { CategoryBadge, Countdown, FitRing, LocationPill } from './primitives'

export function InspectorDrawer({
  opp,
  onClose,
  onUpdate,
  onRegenerate,
  onRescore,
  onOpenPrep,
}: {
  opp: Opportunity | null
  onClose: () => void
  onUpdate: (id: string, patch: Partial<Opportunity>) => Promise<void>
  onRegenerate: (id: string) => Promise<void>
  onRescore: (id: string) => Promise<void>
  onOpenPrep: (id: string) => void
}) {
  return (
    <Sheet open={Boolean(opp)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto border-border bg-background p-0 sm:max-w-xl">
        {opp && <InspectorBody key={opp.id} opp={opp} onUpdate={onUpdate} onRegenerate={onRegenerate} onRescore={onRescore} onOpenPrep={onOpenPrep} />}
      </SheetContent>
    </Sheet>
  )
}

function InspectorBody({
  opp,
  onUpdate,
  onRegenerate,
  onRescore,
  onOpenPrep,
}: {
  opp: Opportunity
  onUpdate: (id: string, patch: Partial<Opportunity>) => Promise<void>
  onRegenerate: (id: string) => Promise<void>
  onRescore: (id: string) => Promise<void>
  onOpenPrep: (id: string) => void
}) {
  const [copied, setCopied] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [pitchError, setPitchError] = useState<string | null>(null)
  const calendarUrl = googleCalendarUrl(opp)
  const checked = new Set(opp.checked_requirements)
  const doneCount = opp.requirements.filter((_, i) => checked.has(i)).length

  function toggleRequirement(i: number) {
    const next = new Set(checked)
    if (next.has(i)) next.delete(i)
    else next.add(i)
    onUpdate(opp.id, { checked_requirements: [...next].sort((a, b) => a - b) })
  }

  async function copyPitch() {
    if (!opp.tailored_pitch) return
    await navigator.clipboard.writeText(opp.tailored_pitch)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  async function regenerate() {
    setRegenerating(true)
    setPitchError(null)
    try {
      await onRegenerate(opp.id)
    } catch (e) {
      setPitchError(e instanceof Error ? e.message : 'Could not generate pitch')
    } finally {
      setRegenerating(false)
    }
  }

  return (
    <div className="flex flex-col">
      <SheetHeader className="gap-4 border-b border-border p-6 pr-12">
        <div className="flex flex-wrap items-center gap-1.5">
          <CategoryBadge category={opp.category} />
          <LocationPill mode={opp.location_mode} />
        </div>
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <SheetTitle className="text-xl font-semibold leading-snug text-balance text-foreground">{opp.title}</SheetTitle>
            <SheetDescription className="text-sm text-muted-foreground">
              {opp.organizer ?? 'Unknown organizer'}
            </SheetDescription>
          </div>
          <FitRing score={opp.fit_score} size={56} />
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-muted-foreground">Deadline</span>
            <Countdown deadline={opp.deadline} className="text-sm" />
          </div>
          {opp.prize_or_value && (
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">Value</span>
              <span className="text-sm text-foreground">{opp.prize_or_value}</span>
            </div>
          )}
          <div className="flex flex-col gap-0.5">
            <label htmlFor="drawer-status" className="text-xs text-muted-foreground">
              Pipeline stage
            </label>
            <select
              id="drawer-status"
              value={opp.status}
              onChange={(e) => onUpdate(opp.id, { status: e.target.value as Status })}
              className="rounded-md border border-border bg-secondary px-2 py-1 text-sm text-foreground"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={opp.apply_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            Open application
            <ArrowUpRight className="size-4" aria-hidden="true" />
            <span className="sr-only"> (opens in new tab)</span>
          </a>
          <Button variant="outline" onClick={() => onOpenPrep(opp.id)} className="h-9 gap-1.5">
            <ClipboardCheck className="size-4" aria-hidden="true" />
            {opp.prep ? 'Open prep room' : 'Start prep room'}
          </Button>
          {opp.deadline && (
            <>
              <Button variant="outline" onClick={() => downloadIcs(opp)} className="h-9 gap-1.5">
                <Download className="size-4" aria-hidden="true" />
                .ics reminder
              </Button>
              {calendarUrl && (
                <a
                  href={calendarUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-3 text-sm text-foreground hover:bg-secondary"
                >
                  <CalendarPlus className="size-4" aria-hidden="true" />
                  Google Calendar
                  <span className="sr-only"> (opens in new tab)</span>
                </a>
              )}
            </>
          )}
        </div>
        {opp.deadline && (
          <p className="text-xs text-muted-foreground">Calendar reminders are set 48 hours before the deadline.</p>
        )}
      </SheetHeader>

      <section className="flex flex-col gap-3 border-b border-border p-6" aria-labelledby="reqs-heading">
        <div className="flex items-center justify-between">
          <h3 id="reqs-heading" className="text-sm font-semibold text-foreground">
            Eligibility & submission checklist
          </h3>
          <span className="font-mono text-xs text-muted-foreground">
            {doneCount}/{opp.requirements.length}
          </span>
        </div>
        {opp.requirements.length === 0 ? (
          <p className="text-sm text-muted-foreground">No requirements were extracted. Check the source page.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {opp.requirements.map((req, i) => (
              <li key={i}>
                <label className="flex cursor-pointer items-start gap-3 rounded-md p-2 text-sm leading-relaxed hover:bg-secondary">
                  <Checkbox checked={checked.has(i)} onCheckedChange={() => toggleRequirement(i)} className="mt-0.5" />
                  <span className={checked.has(i) ? 'text-muted-foreground line-through' : 'text-foreground'}>{req}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ScoreBreakdown opp={opp} onRescore={onRescore} />

      <section className="flex flex-col gap-3 p-6" aria-labelledby="pitch-heading">
        <div className="flex items-center justify-between gap-2">
          <h3 id="pitch-heading" className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Sparkles className="size-4 text-primary" aria-hidden="true" />
            Tailored application pitch
          </h3>
          <div className="flex gap-1.5">
            <Button variant="outline" size="sm" onClick={copyPitch} disabled={!opp.tailored_pitch}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
            <Button variant="outline" size="sm" onClick={regenerate} disabled={regenerating}>
              {regenerating ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
              {opp.tailored_pitch ? 'Regenerate' : 'Generate'}
            </Button>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 text-sm leading-relaxed text-foreground whitespace-pre-wrap">
          {regenerating ? (
            <span className="text-muted-foreground">Drafting a new pitch from your builder profile...</span>
          ) : (
            opp.tailored_pitch ?? <span className="text-muted-foreground">No pitch yet. Generate one.</span>
          )}
        </div>
        {pitchError && (
          <p role="alert" className="text-sm text-destructive">
            {pitchError}
          </p>
        )}
      </section>

      <ApplyCopilot opp={opp} onUsePitch={(text) => onUpdate(opp.id, { tailored_pitch: text })} />
    </div>
  )
}
