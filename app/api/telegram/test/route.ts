import { getSessionContext, unauthorized } from '@/lib/session'
import { isTelegramConfigured, sendTelegramMessage } from '@/lib/telegram'

export async function POST() {
  const { user, profile } = await getSessionContext()
  if (!user || !profile) return unauthorized()
  if (!isTelegramConfigured()) {
    return Response.json({ error: 'TELEGRAM_BOT_TOKEN is not configured on the server' }, { status: 400 })
  }
  if (!profile.telegram_chat_id) {
    return Response.json({ error: 'Save a Telegram chat ID first' }, { status: 400 })
  }
  try {
    await sendTelegramMessage(profile.telegram_chat_id, '<b>NuriOpps</b> is connected. Daily digests will arrive here.')
    return Response.json({ ok: true })
  } catch {
    return Response.json({ error: 'Telegram rejected the message. Did you start a chat with the bot?' }, { status: 502 })
  }
}
