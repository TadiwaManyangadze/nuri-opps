'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

type Preview = { groups: number; removed: number; details: { keep: string; removed: string[] }[] }

export function CleanupDialog({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: (removed: number) => void
}) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setPreview(null)
    setError(null)
    let cancelled = false
    fetch('/api/opportunities/dedupe')
      .then(async (r) => (r.ok ? ((await r.json()) as Preview) : Promise.reject(new Error('Could not check for duplicates'))))
      .then((p) => !cancelled && setPreview(p))
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : 'Could not check for duplicates'))
    return () => {
      cancelled = true
    }
  }, [open])

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/opportunities/dedupe', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not remove duplicates')
      onDone(data.removed as number)
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove duplicates')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Remove duplicates</DialogTitle>
          <DialogDescription>
            The same opportunity is often published at several addresses. This keeps one copy of each, the one you have worked on most, and removes the rest. Demo items are never touched.
          </DialogDescription>
        </DialogHeader>

        {!preview && !error && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Checking your list…
          </p>
        )}

        {preview && preview.removed === 0 && <p className="text-sm text-foreground">No duplicates found. Your list is clean.</p>}

        {preview && preview.removed > 0 && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-foreground">
              Found <strong className="font-semibold">{preview.removed}</strong> extra {preview.removed === 1 ? 'copy' : 'copies'} across {preview.groups} {preview.groups === 1 ? 'opportunity' : 'opportunities'}.
            </p>
            <ul className="flex max-h-56 flex-col gap-2 overflow-y-auto rounded-lg border border-border p-3 text-sm">
              {preview.details.map((d) => (
                <li key={d.keep} className="flex flex-col gap-0.5">
                  <span className="font-medium text-foreground">Keeping: {d.keep}</span>
                  <span className="text-xs text-muted-foreground">Removing {d.removed.length}: {d.removed.join(' · ')}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {preview && preview.removed > 0 ? 'Cancel' : 'Close'}
          </Button>
          {preview && preview.removed > 0 && (
            <Button onClick={confirm} disabled={busy}>
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Remove {preview.removed} {preview.removed === 1 ? 'copy' : 'copies'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
