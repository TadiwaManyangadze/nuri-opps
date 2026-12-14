import { planCleanup } from '@/lib/dedupe'
import { getSessionContext, OPPORTUNITY_COLUMNS, unauthorized } from '@/lib/session'
import type { Opportunity } from '@/lib/types'

async function plan() {
  const { supabase, user } = await getSessionContext()
  if (!user) return { error: unauthorized() as Response }
  const { data, error } = await supabase
    .from('opportunities')
    .select(OPPORTUNITY_COLUMNS)
    .eq('user_id', user.id)
    .limit(1000)
  if (error) return { error: Response.json({ error: 'Could not load opportunities' }, { status: 500 }) }
  return { supabase, userId: user.id, plan: planCleanup((data ?? []) as Opportunity[]) }
}

/** Preview: how many duplicates would be removed. Changes nothing. */
export async function GET() {
  const r = await plan()
  if ('error' in r && r.error) return r.error
  const { plan: p } = r as Exclude<typeof r, { error: Response }>
  return Response.json({ groups: p.groups, removed: p.deleteIds.length, details: p.details.slice(0, 20) })
}

/** Removes the duplicate copies and keeps the one you worked on most. */
export async function POST() {
  const r = await plan()
  if ('error' in r && r.error) return r.error
  const { supabase, userId, plan: p } = r as Exclude<typeof r, { error: Response }>

  if (p.starKeepers.length > 0) {
    await supabase.from('opportunities').update({ saved: true }).eq('user_id', userId).in('id', p.starKeepers)
  }
  if (p.deleteIds.length > 0) {
    const { error } = await supabase.from('opportunities').delete().eq('user_id', userId).in('id', p.deleteIds)
    if (error) return Response.json({ error: 'Could not remove duplicates' }, { status: 500 })
  }
  return Response.json({ groups: p.groups, removed: p.deleteIds.length })
}
