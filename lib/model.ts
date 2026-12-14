import 'server-only'
import { google } from '@ai-sdk/google'

/**
 * Which AI to use, chosen from the keys you have set:
 *  - GOOGLE_GENERATIVE_AI_API_KEY  → Google Gemini directly (free key from aistudio.google.com, no card)
 *  - AI_GATEWAY_API_KEY            → Vercel AI Gateway (free credits need a payment method on file)
 * If both are set the Gateway wins, unless AI_PROVIDER=google.
 */
export type AiProvider = 'google' | 'gateway'

export function aiProvider(): AiProvider {
  const hasGoogle = Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY)
  const hasGateway = Boolean(process.env.AI_GATEWAY_API_KEY)
  if (process.env.AI_PROVIDER === 'google' && hasGoogle) return 'google'
  if (process.env.AI_PROVIDER === 'gateway' && hasGateway) return 'gateway'
  if (hasGateway) return 'gateway'
  if (hasGoogle) return 'google'
  return 'gateway' // nothing set: the Gateway returns a clear "set AI_GATEWAY_API_KEY" error
}

export function getModel() {
  if (aiProvider() === 'google') {
    // gemini-2.5-* models are closed to new keys (404). 3.5 flash-lite is the current free-tier model.
    return google(process.env.GOOGLE_MODEL ?? 'gemini-3.5-flash-lite')
  }
  return process.env.AI_MODEL ?? 'google/gemini-2.5-flash'
}

/** Free Gemini keys allow about 15 requests a minute, so scans space their AI calls ~5s apart (12/min). */
export function aiMinIntervalMs() {
  const override = process.env.AI_MIN_INTERVAL_MS
  if (override !== undefined && override !== '' && !Number.isNaN(Number(override))) return Math.max(0, Number(override))
  return aiProvider() === 'google' ? 5_000 : 0
}

/** Makes calls start at least `gapMs` apart, even when run concurrently. */
export function createPacer(gapMs: number, now: () => number = Date.now, sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))) {
  let nextSlot = 0
  return async function pace() {
    if (gapMs <= 0) return
    const t = now()
    const start = Math.max(t, nextSlot)
    nextSlot = start + gapMs
    if (start > t) await sleep(start - t)
  }
}

/** Plain-English description of which AI the running server picked, for error messages. */
export function describeAi() {
  if (aiProvider() === 'google') return `Google Gemini (${process.env.GOOGLE_MODEL ?? 'gemini-3.5-flash-lite'})`
  if (process.env.AI_GATEWAY_API_KEY) return 'Vercel AI Gateway'
  return 'NO AI KEY: the running server cannot see GOOGLE_GENERATIVE_AI_API_KEY or AI_GATEWAY_API_KEY'
}
