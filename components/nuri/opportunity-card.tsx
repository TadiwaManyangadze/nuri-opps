'use client'

import { ArrowUpRight, Bookmark, BookmarkCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import type { Opportunity } from '@/lib/types'
import { cn } from '@/lib/utils'
import { CategoryBadge, Countdown, FitMeter, LocationPill } from './primitives'

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

export function OpportunityCard({
  opp,
  onOpen,
  onToggleSave,
}: {
  opp: Opportunity
  onOpen: () => void
  onToggleSave: () => void
}) {
  const host = hostOf(opp.apply_url)
  return (
    <article className="nuri-row group relative flex flex-col gap-4 rounded-xl border border-border bg-card p-5 hover:border-foreground/25">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <CategoryBadge category={opp.category} />
            <LocationPill mode={opp.location_mode} />
            {opp.source === 'sample' && <Badge>Demo</Badge>}
          </div>
          <h3 className="text-[15px] leading-snug font-semibold text-balance text-foreground">
            <button
              type="button"
              onClick={onOpen}
              className="text-left outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
            >
              {opp.title}
            </button>
          </h3>
          {opp.organizer && <p className="text-sm text-muted-foreground">{opp.organizer}</p>}
        </div>
        <FitMeter score={opp.fit_score} />
      </div>

      {opp.requirements.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
          {opp.requirements.slice(0, 2).map((req, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground/60" aria-hidden="true" />
              <span className="line-clamp-1">{req}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-auto flex items-end justify-between gap-3 border-t border-border pt-4">
        <div className="flex min-w-0 flex-col gap-1">
          <Countdown deadline={opp.deadline} />
          <span className="truncate text-xs text-muted-foreground">{opp.prize_or_value || host}</span>
        </div>
        <div className="relative z-10 flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSave}
            aria-pressed={opp.saved}
            aria-label={opp.saved ? 'Remove from saved' : 'Save opportunity'}
            className={cn(
              'nuri-row flex size-9 cursor-pointer items-center justify-center rounded-md border border-border outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring',
              opp.saved ? 'text-primary' : 'text-muted-foreground',
            )}
          >
            {opp.saved ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
          </button>
          <a
            href={opp.apply_url}
            target="_blank"
            rel="noopener noreferrer"
            className="nuri-row inline-flex h-9 items-center gap-1 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          >
            Apply
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
            <span className="sr-only"> (opens in new tab)</span>
          </a>
        </div>
      </div>
    </article>
  )
}
