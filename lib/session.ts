import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { SAMPLE_OPPORTUNITIES } from '@/lib/sample-data'
import { hashUrl } from '@/lib/scraper'
import type { Profile } from '@/lib/types'

export const PROFILE_COLUMNS =
  'id, full_name, location, headline, skills, tech_stack, interests, past_projects, cv_summary, cv_updated_at, telegram_enabled, telegram_chat_id, email_digest_enabled, digest_email, last_scan_at, card_enabled, card_slug, card_looking_for, linkedin_url'

export const OPPORTUNITY_COLUMNS =
  'id, user_id, title, category, organizer, location_mode, deadline, requirements, checked_requirements, prize_or_value, fit_score, fit_reasoning, fit_breakdown, prep, tailored_pitch, apply_url, status, saved, source, discovered_at, updated_at'

export async function getSessionContext() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { supabase, user: null, profile: null }

  const { data: profile } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', user.id)
    .maybeSingle<Profile>()

  return { supabase, user, profile }
}

export function unauthorized() {
  return Response.json({ error: 'Unauthorized' }, { status: 401 })
}

export async function seedSampleOpportunitiesIfNeeded(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
) {
  const { data } = await supabase.from('profiles').select('seeded').eq('id', userId).maybeSingle()
  if (!data || data.seeded) return

  const now = Date.now()
  const rows = SAMPLE_OPPORTUNITIES.map((s) => ({
    user_id: userId,
    title: s.title,
    category: s.category,
    organizer: s.organizer,
    location_mode: s.location_mode,
    deadline: s.deadlineInHours === null ? null : new Date(now + s.deadlineInHours * 3_600_000).toISOString(),
    requirements: s.requirements,
    prize_or_value: s.prize_or_value,
    fit_score: s.fit_score,
    fit_reasoning: s.fit_reasoning,
    tailored_pitch: s.tailored_pitch,
    apply_url: s.apply_url,
    url_hash: hashUrl(`${s.apply_url}#sample-${s.title}`) ,
    status: s.status,
    source: 'sample',
    discovered_at: new Date(now - s.discoveredHoursAgo * 3_600_000).toISOString(),
  }))

  await supabase.from('opportunities').upsert(rows, { onConflict: 'user_id,url_hash', ignoreDuplicates: true })
  await supabase.from('profiles').update({ seeded: true }).eq('id', userId)
}
