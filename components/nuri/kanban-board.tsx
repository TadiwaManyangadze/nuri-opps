'use client'

import { useState } from 'react'
import { STATUSES, STATUS_LABELS, type Opportunity, type Status } from '@/lib/types'
import { cn } from '@/lib/utils'
import { CategoryBadge, Countdown } from './primitives'

export function KanbanBoard({
  opportunities,
  onMove,
  onOpen,
}: {
  opportunities: Opportunity[]
  onMove: (id: string, status: Status) => void
  onOpen: (id: string) => void
}) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [overColumn, setOverColumn] = useState<Status | null>(null)

  return (
    <div className="flex gap-4 overflow-x-auto pb-4">
      {STATUSES.map((status) => {
        const items = opportunities.filter((o) => o.status === status)
        return (
          <section
            key={status}
            aria-label={STATUS_LABELS[status]}
            onDragOver={(e) => {
              e.preventDefault()
              setOverColumn(status)
            }}
            onDragLeave={() => setOverColumn((c) => (c === status ? null : c))}
            onDrop={(e) => {
              e.preventDefault()
              const id = e.dataTransfer.getData('text/plain')
              if (id) onMove(id, status)
              setDragId(null)
              setOverColumn(null)
            }}
            className={cn(
              'flex w-72 shrink-0 flex-col gap-3 rounded-xl border border-border bg-card/50 p-3 transition-colors',
              overColumn === status && 'border-primary/60 bg-primary/5',
            )}
          >
            <header className="flex items-center justify-between px-1">
              <h3 className="text-sm font-medium text-foreground">{STATUS_LABELS[status]}</h3>
              <span className="font-mono text-xs text-muted-foreground">{items.length}</span>
            </header>
            <ul className="flex min-h-24 flex-col gap-2">
              {items.map((opp) => (
                <li
                  key={opp.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', opp.id)
                    e.dataTransfer.effectAllowed = 'move'
                    setDragId(opp.id)
                  }}
                  onDragEnd={() => setDragId(null)}
                  className={cn(
                    'flex cursor-grab flex-col gap-2 rounded-lg border border-border bg-card p-3 active:cursor-grabbing',
                    dragId === opp.id && 'opacity-50',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <CategoryBadge category={opp.category} />
                    <span className="font-mono text-xs text-primary">{opp.fit_score}%</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpen(opp.id)}
                    className="text-left text-sm font-medium leading-snug text-foreground hover:underline"
                  >
                    {opp.title}
                  </button>
                  <div className="flex items-center justify-between gap-2">
                    <Countdown deadline={opp.deadline} />
                    <label className="sr-only" htmlFor={`move-${opp.id}`}>
                      Move {opp.title}
                    </label>
                    <select
                      id={`move-${opp.id}`}
                      value={opp.status}
                      onChange={(e) => onMove(opp.id, e.target.value as Status)}
                      className="rounded border border-border bg-secondary px-1 py-0.5 text-xs text-muted-foreground"
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABELS[s]}
                        </option>
                      ))}
                    </select>
                  </div>
                </li>
              ))}
              {items.length === 0 && (
                <li className="flex h-24 items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">
                  Drop here
                </li>
              )}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
