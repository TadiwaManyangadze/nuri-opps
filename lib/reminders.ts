import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { rankWeek } from '@/lib/briefing'
import { OPPORTUNITY_COLUMNS } from '@/lib/session'
import { prepSchema } from '@/lib/prep'
import { digestKeyboard, digestTasks, formatPrepDigest, type RoomRef } from '@/lib/prep-reminders'
import { formatBriefing, formatReminder, isTelegramConfigured, isWebhookConnected, sendTelegramMessage } from '@/lib/telegram'
import type { Opportunity, Profile } from '@/lib/types'

const WINDOW_HOURS = 72
const HOUR = 3_600_000

/**
 * Telegram nudge for opportunities you care about (saved, shortlisted or
 * drafting) that close within 72h and are not submitted yet.
 * Sends at most once per opportunity, plus one final nudge inside the last 24h.
 */
export async function sendDeadlineReminders(supabase: SupabaseClient, profile: Profile) {
  if (!profile.telegram_enabled || !profile.telegram_chat_id || !isTelegramConfigured()) return 0

  const now = Date.now()
  const { data, error } = await supabase
    .from('opportunities')
    .select('id, title, deadline, apply_url, status, saved, requirements, checked_requirements, reminder_sent_at')
    .eq('user_id', profile.id)
    .not('deadline', 'is', null)
    .gt('deadline', new Date(now).toISOString())
    .lt('deadline', new Date(now + WINDOW_HOURS * HOUR).toISOString())
    .not('status', 'in', '(submitted,won)')
  if (error || !data) return 0

  const due = data.filter((o) => {
    const watching = o.saved || o.status === 'shortlisted' || o.status === 'drafting'
    if (!watching) return false
    if (!o.reminder_sent_at) return true
    const hoursLeft = (new Date(o.deadline).getTime() - now) / HOUR
    const sinceLast = (now - new Date(o.reminder_sent_at).getTime()) / HOUR
    return hoursLeft < 24 && sinceLast > 20
  })
  if (due.length === 0) return 0

  try {
    await sendTelegramMessage(
      profile.telegram_chat_id,
      formatReminder(
        due.map((o) => ({
          title: o.title,
          deadline: o.deadline,
          apply_url: o.apply_url,
          status: o.status,
          open_requirements: Math.max(0, (o.requirements?.length ?? 0) - (o.checked_requirements?.length ?? 0)),
        })),
      ),
    )
  } catch (e) {
    console.error('[nuriopps] reminder send failed', e)
    return 0
  }

  await supabase
    .from('opportunities')
    .update({ reminder_sent_at: new Date().toISOString() })
    .eq('user_id', profile.id)
    .in('id', due.map((o) => o.id))
  return due.length
}

/** Monday-morning Telegram message: the 3 things most worth your week. Returns how many were listed. */
export async function sendWeeklyBriefing(supabase: SupabaseClient, profile: Profile) {
  if (!profile.telegram_enabled || !profile.telegram_chat_id || !isTelegramConfigured()) return 0

  const { data, error } = await supabase
    .from('opportunities')
    .select(OPPORTUNITY_COLUMNS)
    .eq('user_id', profile.id)
    .not('status', 'in', '(submitted,won)')
    .limit(500)
  if (error || !data) return 0

  const top = rankWeek(data as Opportunity[], Date.now(), { includeSamples: false })
  if (top.length === 0) return 0

  try {
    await sendTelegramMessage(
      profile.telegram_chat_id,
      formatBriefing(top.map((t) => ({ title: t.opp.title, apply_url: t.opp.apply_url, reason: t.reason, action: t.action }))),
    )
    return top.length
  } catch (e) {
    console.error('[nuriopps] briefing send failed', e)
    return 0
  }
}

/**
 * Morning message: prep steps due today or overdue, with Done / +1 day buttons.
 * Sends nothing when nothing is due (unless `force`, used by the "send it now" test button).
 * Returns how many steps were listed.
 */
export async function sendPrepDigest(supabase: SupabaseClient, profile: Profile, { force = false }: { force?: boolean } = {}) {
  if (!profile.telegram_enabled || !profile.telegram_chat_id || !isTelegramConfigured()) return { sent: 0, buttons: false }

  const { data, error } = await supabase
    .from('opportunities')
    .select('id, title, deadline, prep, status, source')
    .eq('user_id', profile.id)
    .not('prep', 'is', null)
    .not('status', 'in', '(submitted,won)')
    .neq('source', 'sample')
    .limit(100)
  if (error || !data) return { sent: 0, buttons: false }

  const rooms: RoomRef[] = []
  for (const row of data) {
    const prep = prepSchema.safeParse(row.prep)
    if (prep.success) rooms.push({ id: row.id, title: row.title, deadline: row.deadline, prep: prep.data })
  }

  const now = Date.now()
  const digest = digestTasks(rooms, now, { force })
  if (digest.mode === 'none' && !force) return { sent: 0, buttons: false }

  // Buttons only work once Telegram has been pointed at the webhook; otherwise tapping would do nothing.
  const buttons = (await isWebhookConnected()) ? digestKeyboard(digest) : null
  const note = !buttons && digest.mode !== 'none' ? '\n\n<i>Turn on action buttons in My profile to tick steps off from here.</i>' : ''
  await sendTelegramMessage(profile.telegram_chat_id, formatPrepDigest(digest, now) + note, buttons)
  return { sent: digest.groups.reduce((n, g) => n + g.tasks.length, 0), buttons: Boolean(buttons) }
}
