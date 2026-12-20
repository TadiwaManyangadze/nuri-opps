import { sendPrepDigest } from '@/lib/reminders'
import { getSessionContext, unauthorized } from '@/lib/session'
import { isTelegramConfigured } from '@/lib/telegram'

/** Sends today's prep digest right now, so you can see exactly what the morning message looks like. */
export async function POST() {
  const { supabase, user, profile } = await getSessionContext()
  if (!user || !profile) return unauthorized()
  if (!isTelegramConfigured()) return Response.json({ error: 'TELEGRAM_BOT_TOKEN is not configured on the server' }, { status: 400 })
  if (!profile.telegram_enabled || !profile.telegram_chat_id) {
    return Response.json({ error: 'Turn on Telegram and save your chat ID first' }, { status: 400 })
  }
  try {
    const result = await sendPrepDigest(supabase, profile, { force: true })
    return Response.json({ ok: true, ...result })
  } catch {
    return Response.json({ error: 'Telegram rejected the message. Did you start a chat with the bot?' }, { status: 502 })
  }
}
