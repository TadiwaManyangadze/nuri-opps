'use client'

import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Category, Opportunity } from '@/lib/types'
import { cn } from '@/lib/utils'
import { CategoryBadge, Countdown, useNow } from './primitives'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const DOT: Record<Category, string> = {
  Hackathon: 'bg-hackathon',
  Certification: 'bg-certification',
  Research: 'bg-research',
}

// Local-date key (YYYY-MM-DD) so a 23:00 deadline lands on the day the user sees.
const keyOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function CalendarView({
  opportunities,
  onOpen,
}: {
  opportunities: Opportunity[]
  onOpen: (id: string) => void
}) {
  const now = useNow()
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)

  const byDay = useMemo(() => {
    const map = new Map<string, Opportunity[]>()
    for (const o of opportunities) {
      if (!o.deadline) continue
      const k = keyOf(new Date(o.deadline))
      map.set(k, [...(map.get(k) ?? []), o])
    }
    return map
  }, [opportunities])

  if (now === 0) return <div className="h-96 rounded-xl border border-border bg-card" aria-busy="true" />

  const today = new Date(now)
  const todayKey = keyOf(today)
  const first = new Date(today.getFullYear(), today.getMonth() + offset, 1)
  const monthLabel = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
  const leading = (first.getDay() + 6) % 7 // Monday-first grid
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const cells: (Date | null)[] = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i + 1)),
  ]
  while (cells.length % 7 !== 0) cells.push(null)

  const monthPrefix = keyOf(first).slice(0, 7)
  const monthItems = [...byDay.entries()]
    .filter(([k]) => k.startsWith(monthPrefix))
    .sort(([a], [b]) => a.localeCompare(b))
  const listed = selected ? monthItems.filter(([k]) => k === selected) : monthItems
  const rolling = opportunities.filter((o) => !o.deadline).length

  return (
    <section aria-label="Deadline calendar" className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-foreground" aria-live="polite">
          {monthLabel}
        </h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => { setOffset(0); setSelected(null) }}
            className="h-8 rounded-md border border-border px-3 text-xs text-foreground hover:bg-secondary"
          >
            Today
          </button>
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => { setOffset((o) => o - 1); setSelected(null) }}
            className="flex size-8 items-center justify-center rounded-md border border-border text-foreground hover:bg-secondary"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => { setOffset((o) => o + 1); setSelected(null) }}
            className="flex size-8 items-center justify-center rounded-md border border-border text-foreground hover:bg-secondary"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-border">
        <div className="grid grid-cols-7 gap-px">
          {WEEKDAYS.map((d) => (
            <div key={d} className="bg-card px-1 py-2 text-center text-[11px] font-medium text-muted-foreground">
              {d}
            </div>
          ))}
          {cells.map((date, i) => {
            if (!date) return <div key={`e${i}`} className="min-h-14 bg-background/60 md:min-h-24" />
            const k = keyOf(date)
            const items = byDay.get(k) ?? []
            const isToday = k === todayKey
            const past = k < todayKey
            const isSelected = selected === k
            return (
              <button
                key={k}
                type="button"
                disabled={items.length === 0}
                onClick={() => setSelected(isSelected ? null : k)}
                aria-pressed={items.length ? isSelected : undefined}
                aria-label={`${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}${items.length ? `, ${items.length} deadline${items.length === 1 ? '' : 's'}` : ''}`}
                className={cn(
                  'flex min-h-14 flex-col items-start gap-1 bg-card p-1.5 text-left md:min-h-24 md:p-2',
                  items.length > 0 && 'hover:bg-secondary',
                  isSelected && 'bg-secondary ring-1 ring-primary ring-inset',
                  past && 'opacity-50',
                )}
              >
                <span
                  className={cn(
                    'flex size-6 items-center justify-center rounded-full font-mono text-xs',
                    isToday ? 'bg-primary font-semibold text-primary-foreground' : 'text-foreground',
                  )}
                >
                  {date.getDate()}
                </span>
                {/* mobile: dots */}
                <span className="flex flex-wrap gap-1 md:hidden">
                  {items.slice(0, 4).map((o) => (
                    <span key={o.id} className={cn('size-1.5 rounded-full', DOT[o.category])} />
                  ))}
                </span>
                {/* desktop: titles */}
                <span className="hidden w-full flex-col gap-0.5 md:flex">
                  {items.slice(0, 2).map((o) => (
                    <span key={o.id} className="flex items-center gap-1 text-[11px] leading-tight text-foreground">
                      <span className={cn('size-1.5 shrink-0 rounded-full', DOT[o.category])} />
                      <span className="truncate">{o.title}</span>
                    </span>
                  ))}
                  {items.length > 2 && <span className="text-[11px] text-muted-foreground">+{items.length - 2} more</span>}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">
            {selected ? `Deadlines on ${new Date(`${selected}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}` : `All deadlines in ${first.toLocaleDateString('en-GB', { month: 'long' })}`}
          </h3>
          {selected && (
            <button type="button" onClick={() => setSelected(null)} className="text-xs text-primary hover:underline">
              Show whole month
            </button>
          )}
        </div>
        {listed.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            No deadlines {selected ? 'on this day' : 'this month'}.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {listed.flatMap(([k, items]) =>
              items.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(o.id)}
                    className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-card px-3 py-2 text-left hover:bg-secondary"
                  >
                    <span className="w-14 shrink-0 font-mono text-xs text-muted-foreground">
                      {new Date(`${k}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-foreground">{o.title}</span>
                    <CategoryBadge category={o.category} />
                    <Countdown deadline={o.deadline} />
                  </button>
                </li>
              )),
            )}
          </ul>
        )}
        {rolling > 0 && (
          <p className="text-xs text-muted-foreground">{rolling} rolling opportunit{rolling === 1 ? 'y has' : 'ies have'} no deadline and are not shown here.</p>
        )}
      </div>
    </section>
  )
}
