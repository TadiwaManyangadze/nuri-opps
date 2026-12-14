'use client'

import { useMemo } from 'react'
import { ArrowRight } from 'lucide-react'
import { rankWeek } from '@/lib/briefing'
import type { Opportunity } from '@/lib/types'
import { CategoryBadge, useNow } from './primitives'

export function BriefingCard({ opportunities, onOpen }: { opportunities: Opportunity[]; onOpen: (id: string) => void }) {
  const now = useNow()
  const top = useMemo(() => (now ? rankWeek(opportunities, now) : []), [opportunities, now])

  return (
    <section aria-labelledby="briefing-heading" className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-baseline justify-between gap-3 border-b border-border px-5 py-3">
        <h2 id="briefing-heading" className="text-sm font-semibold text-foreground">
          Focus this week
        </h2>
        <span className="text-xs text-muted-foreground">Ranked by deadline, fit and your progress</span>
      </div>

      {now === 0 ? (
        <p className="px-5 py-4 text-sm text-muted-foreground">Loading…</p>
      ) : top.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted-foreground">Nothing closes in the next 14 days. A good week to run a scan or polish a pitch.</p>
      ) : (
        <ol className="divide-y divide-border">
          {top.map((item, i) => (
            <li key={item.opp.id}>
              <button
                type="button"
                onClick={() => onOpen(item.opp.id)}
                className="nuri-row group flex w-full cursor-pointer items-start gap-4 px-5 py-3.5 text-left outline-none hover:bg-secondary/60 focus-visible:bg-secondary/60"
              >
                <span className="mt-0.5 w-5 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-sm font-medium text-foreground">{item.opp.title}</span>
                    <CategoryBadge category={item.opp.category} />
                  </span>
                  <span className="text-xs text-muted-foreground">{item.reason}</span>
                </span>
                <span className="hidden shrink-0 items-center gap-1 pt-0.5 text-xs font-medium text-primary sm:inline-flex">
                  {item.action}
                  <ArrowRight className="size-3" aria-hidden="true" />
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
