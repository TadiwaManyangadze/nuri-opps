import { z } from 'zod'
import { generatePitch } from '@/lib/gemini'
import { getSessionContext, OPPORTUNITY_COLUMNS, unauthorized } from '@/lib/session'

export const maxDuration = 60

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, user, profile } = await getSessionContext()
  if (!user || !profile) return unauthorized()
  if (!z.uuid().safeParse(id).success) return Response.json({ error: 'Invalid id' }, { status: 400 })

  const { data: opp } = await supabase
    .from('opportunities')
    .select('title, organizer, category, requirements')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle()
  if (!opp) return Response.json({ error: 'Not found' }, { status: 404 })

  try {
    const pitch = await generatePitch({ profile, ...opp })
    const { data, error } = await supabase
      .from('opportunities')
      .update({ tailored_pitch: pitch, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', user.id)
      .select(OPPORTUNITY_COLUMNS)
      .single()
    if (error) throw error
    return Response.json(data)
  } catch (error) {
    console.error('[nuriopps] pitch generation failed', error)
    return Response.json({ error: 'Could not generate a pitch right now' }, { status: 502 })
  }
}
