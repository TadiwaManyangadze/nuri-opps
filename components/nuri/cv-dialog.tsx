'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, FileText, Loader2, Trash2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { mergeCv, type CvSuggestion } from '@/lib/cv-merge'
import { cn } from '@/lib/utils'
import type { ProfileWithMeta } from './profile-modal'

type Stage = 'idle' | 'reading' | 'review' | 'saving'
const MAX_BYTES = 5 * 1024 * 1024

function Chips({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((t) => (
          <li key={t} className="rounded-md border border-border bg-secondary px-2 py-0.5 text-xs text-foreground">
            {t}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function CvDialog({
  open,
  onOpenChange,
  profile,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  profile: ProfileWithMeta
  onSaved: (p: ProfileWithMeta, message: string) => void
}) {
  const [stage, setStage] = useState<Stage>('idle')
  const [error, setError] = useState<string | null>(null)
  const [suggestion, setSuggestion] = useState<CvSuggestion | null>(null)
  const [summary, setSummary] = useState('')
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) {
      setStage('idle')
      setError(null)
      setSuggestion(null)
      setDragging(false)
    }
  }, [open])

  const merged = useMemo(() => (suggestion ? mergeCv(profile, { ...suggestion, cv_summary: summary }) : null), [profile, suggestion, summary])
  const added = merged && {
    skills: merged.patch.skills.slice(profile.skills.length),
    tech_stack: merged.patch.tech_stack.slice(profile.tech_stack.length),
    interests: merged.patch.interests.slice(profile.interests.length),
  }

  async function read(file: File) {
    setError(null)
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return setError('Please choose a PDF file.')
    if (file.size > MAX_BYTES) return setError('That PDF is over 5 MB. Try a smaller export.')
    setStage('reading')
    try {
      const body = new FormData()
      body.append('cv', file)
      const res = await fetch('/api/profile/cv', { method: 'POST', body })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not read that CV')
      setSuggestion(data as CvSuggestion)
      setSummary((data as CvSuggestion).cv_summary)
      setStage('review')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that CV')
      setStage('idle')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function patch(payload: Record<string, unknown>, message: string) {
    setStage('saving')
    setError(null)
    try {
      const res = await fetch('/api/profile', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not save')
      onSaved(data as ProfileWithMeta, message)
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
      setStage(suggestion ? 'review' : 'idle')
    }
  }

  const busy = stage === 'reading' || stage === 'saving'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>CV assistant</DialogTitle>
          <DialogDescription>
            Upload your CV and NuriOpps fills in your profile and lets the Apply Copilot draft with your real experience. Only a short text summary is kept, never the PDF, and you can edit or delete it any time.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={fileRef}
          id="cv-file"
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          onChange={(e) => e.target.files?.[0] && read(e.target.files[0])}
        />

        {(stage === 'idle' || stage === 'reading') && (
          <div className="flex flex-col gap-4">
            {profile.cv_summary && (
              <div className="flex items-start gap-3 rounded-lg border border-border bg-secondary/50 p-3">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="text-sm font-medium text-foreground">
                    CV on file
                    {profile.cv_updated_at && <span className="font-normal text-muted-foreground"> · updated {new Date(profile.cv_updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
                  </p>
                  <p className="line-clamp-3 text-xs text-muted-foreground">{profile.cv_summary}</p>
                </div>
                <Button variant="ghost" size="icon" className="size-8" disabled={busy} onClick={() => patch({ cv_summary: '' }, 'CV summary removed.')} aria-label="Remove CV summary">
                  <Trash2 className="size-4" />
                </Button>
              </div>
            )}

            <div
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                const f = e.dataTransfer.files?.[0]
                if (f) read(f)
              }}
              className={cn(
                'flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center',
                dragging ? 'border-primary bg-primary/5' : 'border-input',
              )}
            >
              {stage === 'reading' ? <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden="true" /> : <FileText className="size-6 text-muted-foreground" aria-hidden="true" />}
              <div className="flex flex-col gap-1">
                <p className="text-sm font-medium text-foreground">{stage === 'reading' ? 'Reading your CV…' : profile.cv_summary ? 'Replace your CV' : 'Drop your CV here'}</p>
                <p className="text-xs text-muted-foreground">PDF, up to 5 MB. This takes about 10 seconds.</p>
              </div>
              <Button variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}>
                <Upload className="size-4" aria-hidden="true" />
                Choose PDF
              </Button>
            </div>
          </div>
        )}

        {(stage === 'review' || stage === 'saving') && suggestion && merged && added && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-3 rounded-lg border border-border p-4">
              <p className="text-sm font-medium text-foreground">Added to your profile</p>
              {added.skills.length + added.tech_stack.length + added.interests.length === 0 && merged.filled.length === 0 ? (
                <p className="text-sm text-muted-foreground">Your profile already covers everything in this CV. Only the summary will be saved.</p>
              ) : (
                <>
                  <Chips label="Skills" items={added.skills} />
                  <Chips label="Tech stack" items={added.tech_stack} />
                  <Chips label="Interests" items={added.interests} />
                  {merged.filled.length > 0 && (
                    <p className="text-xs text-muted-foreground">
                      Also filling empty fields: {merged.filled.map((f) => f.replace('_', ' ')).join(', ')}. Anything you already wrote is kept.
                    </p>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="cv-summary">CV summary (used by the Apply Copilot)</Label>
              <Textarea id="cv-summary" rows={9} maxLength={6000} value={summary} onChange={(e) => setSummary(e.target.value)} />
              <p className="text-xs text-muted-foreground">Check it for mistakes. The Copilot will only use facts written here and in your profile.</p>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {(stage === 'review' || stage === 'saving') && (
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={() => merged && patch({ ...merged.patch, cv_summary: summary.trim() }, 'CV added to your profile.')}>
              {stage === 'saving' && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Save to my profile
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
