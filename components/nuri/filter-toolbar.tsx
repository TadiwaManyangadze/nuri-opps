'use client'

import { Slider } from '@/components/ui/slider'
import type { Category, LocationMode } from '@/lib/types'
import { cn } from '@/lib/utils'

export type SortKey = 'urgent' | 'fit' | 'newest'
export type Filters = {
  query: string
  category: Category | 'All'
  scope: LocationMode | 'All'
  minFit: number
  sort: SortKey
  savedOnly: boolean
}

export const DEFAULT_FILTERS: Filters = { query: '', category: 'All', scope: 'All', minFit: 0, sort: 'urgent', savedOnly: false }

const selectClass =
  'h-9 cursor-pointer rounded-md border border-input bg-card px-2.5 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring'

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-9 items-center rounded-md bg-secondary p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'nuri-row h-8 cursor-pointer rounded-[6px] px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring',
            value === o.value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function FilterToolbar({
  filters,
  onChange,
  onReset,
  resultCount,
}: {
  filters: Filters
  onChange: (f: Partial<Filters>) => void
  onReset: () => void
  resultCount: number
}) {
  const dirty = JSON.stringify({ ...filters, query: '' }) !== JSON.stringify({ ...DEFAULT_FILTERS, query: '' }) || filters.query !== ''
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
      <Segmented
        label="Category"
        value={filters.category}
        onChange={(category) => onChange({ category })}
        options={[
          { value: 'All', label: 'All' },
          { value: 'Hackathon', label: 'Hackathons' },
          { value: 'Certification', label: 'Certifications' },
          { value: 'Research', label: 'Research' },
        ]}
      />

      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="sr-only sm:not-sr-only">Region</span>
        <select value={filters.scope} onChange={(e) => onChange({ scope: e.target.value as Filters['scope'] })} className={selectClass}>
          <option value="All">Any region</option>
          <option value="Zimbabwe">Zimbabwe</option>
          <option value="Africa">Africa</option>
          <option value="Remote">Remote / global</option>
        </select>
      </label>

      <div className="flex h-9 items-center gap-3 rounded-md border border-input bg-card px-3">
        <span id="minfit-label" className="text-sm text-muted-foreground">
          Min. fit
        </span>
        <Slider
          aria-labelledby="minfit-label"
          className="w-24"
          min={0}
          max={100}
          step={5}
          value={[filters.minFit]}
          onValueChange={(v) => onChange({ minFit: Array.isArray(v) ? v[0] : v })}
        />
        <span className="w-9 text-right font-mono text-xs text-foreground tabular-nums">{filters.minFit}%</span>
      </div>

      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="sr-only sm:not-sr-only">Sort</span>
        <select value={filters.sort} onChange={(e) => onChange({ sort: e.target.value as SortKey })} className={selectClass}>
          <option value="urgent">Closing soonest</option>
          <option value="fit">Best fit</option>
          <option value="newest">Recently found</option>
        </select>
      </label>

      <button
        type="button"
        aria-pressed={filters.savedOnly}
        onClick={() => onChange({ savedOnly: !filters.savedOnly })}
        className={cn(
          'nuri-row h-9 cursor-pointer rounded-md border px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring',
          filters.savedOnly ? 'border-primary bg-primary/10 text-foreground' : 'border-input bg-card text-muted-foreground hover:text-foreground',
        )}
      >
        Saved
      </button>

      {dirty && (
        <button type="button" onClick={onReset} className="h-9 cursor-pointer px-1 text-sm text-primary underline-offset-4 hover:underline">
          Reset
        </button>
      )}

      <span className="ml-auto text-sm text-muted-foreground tabular-nums" aria-live="polite">
        {resultCount} {resultCount === 1 ? 'result' : 'results'}
      </span>
    </div>
  )
}
