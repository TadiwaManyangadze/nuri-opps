import { getSessionContext, unauthorized } from '@/lib/session'

export async function GET() {
  const { supabase, user } = await getSessionContext()
  if (!user) return unauthorized()

  const { data, error } = await supabase
    .from('scan_logs')
    .select('id, trigger, status, results_found, opportunities_added, message, query_stats, started_at, finished_at')
    .eq('user_id', user.id)
    .order('started_at', { ascending: false })
    .limit(30)

  if (error) return Response.json({ error: 'Failed to load scan logs' }, { status: 500 })
  return Response.json(data)
}
