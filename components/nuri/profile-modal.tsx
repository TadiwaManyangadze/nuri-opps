'use client'

import { useState } from 'react'
import { Check, Copy, ExternalLink, Loader2, Send } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import type { Profile } from '@/lib/types'

export type ProfileWithMeta = Profile & { telegram_bot_configured?: boolean }

const toList = (v: string) =>
  v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

export function ProfileModal({
  open,
  onOpenChange,
  profile,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  profile: ProfileWithMeta
  onSaved: (p: ProfileWithMeta) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto border-border bg-card sm:max-w-2xl">
        {open && <ProfileForm profile={profile} onSaved={onSaved} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function ProfileForm({
  profile,
  onSaved,
  onDone,
}: {
  profile: ProfileWithMeta
  onSaved: (p: ProfileWithMeta) => void
  onDone: () => void
}) {
  const [form, setForm] = useState({
    full_name: profile.full_name ?? '',
    headline: profile.headline ?? '',
    location: profile.location ?? '',
    skills: profile.skills.join(', '),
    tech_stack: profile.tech_stack.join(', '),
    interests: profile.interests.join(', '),
    past_projects: profile.past_projects ?? '',
    telegram_enabled: profile.telegram_enabled,
    telegram_chat_id: profile.telegram_chat_id ?? '',
    email_digest_enabled: profile.email_digest_enabled,
    digest_email: profile.digest_email ?? '',
    card_enabled: profile.card_enabled,
    card_looking_for: profile.card_looking_for ?? '',
    linkedin_url: profile.linkedin_url ?? '',
  })
  const [copied, setCopied] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setMessage(null)
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          skills: toList(form.skills),
          tech_stack: toList(form.tech_stack),
          interests: toList(form.interests),
        }),
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error ?? 'Could not save')
      onSaved(body)
      setMessage({ tone: 'ok', text: 'Profile saved. The next scan will score against it.' })
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not save' })
    } finally {
      setSaving(false)
    }
  }

  const cardUrl = profile.card_slug && typeof window !== 'undefined' ? `${window.location.origin}/u/${profile.card_slug}` : null

  async function copyCard() {
    if (!cardUrl) return
    await navigator.clipboard.writeText(cardUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const [busy, setBusy] = useState<'connect' | 'digest' | null>(null)

  /** Runs one of the Telegram helper actions and shows its result in the same place as other messages. */
  async function telegramAction(kind: 'connect' | 'digest') {
    setBusy(kind)
    setMessage(null)
    try {
      const res = await fetch(kind === 'connect' ? '/api/telegram/connect' : '/api/telegram/prep-digest', { method: 'POST' })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error ?? 'That did not work')
      setMessage({
        tone: 'ok',
        text:
          kind === 'connect'
            ? 'Action buttons are on. Prep messages in Telegram now have Done and +1 day buttons.'
            : body.sent === 0
              ? 'Sent. You have no prep steps yet, so there was nothing to list.'
              : `Sent your prep digest with ${body.sent} step${body.sent === 1 ? '' : 's'}${body.buttons ? ' and action buttons' : '. Turn on action buttons to tick steps off from Telegram'}.`,
      })
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'That did not work' })
    } finally {
      setBusy(null)
    }
  }

  async function sendTest() {
    setTesting(true)
    setMessage(null)
    try {
      const res = await fetch('/api/telegram/test', { method: 'POST' })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error ?? 'Test failed')
      setMessage({ tone: 'ok', text: 'Test alert sent to Telegram.' })
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Test failed' })
    } finally {
      setTesting(false)
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle className="text-lg font-semibold text-foreground">My builder profile</DialogTitle>
        <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
          This context feeds the AI fit scorer and pitch generator. Separate list items with commas.
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="full_name" label="Full name">
          <Input id="full_name" value={form.full_name} onChange={(e) => set('full_name', e.target.value)} maxLength={100} />
        </Field>
        <Field id="location" label="Location">
          <Input id="location" value={form.location} onChange={(e) => set('location', e.target.value)} maxLength={100} />
        </Field>
        <Field id="headline" label="Headline" className="sm:col-span-2">
          <Input
            id="headline"
            value={form.headline}
            onChange={(e) => set('headline', e.target.value)}
            placeholder="CS graduate building AI tools for African agriculture"
            maxLength={160}
          />
        </Field>
        <Field id="skills" label="Skills">
          <Input id="skills" value={form.skills} onChange={(e) => set('skills', e.target.value)} placeholder="Machine learning, UX research" />
        </Field>
        <Field id="tech_stack" label="Tech stack">
          <Input id="tech_stack" value={form.tech_stack} onChange={(e) => set('tech_stack', e.target.value)} placeholder="TypeScript, Python, Next.js" />
        </Field>
        <Field id="interests" label="Interests" className="sm:col-span-2">
          <Input id="interests" value={form.interests} onChange={(e) => set('interests', e.target.value)} placeholder="Fintech, climate, health" />
        </Field>
        <Field id="past_projects" label="Past projects" className="sm:col-span-2">
          <Textarea
            id="past_projects"
            value={form.past_projects}
            onChange={(e) => set('past_projects', e.target.value)}
            rows={4}
            maxLength={3000}
            placeholder="EcoCash spending tracker with 2k users; crop disease classifier trained on Zindi data..."
          />
        </Field>
      </div>

      <fieldset className="flex flex-col gap-4 rounded-lg border border-border p-4">
        <legend className="px-1 text-sm font-semibold text-foreground">Shareable builder card</legend>
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="card_enabled">Publish a public card</Label>
            <span className="text-xs text-muted-foreground">
              Anyone with the link sees your name, headline, location, skills, stack, interests and the note below. Nothing else. Turn off to hide it instantly.
            </span>
          </div>
          <Switch id="card_enabled" checked={form.card_enabled} onCheckedChange={(v) => set('card_enabled', v)} />
        </div>
        {form.card_enabled && (
          <>
            <Field id="card_looking_for" label="Looking for (shown on the card)">
              <Textarea
                id="card_looking_for"
                value={form.card_looking_for}
                onChange={(e) => set('card_looking_for', e.target.value)}
                rows={2}
                maxLength={240}
                placeholder="A designer and a backend dev for hackathons in Harare"
              />
            </Field>
            <Field id="linkedin_url" label="LinkedIn profile URL (optional)">
              <Input
                id="linkedin_url"
                type="url"
                value={form.linkedin_url}
                onChange={(e) => set('linkedin_url', e.target.value)}
                placeholder="https://www.linkedin.com/in/your-name"
              />
            </Field>
            {cardUrl ? (
              <div className="flex flex-wrap items-center gap-2 rounded-md bg-secondary px-3 py-2">
                <code className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">{cardUrl}</code>
                <Button type="button" variant="outline" size="sm" onClick={copyCard}>
                  {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copied ? 'Copied' : 'Copy link'}
                </Button>
                {profile.card_enabled && (
                  <a
                    href={cardUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-2.5 text-xs text-foreground hover:bg-card"
                  >
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                    Preview
                    <span className="sr-only"> (opens in new tab)</span>
                  </a>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Press Save to generate your link.</p>
            )}
          </>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-4 rounded-lg border border-border p-4">
        <legend className="px-1 text-sm font-semibold text-foreground">Notifications</legend>
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="telegram_enabled">Telegram digest, reminders and weekly briefing</Label>
            <span className="text-xs text-muted-foreground">
              {profile.telegram_bot_configured
                ? 'Bot token detected on the server.'
                : 'Set TELEGRAM_BOT_TOKEN on the server to enable delivery.'}
            </span>
          </div>
          <Switch
            id="telegram_enabled"
            checked={form.telegram_enabled}
            onCheckedChange={(v) => set('telegram_enabled', v)}
          />
        </div>
        {form.telegram_enabled && (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <Field id="telegram_chat_id" label="Telegram chat ID" className="flex-1">
              <Input
                id="telegram_chat_id"
                value={form.telegram_chat_id}
                onChange={(e) => set('telegram_chat_id', e.target.value)}
                placeholder="123456789"
                className="font-mono"
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={sendTest} disabled={testing}>
                {testing ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                Send test alert
              </Button>
              <Button type="button" variant="outline" onClick={() => telegramAction('digest')} disabled={busy !== null}>
                {busy === 'digest' && <Loader2 className="size-4 animate-spin" />}
                Send today&rsquo;s prep digest
              </Button>
              <Button type="button" variant="outline" onClick={() => telegramAction('connect')} disabled={busy !== null}>
                {busy === 'connect' && <Loader2 className="size-4 animate-spin" />}
                Turn on action buttons
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Every morning, steps due today or overdue arrive in Telegram. Action buttons let you tick a step off or move it a day from the chat. Turn them on once, from your live address (not localhost). Save your chat ID first.
            </p>
          </div>
        )}
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="email_digest_enabled">Email digest</Label>
            <span className="text-xs text-muted-foreground">Saved preference; connect an email provider to deliver.</span>
          </div>
          <Switch
            id="email_digest_enabled"
            checked={form.email_digest_enabled}
            onCheckedChange={(v) => set('email_digest_enabled', v)}
          />
        </div>
        {form.email_digest_enabled && (
          <Field id="digest_email" label="Digest email">
            <Input
              id="digest_email"
              type="email"
              value={form.digest_email}
              onChange={(e) => set('digest_email', e.target.value)}
              placeholder="you@example.com"
            />
          </Field>
        )}
      </fieldset>

      {message && (
        <p role="status" className={message.tone === 'ok' ? 'text-sm text-primary' : 'text-sm text-destructive'}>
          {message.text}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          Close
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Loader2 className="size-4 animate-spin" />}
          Save profile
        </Button>
      </div>
    </form>
  )
}

function Field({
  id,
  label,
  className,
  children,
}: {
  id: string
  label: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={`flex flex-col gap-1.5 ${className ?? ''}`}>
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  )
}
