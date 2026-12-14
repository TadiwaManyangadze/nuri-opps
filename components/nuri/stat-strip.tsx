'use client'

import { useMemo } from 'react'
import type { Opportunity } from '@/lib/types'
import { cn } from '@/lib/utils'
import { useNow } from './primitives'

const DAY = 86_400_000

export function computeStats(opportunities: Opportunity[], now: number) {
  const real = opportunities.filter((o) => o.source !== 'sample') // demo rows never count
  return {
    fresh: real.filter((o) => now - new Date(o.discovered_at).getTime() < DAY).length,
    closing: real.filter((o) => {
      if (!o.deadline || o.status === 'submitted' || o.status === 'won') return false
      const ms = new Date(o.deadline).getTime() - now
      return ms > 0 && ms < 5 * DAY
    }).length,
    strong: real.filter((o) => o.fit_score >= 85).length,
    submitted: real.filter((o) => o.status === 'submitted' || o.status === 'won').length,
  }
}

/** One quiet panel with four figures. Numbers use tabular figures so they never jitter. */
export function StatStrip({ opportunities }: { opportunities: Opportunity[] }) {
  const now = useNow()
  const s = useMemo(() => (now ? computeStats(opportunities, now) : null), [opportunities, now])
  const items = [
    { label: 'New in 24 hours', value: s?.fresh },
    { label: 'Closing in 5 days', value: s?.closing, urgent: (s?.closing ?? 0) > 0 },
    { label: 'Strong fit (85%+)', value: s?.strong },
    { label: 'Submitted', value: s?.submitted },
  ]
  return (
    <dl className="grid grid-cols-2 divide-border overflow-hidden rounded-xl border border-border bg-card sm:grid-cols-4 sm:divide-x">
      {items.map((it, i) => (
        <div key={it.label} className={cn('flex flex-col gap-1 p-4', i % 2 === 1 && 'border-l border-border sm:border-l-0', i > 1 && 'border-t border-border sm:border-t-0')}>
          <dt className="text-xs text-muted-foreground">{it.label}</dt>
          <dd className={cn('text-2xl font-semibold tabular-nums', it.urgent ? 'text-urgent' : 'text-foreground')}>{it.value ?? '–'}</dd>
        </div>
      ))}
    </dl>
  )
}
