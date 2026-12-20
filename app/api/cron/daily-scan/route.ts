import { timingSafeEqual } from 'node:crypto'
import { sendDeadlineReminders, sendPrepDigest, sendWeeklyBriefing } from '@/lib/reminders'
import { runScan } from '@/lib/scan'
import { PROFILE_COLUMNS } from '@/lib/session'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Profile } from '@/lib/types'

export const maxDuration = 300

function isAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const header = request.headers.get('authorization') ?? ''
  const expected = Buffer.from(`Bearer ${secret}`)
  const received = Buffer.from(header)
  return expected.length === received.length && timingSafeEqual(expected, received)
}

async function handle(request: Request) {
  if (!process.env.CRON_SECRET) {
    return Response.json({ error: 'CRON_SECRET is not configured' }, { status: 503 })
  }
  if (!isAuthorized(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Briefing goes out on Mondays (05:00 UTC = 07:00 CAT), or whenever called with ?briefing=1.
  const sendBriefing = new Date().getUTCDay() === 1 || new URL(request.url).searchParams.get('briefing') === '1'

  const supabase = createAdminClient()
  const { data: profiles, error } = await supabase.from('profiles').select(PROFILE_COLUMNS)
  if (error) return Response.json({ error: 'Could not load profiles' }, { status: 500 })

  const summary: { user: string; added?: number; reminded?: number; prepped?: number; briefed?: number; error?: string }[] = []
  for (const profile of (profiles ?? []) as Profile[]) {
    const entry: (typeof summary)[number] = { user: profile.id }
    try {
      entry.added = (await runScan({ supabase, profile, trigger: 'cron', maxPages: 12 })).added
    } catch (e) {
      entry.error = e instanceof Error ? e.message : 'failed'
    }
    // Reminders must still go out even if today's scan failed.
    try {
      entry.reminded = await sendDeadlineReminders(supabase, profile)
    } catch (e) {
      console.error('[nuriopps] reminders failed', e)
    }
    try {
      entry.prepped = (await sendPrepDigest(supabase, profile)).sent
    } catch (e) {
      console.error('[nuriopps] prep digest failed', e)
    }
    if (sendBriefing) {
      try {
        entry.briefed = await sendWeeklyBriefing(supabase, profile)
      } catch (e) {
        console.error('[nuriopps] briefing failed', e)
      }
    }
    summary.push(entry)
  }

  return Response.json({ ok: true, scanned: summary.length, summary })
}

export const GET = handle
export const POST = handle
