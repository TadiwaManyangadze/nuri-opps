import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Keyboard } from '@/lib/prep-reminders'

type DigestItem = {
  title: string
  category: string
  fit_score: number
  deadline: string | null
  apply_url: string
}

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function isTelegramConfigured() {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN)
}

export async function sendTelegramMessage(chatId: string, html: string, keyboard?: Keyboard | null) {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN is not configured')

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: html,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(keyboard ? { reply_markup: keyboard } : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) {
    throw new Error(`Telegram responded with ${res.status}`)
  }
}

export function formatDigest(items: DigestItem[]): string {
  const header = `<b>NuriOpps daily digest</b>\n${items.length} new ${items.length === 1 ? 'opportunity' : 'opportunities'}\n`
  const lines = items
    .sort((a, b) => b.fit_score - a.fit_score)
    .slice(0, 10)
    .map((o) => {
      const deadline = o.deadline ? new Date(o.deadline).toDateString() : 'Rolling'
      return `\n<b>${o.fit_score}% FIT</b> · ${escapeHtml(o.category)}\n<a href="${escapeHtml(o.apply_url)}">${escapeHtml(o.title)}</a>\nDeadline: ${deadline}`
    })
  return header + lines.join('\n')
}

type ReminderItem = {
  title: string
  deadline: string
  apply_url: string
  status: string
  open_requirements: number
}

export function formatReminder(items: ReminderItem[]): string {
  const now = Date.now()
  const lines = items
    .sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime())
    .map((o) => {
      const hours = Math.max(0, Math.round((new Date(o.deadline).getTime() - now) / 3_600_000))
      const left = hours >= 48 ? `${Math.round(hours / 24)} days` : `${hours}h`
      const todo = o.open_requirements > 0 ? ` · ${o.open_requirements} checklist item${o.open_requirements === 1 ? '' : 's'} open` : ''
      return `\n<b>${left} left</b> · ${escapeHtml(o.status)}${todo}\n<a href="${escapeHtml(o.apply_url)}">${escapeHtml(o.title)}</a>`
    })
  return `<b>NuriOpps deadline reminder</b>\nClosing soon and not submitted yet:\n${lines.join('\n')}`
}

type BriefingLine = { title: string; apply_url: string; reason: string; action: string }

export function formatBriefing(items: BriefingLine[]): string {
  const lines = items.map(
    (o, i) => `\n<b>${i + 1}. <a href="${escapeHtml(o.apply_url)}">${escapeHtml(o.title)}</a></b>\n${escapeHtml(o.reason)}\n→ ${escapeHtml(o.action)}`,
  )
  return `<b>NuriOpps · your week</b>\nTop ${items.length} to focus on:\n${lines.join('\n')}`
}

/* ------------------------------------------------------------ buttons and the webhook */

async function telegramCall(method: string, body: Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN is not configured')
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  })
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string; result?: unknown }
  if (!res.ok || data.ok === false) throw new Error(data.description ?? `Telegram responded with ${res.status}`)
  return data.result
}

export async function answerCallbackQuery(id: string, text: string) {
  await telegramCall('answerCallbackQuery', { callback_query_id: id, text, show_alert: false })
}

export async function setMessageKeyboard(chatId: string, messageId: number, keyboard: Keyboard) {
  await telegramCall('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: keyboard })
}

/**
 * The secret Telegram sends with every button tap. Derived from CRON_SECRET, so there is no new
 * variable to manage, and it is a one-way hash, so it reveals nothing about CRON_SECRET.
 */
export function webhookSecret(cronSecret: string): string {
  return createHmac('sha256', cronSecret).update('nuriopps-telegram-webhook').digest('hex')
}

export function secretsMatch(received: string, expected: string): boolean {
  const a = Buffer.from(received)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function setTelegramWebhook(url: string, cronSecret: string) {
  await telegramCall('setWebhook', {
    url,
    secret_token: webhookSecret(cronSecret),
    allowed_updates: ['callback_query'],
    drop_pending_updates: true,
  })
}

/** True when Telegram is already pointed at our webhook, so buttons will work. */
export async function isWebhookConnected(): Promise<boolean> {
  try {
    const info = (await telegramCall('getWebhookInfo', {})) as { url?: string }
    return Boolean(info?.url && info.url.endsWith('/api/telegram/webhook'))
  } catch {
    return false
  }
}
