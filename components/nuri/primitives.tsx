'use client'

import { useSyncExternalStore } from 'react'
import { Clock, Globe2, MapPin, Map as MapIcon } from 'lucide-react'
import { countdownParts } from '@/lib/calendar'
import { LOCATION_LABELS, type Category, type LocationMode } from '@/lib/types'
import { cn } from '@/lib/utils'

const CATEGORY_TEXT: Record<Category, string> = {
  Hackathon: 'text-hackathon',
  Certification: 'text-certification',
  Research: 'text-research',
}

const CATEGORY_LABELS: Record<Category, string> = {
  Hackathon: 'Hackathon',
  Certification: 'Certification',
  Research: 'Research',
}

/** A coloured dot and a label: quiet, scannable, no boxes. */
export function CategoryBadge({ category, className }: { category: Category; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium', CATEGORY_TEXT[category], className)}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {CATEGORY_LABELS[category]}
    </span>
  )
}

const LOCATION_ICONS = { Zimbabwe: MapPin, Africa: MapIcon, Remote: Globe2 } as const

export function LocationPill({ mode }: { mode: LocationMode }) {
  const Icon = LOCATION_ICONS[mode]
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <Icon className="size-3" aria-hidden="true" />
      {LOCATION_LABELS[mode]}
    </span>
  )
}

/** Compact fit indicator for lists: a number and a thin bar. */
export function FitMeter({ score, className }: { score: number; className?: string }) {
  const tone = score >= 85 ? 'bg-primary' : score >= 65 ? 'bg-foreground/60' : 'bg-muted-foreground/50'
  return (
    <div className={cn('flex shrink-0 flex-col items-end gap-1', className)} role="img" aria-label={`${score}% profile fit`}>
      <span className="font-mono text-sm font-medium text-foreground tabular-nums">
        {score}
        <span className="text-xs text-muted-foreground">%</span>
      </span>
      <span className="h-1 w-12 overflow-hidden rounded-full bg-secondary">
        <span className={cn('block h-full rounded-full', tone)} style={{ width: `${score}%` }} />
      </span>
    </div>
  )
}

export function FitRing({ score, size = 44 }: { score: number; size?: number }) {
  const stroke = 4
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const offset = c - (score / 100) * c
  const tone = score >= 85 ? 'text-primary' : score >= 65 ? 'text-foreground' : 'text-muted-foreground'
  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${score}% profile fit`}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-border" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          className={cn('stroke-current', tone)}
        />
      </svg>
      <span className={cn('absolute font-mono text-xs font-semibold', tone)}>{score}</span>
    </div>
  )
}

const subscribeMinute = (cb: () => void) => {
  const id = setInterval(cb, 30_000)
  return () => clearInterval(id)
}
const getMinute = () => Math.floor(Date.now() / 30_000) * 30_000

export function useNow() {
  return useSyncExternalStore(subscribeMinute, getMinute, () => 0)
}

export function Countdown({ deadline, className }: { deadline: string | null; className?: string }) {
  const now = useNow()
  if (!deadline) {
    return (
      <span className={cn('inline-flex items-center gap-1 font-mono text-xs text-muted-foreground', className)}>
        <Clock className="size-3" aria-hidden="true" />
        Rolling
      </span>
    )
  }
  if (now === 0) {
    return <span className={cn('font-mono text-xs text-muted-foreground', className)}>--</span>
  }
  const parts = countdownParts(deadline, now)!
  const urgent = !parts.expired && parts.hours < 72
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 font-mono text-xs',
        parts.expired ? 'text-muted-foreground line-through' : urgent ? 'text-urgent' : 'text-foreground',
        className,
      )}
    >
      {urgent ? (
        <span className="size-1.5 rounded-full bg-urgent" aria-hidden="true" />
      ) : (
        <Clock className="size-3" aria-hidden="true" />
      )}
      {parts.label}
      {urgent && <span className="sr-only"> (closing soon)</span>}
    </span>
  )
}
