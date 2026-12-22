import { z } from 'zod'
import { extractPrepInfo } from '@/lib/gemini'
import { cleanResearch, PASTE_MAX, PASTE_MIN } from '@/lib/prep'
import { getSessionContext, unauthorized } from '@/lib/session'

export const maxDuration = 60

const bodySchema = z.object({ text: z.string().trim().min(PASTE_MIN, `Paste a bit more text (at least ${PASTE_MIN} characters).`).max(PASTE_MAX, `That is too long. Paste only the parts about judging, rules and eligibility (up to ${PASTE_MAX.toLocaleString('en-US')} characters).`) })

/**
 * For pages the app cannot read: you paste the text, and the AI sorts it into criteria, tracks, rules
 * and team size. Nothing is saved here; the room merges the result into your own entries.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, user } = await getSessionContext()
  if (!user) return unauthorized()
  if (!z.uuid().safeParse(id).success) return Response.json({ error: 'Invalid id' }, { status: 400 })

  const body = bodySchema.safeParse(await request.json().catch(() => null))
  if (!body.success) return Response.json({ error: body.error.issues[0]?.message ?? 'Paste the rules text first.' }, { status: 400 })

  const { data: opp } = await supabase.from('opportunities').select('title').eq('id', id).eq('user_id', user.id).maybeSingle()
  if (!opp) return Response.json({ error: 'Not found' }, { status: 404 })

  try {
    const r = await extractPrepInfo({ title: opp.title, pageMarkdown: body.data.text })
    return Response.json(cleanResearch(r))
  } catch (error) {
    console.error('[nuriopps] pasted rules failed', error)
    return Response.json({ error: 'The AI could not read that text right now. Try again in a minute.' }, { status: 502 })
  }
}
