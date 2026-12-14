import { z } from 'zod'
import { extractPrepInfo } from '@/lib/gemini'
import { fetchPageMarkdown } from '@/lib/scraper'
import { getSessionContext, unauthorized } from '@/lib/session'

export const maxDuration = 60

/**
 * Reads the official page and returns the judging criteria, tracks, rules and team size it states.
 * Nothing is saved here: the room merges the result into your own entries, so your ratings are safe.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, user } = await getSessionContext()
  if (!user) return unauthorized()
  if (!z.uuid().safeParse(id).success) return Response.json({ error: 'Invalid id' }, { status: 400 })

  const { data: opp } = await supabase
    .from('opportunities')
    .select('title, apply_url')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle()
  if (!opp) return Response.json({ error: 'Not found' }, { status: 404 })

  const page = await fetchPageMarkdown(opp.apply_url, 30_000)
  if (!page) {
    return Response.json({ error: 'Could not read the official page. Open it yourself and add the criteria by hand.' }, { status: 422 })
  }

  try {
    const r = await extractPrepInfo({ title: opp.title, pageMarkdown: page })
    return Response.json({
      criteria: r.criteria.map((c) => c.trim().slice(0, 300)).filter(Boolean),
      tracks: r.tracks.map((t) => t.trim().slice(0, 200)).filter(Boolean),
      rules: r.rules.map((t) => t.trim().slice(0, 400)).filter(Boolean),
      team_min: r.team_min !== null && r.team_min >= 1 && r.team_min <= 50 ? r.team_min : null,
      team_max: r.team_max !== null && r.team_max >= 1 && r.team_max <= 50 ? r.team_max : null,
    })
  } catch (error) {
    console.error('[nuriopps] prep research failed', error)
    return Response.json({ error: 'The AI could not read that page right now. Try again in a minute.' }, { status: 502 })
  }
}
