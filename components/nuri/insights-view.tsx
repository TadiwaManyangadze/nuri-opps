'use client'

import { useMemo } from 'react'
import useSWR from 'swr'
import { computeAnalytics } from '@/lib/analytics'
import { STATUS_LABELS, type Opportunity, type QueryStat, type ScanLog } from '@/lib/types'
import { cn } from '@/lib/utils'

const fetcher = async (url: string) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error('Failed to load')
  return res.json()
}

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0)

function Panel({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

function Row({ label, value, of, tone = 'bg-primary' }: { label: string; value: number; of: number; tone?: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-32 shrink-0 text-xs text-foreground">{label}</span>
      <div className="h-5 flex-1 overflow-hidden rounded bg-secondary">
        <div className={cn('h-full rounded', tone)} style={{ width: `${pct(value, of)}%` }} />
      </div>
      <span className="w-16 shrink-0 text-right font-mono text-xs text-muted-foreground">
        {value} · {pct(value, of)}%
      </span>
    </div>
  )
}

function SourceHealth() {
  const { data: logs, error, isLoading } = useSWR<ScanLog[]>('/api/scan-logs', fetcher, { revalidateOnFocus: false })

  const queries = useMemo(() => {
    const agg = new Map<string, QueryStat & { runs: number; failures: number }>()
    for (const log of (logs ?? []).filter((l) => l.status === 'success')) {
      for (const q of log.query_stats ?? []) {
        const cur = agg.get(q.query) ?? { query: q.query, returned: 0, new: 0, read: 0, relevant: 0, error: null, runs: 0, failures: 0 }
        cur.returned += q.returned
        cur.new += q.new
        cur.read += q.read
        cur.relevant += q.relevant
        cur.runs += 1
        if (q.error) cur.failures += 1
        agg.set(q.query, cur)
      }
    }
    return [...agg.values()].sort((a, b) => b.relevant - a.relevant)
  }, [logs])

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading scan history…</p>
  if (error) return <p className="text-sm text-destructive">Could not load scan history.</p>
  if (!logs || logs.length === 0) return <p className="text-sm text-muted-foreground">No scans yet. Press “Trigger live scan” to start collecting data.</p>

  const hasQueryData = queries.length > 0
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h3 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Recent scans</h3>
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {logs.slice(0, 8).map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-xs">
              <span
                className={cn('size-2 rounded-full', l.status === 'success' ? 'bg-primary' : l.status === 'error' ? 'bg-destructive' : 'bg-muted-foreground')}
                aria-hidden="true"
              />
              <span className="sr-only">{l.status}</span>
              <span className="font-mono text-foreground">
                {new Date(l.started_at).toLocaleString('en-GB', { timeZone: 'Africa/Harare', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </span>
              <span className="rounded border border-border px-1.5 py-0.5 text-muted-foreground">{l.trigger}</span>
              <span className={cn('min-w-0 flex-1 truncate', l.status === 'error' ? 'text-destructive' : 'text-muted-foreground')}>
                {l.message ?? (l.status === 'running' ? 'Running…' : '')}
              </span>
              <span className="font-mono text-foreground">+{l.opportunities_added}</span>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Which searches find real opportunities</h3>
        {!hasQueryData ? (
          <p className="text-sm text-muted-foreground">Per-query data is recorded from your next scan onwards.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[34rem] text-left text-xs">
              <caption className="sr-only">Search query yield across recent successful scans</caption>
              <thead className="bg-secondary text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">Query</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Returned</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Read</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Kept</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Yield</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {queries.map((q) => {
                  const y = pct(q.relevant, q.read)
                  const weak = q.read >= 5 && q.relevant === 0
                  return (
                    <tr key={q.query}>
                      <td className="max-w-[18rem] px-3 py-2 text-foreground">
                        <span className="line-clamp-2 break-words">{q.query}</span>
                        {q.failures > 0 && <span className="ml-1 text-destructive">failed {q.failures}×</span>}
                        {weak && <span className="ml-1 text-urgent">no keepers, consider replacing</span>}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-muted-foreground">{q.returned}</td>
                      <td className="px-3 py-2 text-right font-mono text-muted-foreground">{q.read}</td>
                      <td className="px-3 py-2 text-right font-mono text-foreground">{q.relevant}</td>
                      <td className="px-3 py-2 text-right font-mono text-primary">{q.read ? `${y}%` : '-'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          Returned = results from search. Read = new pages the AI opened. Kept = judged relevant, open and not duplicate. Queries live in <code className="font-mono">lib/scraper.ts</code>.
        </p>
      </div>
    </div>
  )
}

export function InsightsView({ opportunities }: { opportunities: Opportunity[] }) {
  const a = useMemo(() => computeAnalytics(opportunities), [opportunities])

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel
        title="Pipeline funnel"
        hint={`Reached at least each stage, from current status. ${a.total} real opportunit${a.total === 1 ? 'y' : 'ies'}${a.excludedSamples ? ` (${a.excludedSamples} sample excluded)` : ''}.`}
      >
        {a.total === 0 ? (
          <p className="text-sm text-muted-foreground">Run a live scan to start tracking your funnel.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {a.funnel.map((f) => (
              <Row key={f.status} label={STATUS_LABELS[f.status]} value={f.reached} of={a.total} />
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Does a higher fit score lead to action?" hint="Share of opportunities in each fit band that you shortlisted or submitted.">
        {a.total === 0 ? (
          <p className="text-sm text-muted-foreground">No data yet.</p>
        ) : (
          <div className="flex flex-col gap-4">
            {a.fitBuckets.map((b) => (
              <div key={b.label} className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-foreground">Fit {b.label}</span>
                  <span className="font-mono text-muted-foreground">{b.total} total</span>
                </div>
                <Row label="Shortlisted+" value={b.shortlistedPlus} of={b.total} tone="bg-foreground/70" />
                <Row label="Submitted+" value={b.submittedPlus} of={b.total} />
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              Avg fit of things you submitted: <span className="font-mono text-foreground">{a.avgFit.submittedPlus ?? 'n/a'}</span> · of things you did not:{' '}
              <span className="font-mono text-foreground">{a.avgFit.notSubmitted ?? 'n/a'}</span>
            </p>
            {a.lowSample && (
              <p className="text-xs text-urgent">
                Fewer than 5 submitted so far, so treat these percentages as anecdotes, not trends.
              </p>
            )}
          </div>
        )}
      </Panel>

      <Panel title="By category" hint="Where your applications actually go.">
        <div className="flex flex-col gap-3">
          {a.categories.map((c) => (
            <div key={c.category} className="flex flex-col gap-1">
              <div className="flex justify-between text-xs">
                <span className="text-foreground">{c.category}</span>
                <span className="font-mono text-muted-foreground">
                  {c.total} found · {c.submittedPlus} submitted · {c.won} won
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                <div className="h-full bg-primary" style={{ width: `${pct(c.submittedPlus, c.total)}%` }} />
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <div className="lg:col-span-2">
        <Panel title="Source health" hint="Is the scanner working, and which searches are worth keeping?">
          <SourceHealth />
        </Panel>
      </div>
    </div>
  )
}
