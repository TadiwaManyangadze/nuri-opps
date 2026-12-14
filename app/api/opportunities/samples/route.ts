import { getSessionContext, unauthorized } from '@/lib/session'

/** Deletes the demo opportunities seeded on first login. Real (scanned or manual) rows are never touched. */
export async function DELETE() {
  const { supabase, user } = await getSessionContext()
  if (!user) return unauthorized()

  const { error, count } = await supabase
    .from('opportunities')
    .delete({ count: 'exact' })
    .eq('user_id', user.id)
    .eq('source', 'sample')

  if (error) return Response.json({ error: 'Could not remove demo data' }, { status: 500 })
  return Response.json({ removed: count ?? 0 })
}
