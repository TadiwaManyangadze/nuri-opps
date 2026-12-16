import { z } from 'zod'
import { reviewIdea } from '@/lib/gemini'
import { missingRoles, normalizeReview, prepSchema, reviewBlocker, winnersSummary } from '@/lib/prep'
import { getSessionContext, unauthorized } from '@/lib/session'

export const maxDuration = 60

/**
 * Reviews your idea against the judging criteria. The current room is sent in the request, so the
 * review always matches what is on your screen even if it has not finished saving.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, user, profile } = await getSessionContext()
  if (!user || !profile) return unauthorized()
  if (!z.uuid().safeParse(id).success) return Response.json({ error: 'Invalid id' }, { status: 400 })

  const parsed = prepSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'That room could not be read. Reload and try again.' }, { status: 400 })
  const prep = parsed.data

  const blocker = reviewBlocker(prep)
  if (blocker) return Response.json({ error: blocker }, { status: 422 })

  const { data: opp } = await supabase
    .from('opportunities')
    .select('title, category, organizer, deadline')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle()
  if (!opp) return Response.json({ error: 'Not found' }, { status: 404 })

  const daysLeft = opp.deadline ? Math.max(0, Math.round((new Date(opp.deadline).getTime() - Date.now()) / 86_400_000)) : null
  const gaps = missingRoles(prep)
  const teamNote = `${prep.team.length ? prep.team.map((m) => `${m.name} (${m.role || 'role not set'})`).join(', ') : 'no teammates listed (assume working alone)'}${gaps.length ? `. Not covered: ${gaps.join(', ')}` : ''}`

  try {
    const raw = await reviewIdea({
      title: opp.title,
      category: opp.category,
      organizer: opp.organizer,
      daysLeft,
      prep,
      profile,
      winnersNote: winnersSummary(prep.winners),
      teamNote,
    })
    return Response.json(normalizeReview(raw, prep, Date.now()))
  } catch (error) {
    console.error('[nuriopps] idea review failed', error)
    return Response.json({ error: 'The AI could not review your idea right now. Try again in a minute.' }, { status: 502 })
  }
}
