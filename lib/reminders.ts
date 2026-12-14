import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { rankWeek } from '@/lib/briefing'
import { OPPORTUNITY_COLUMNS } from '@/lib/session'
import { formatBriefing, formatReminder, isTelegramConfigured, sendTelegramMessage } from '@/lib/telegram'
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
