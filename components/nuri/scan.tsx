'use client'

import { useState } from 'react'
import { Loader2, RefreshCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { scanHint, zeroHint } from '@/lib/scan-hints'
import type { ScanProgressEvent } from '@/lib/types'

const CAT = 'Africa/Harare'

export function formatScanTime(iso: string | null) {
  if (!iso) return 'No scans yet'
  const d = new Date(iso)
  const today = new Date().toLocaleDateString('en-GB', { timeZone: CAT })
  const day = d.toLocaleDateString('en-GB', { timeZone: CAT })
  const time = d.toLocaleTimeString('en-GB', { timeZone: CAT, hour: '2-digit', minute: '2-digit' })
  return `${day === today ? 'Today' : day}, ${time}`
}

export type ScanState = { progress: number; stage: string; error?: string } | null

/** Runs a scan and streams its progress. Keeps a zero-result summary on screen so you can see why. */
export function useScan(onComplete: () => void) {
  const [scan, setScan] = useState<ScanState>(null)
  const scanning = Boolean(scan && !scan.error && scan.progress < 100)

  async function run() {
    setScan({ progress: 2, stage: 'Starting scan' })
    try {
      let added = 0
      const res = await fetch('/api/scan', { method: 'POST' })
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error ?? 'Scan failed to start')
      }
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.trim()) continue
          const event = JSON.parse(line) as ScanProgressEvent
          if (event.type === 'stage') setScan({ progress: event.progress, stage: event.detail ?? event.stage })
          if (event.type === 'done') {
            added = event.added
            setScan({ progress: 100, stage: `Done: ${event.summary ?? `${event.added} new from ${event.found} results`}` })
          }
          if (event.type === 'error') throw new Error(event.message)
        }
      }
      onComplete()
      if (added > 0) setTimeout(() => setScan(null), 6000)
    } catch (e) {
      setScan({ progress: 100, stage: '', error: e instanceof Error ? e.message : 'Scan failed' })
      onComplete()
    }
  }

  return { scan, scanning, run, dismiss: () => setScan(null) }
}

export function ScanButton({ scanning, onClick, className }: { scanning: boolean; onClick: () => void; className?: string }) {
  return (
    <Button onClick={onClick} disabled={scanning} className={className} aria-live="polite">
      {scanning ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-4" aria-hidden="true" />}
      {scanning ? 'Scanning…' : 'Scan now'}
    </Button>
  )
}

export function ScanPanel({ scan, onDismiss }: { scan: NonNullable<ScanState>; onDismiss: () => void }) {
  const failed = Boolean(scan.error)
  const finished = scan.progress === 100
  const hint = failed ? scanHint(scan.error!) : finished && scan.stage.startsWith('Done: 0 new') ? zeroHint(scan.stage) : null

  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4 text-sm">
      <div className="flex items-start justify-between gap-4">
        <p className={failed ? 'font-medium text-destructive' : 'text-foreground'}>
          {failed ? `Scan failed: ${scan.error}` : scan.stage}
        </p>
        <div className="flex shrink-0 items-center gap-3">
          {!failed && !finished && <span className="font-mono text-xs text-muted-foreground tabular-nums">{Math.round(scan.progress)}%</span>}
          {(failed || finished) && (
            <button
              type="button"
              onClick={onDismiss}
              className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
              aria-label="Dismiss"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>
      {hint && <p className="text-sm leading-relaxed text-muted-foreground">{hint}</p>}
      {!failed && !finished && (
        <div className="h-1 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(scan.progress)}>
          <div className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out motion-reduce:transition-none" style={{ width: `${scan.progress}%` }} />
        </div>
      )}
    </div>
  )
}
