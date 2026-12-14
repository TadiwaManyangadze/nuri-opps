import 'server-only'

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

export async function sendTelegramMessage(chatId: string, html: string) {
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
