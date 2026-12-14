import { getSessionContext, OPPORTUNITY_COLUMNS, unauthorized } from '@/lib/session'

export async function GET() {
  const { supabase, user } = await getSessionContext()
  if (!user) return unauthorized()

  const { data, error } = await supabase
    .from('opportunities')
    .select(OPPORTUNITY_COLUMNS)
    .eq('user_id', user.id)
    .order('discovered_at', { ascending: false })
    .limit(500)

  if (error) return Response.json({ error: 'Failed to load opportunities' }, { status: 500 })
  return Response.json(data)
}
