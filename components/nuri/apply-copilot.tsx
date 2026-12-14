'use client'

import { useEffect, useRef, useState } from 'react'
import { Bot, Check, Copy, FileText, Send, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Opportunity } from '@/lib/types'

type Message = { role: 'user' | 'assistant'; content: string }

const QUICK_ACTIONS = [
  { label: 'Am I eligible?', prompt: 'Check my eligibility against each requirement using my profile. Flag anything I am missing.' },
  { label: 'Find my gaps', prompt: 'What are the 3 biggest gaps between my profile and what this opportunity wants, and how can I close them before the deadline?' },
  { label: 'Draft my answer', prompt: 'Draft a motivation statement for this application using only facts from my profile. Use [brackets] where you need more info from me.' },
  { label: 'Plan to deadline', prompt: 'Make a day-by-day plan to finish this application before the deadline. Keep it realistic.' },
  { label: 'Practice questions', prompt: 'Ask me the 3 toughest questions a reviewer or judge might ask, one at a time. Wait for my answer before the next.' },
] as const

export function ApplyCopilot({
  opp,
  onUsePitch,
}: {
  opp: Opportunity
  onUsePitch: (text: string) => Promise<void>
}) {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null)
  const [savedIdx, setSavedIdx] = useState<number | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => () => abortRef.current?.abort(), [])
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [messages])

  async function send(text: string) {
    const content = text.trim()
    if (!content || streaming) return
    const history: Message[] = [...messages, { role: 'user', content }]
    setMessages([...history, { role: 'assistant', content: '' }])
    setInput('')
    setError(null)
    setStreaming(true)

    const controller = new AbortController()
    abortRef.current = controller
    try {
      const res = await fetch(`/api/opportunities/${opp.id}/copilot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history }),
        signal: controller.signal,
      })
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error ?? 'The copilot is unavailable right now')
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
      let acc = ''
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        acc += value
        setMessages((prev) => [...prev.slice(0, -1), { role: 'assistant', content: acc }])
      }
      if (!acc.trim()) throw new Error('Empty response. Try again.')
    } catch (e) {
      if (controller.signal.aborted) return
      setError(e instanceof Error ? e.message : 'Something went wrong')
      // drop the empty assistant bubble
      setMessages((prev) => (prev.at(-1)?.content === '' ? prev.slice(0, -1) : prev))
    } finally {
      setStreaming(false)
    }
  }

  function stop() {
    abortRef.current?.abort()
    setStreaming(false)
  }

  async function copy(text: string, i: number) {
    await navigator.clipboard.writeText(text)
    setCopiedIdx(i)
    setTimeout(() => setCopiedIdx(null), 1800)
  }

  async function usePitch(text: string, i: number) {
    await onUsePitch(text.slice(0, 5000))
    setSavedIdx(i)
    setTimeout(() => setSavedIdx(null), 2200)
  }

  return (
    <section className="flex flex-col gap-3 border-t border-border p-6" aria-labelledby="copilot-heading">
      <div className="flex items-center justify-between gap-2">
        <h3 id="copilot-heading" className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Bot className="size-4 text-primary" aria-hidden="true" />
          Apply Copilot
        </h3>
        <span className="text-xs text-muted-foreground">Knows this listing + your profile</span>
      </div>

      {messages.length === 0 && (
        <div className="flex flex-wrap gap-1.5">
          {QUICK_ACTIONS.map((a) => (
            <Button key={a.label} variant="outline" size="sm" onClick={() => send(a.prompt)} disabled={streaming}>
              {a.label}
            </Button>
          ))}
        </div>
      )}

      {messages.length > 0 && (
        <div className="flex flex-col gap-3" role="log" aria-live="polite" aria-label="Copilot conversation">
          {messages.map((m, i) => (
            <div
              key={i}
              className={
                m.role === 'user'
                  ? 'ml-8 self-end rounded-lg bg-secondary px-3 py-2 text-sm text-foreground'
                  : 'mr-2 flex flex-col gap-2 rounded-lg border border-border bg-card p-3 text-sm leading-relaxed text-foreground'
              }
            >
              <div className="whitespace-pre-wrap">
                {m.content || <span className="text-muted-foreground">Thinking…</span>}
              </div>
              {m.role === 'assistant' && m.content && !(streaming && i === messages.length - 1) && (
                <div className="flex gap-1.5">
                  <Button variant="ghost" size="sm" onClick={() => copy(m.content, i)}>
                    {copiedIdx === i ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    {copiedIdx === i ? 'Copied' : 'Copy'}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => usePitch(m.content, i)}>
                    {savedIdx === i ? <Check className="size-3.5" /> : <FileText className="size-3.5" />}
                    {savedIdx === i ? 'Saved as pitch' : 'Use as my pitch'}
                  </Button>
                </div>
              )}
            </div>
          ))}
          <div ref={endRef} />
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex items-end gap-2">
        <label htmlFor="copilot-input" className="sr-only">
          Ask the Apply Copilot
        </label>
        <textarea
          id="copilot-input"
          value={input}
          rows={2}
          maxLength={2000}
          placeholder="Ask anything about this application…"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send(input)
            }
          }}
          className="min-h-10 flex-1 resize-none rounded-md border border-border bg-secondary px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        />
        {streaming ? (
          <Button variant="outline" size="icon" className="size-10" onClick={stop} aria-label="Stop generating">
            <Square className="size-4" />
          </Button>
        ) : (
          <Button size="icon" className="size-10" onClick={() => send(input)} disabled={!input.trim()} aria-label="Send message">
            <Send className="size-4" />
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        AI can be wrong. It only knows what is in your profile, so verify details on the official page before you submit.
      </p>
    </section>
  )
}
