import { getSessionContext, unauthorized } from '@/lib/session'
import { isTelegramConfigured, setTelegramWebhook } from '@/lib/telegram'

/** Points Telegram at this app, so the Done / +1 day buttons work. Safe to run again. */
export async function POST(request: Request) {
  const { user, profile } = await getSessionContext()
  if (!user || !profile) return unauthorized()
  if (!isTelegramConfigured()) return Response.json({ error: 'TELEGRAM_BOT_TOKEN is not configured on the server' }, { status: 400 })
  if (!process.env.CRON_SECRET) return Response.json({ error: 'CRON_SECRET is not configured on the server' }, { status: 400 })

  const origin = new URL(request.url).origin
  if (!origin.startsWith('https://')) {
    return Response.json({ error: 'Telegram only talks to secure (https) addresses. Do this from your live Vercel address, not localhost.' }, { status: 400 })
  }
  try {
    await setTelegramWebhook(`${origin}/api/telegram/webhook`, process.env.CRON_SECRET)
    return Response.json({ ok: true })
  } catch (error) {
    return Response.json({ error: `Telegram refused: ${error instanceof Error ? error.message : 'unknown error'}` }, { status: 502 })
  }
}
