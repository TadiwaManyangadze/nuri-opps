import { z } from 'zod'
import { rescoreOpportunity } from '@/lib/gemini'
import { getSessionContext, OPPORTUNITY_COLUMNS, unauthorized } from '@/lib/session'

export const maxDuration = 60

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, user, profile } = await getSessionContext()
  if (!user || !profile) return unauthorized()
  if (!z.uuid().safeParse(id).success) return Response.json({ error: 'Invalid id' }, { status: 400 })

  const { data: opp } = await supabase
    .from('opportunities')
    .select('title, organizer, category, location_mode, requirements, prize_or_value')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle()
  if (!opp) return Response.json({ error: 'Not found' }, { status: 404 })

  try {
    const score = await rescoreOpportunity({ profile, ...opp })
    const { data, error } = await supabase
      .from('opportunities')
      .update({
        fit_score: Math.min(100, Math.max(1, Math.round(score.fit_score))),
        fit_reasoning: score.fit_reasoning,
        fit_breakdown: score.fit_breakdown,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('user_id', user.id)
      .select(OPPORTUNITY_COLUMNS)
      .single()
    if (error) throw error
    return Response.json(data)
  } catch (error) {
    console.error('[nuriopps] rescore failed', error)
    return Response.json({ error: 'Could not re-score right now' }, { status: 502 })
  }
}
