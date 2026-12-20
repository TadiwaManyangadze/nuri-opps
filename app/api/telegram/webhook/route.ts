import { handleTelegramUpdate } from '@/lib/telegram-actions'
import { answerCallbackQuery, secretsMatch, setMessageKeyboard, webhookSecret } from '@/lib/telegram'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * Telegram calls this when you tap a button on a prep message. It is public by necessity, so the
 * request must carry the secret Telegram was given when the webhook was set up. After that check we
 * always answer 200 so Telegram does not keep retrying.
 */
export async function POST(request: Request) {
  const cron = process.env.CRON_SECRET
  if (!cron || !process.env.TELEGRAM_BOT_TOKEN) return Response.json({ error: 'Not configured' }, { status: 503 })
  if (!secretsMatch(request.headers.get('x-telegram-bot-api-secret-token') ?? '', webhookSecret(cron))) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const update = await request.json().catch(() => null)
  await handleTelegramUpdate({
    update,
    db: createAdminClient(),
    tg: { answer: answerCallbackQuery, setKeyboard: setMessageKeyboard },
    now: Date.now(),
  })
  return Response.json({ ok: true })
}
