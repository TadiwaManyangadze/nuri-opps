import { z } from 'zod'
import { prepSchema } from '@/lib/prep'
import { getSessionContext, OPPORTUNITY_COLUMNS, unauthorized } from '@/lib/session'
import { STATUSES } from '@/lib/types'

const patchSchema = z
  .object({
    status: z.enum(STATUSES),
    saved: z.boolean(),
    checked_requirements: z.array(z.number().int().min(0).max(50)).max(50),
    tailored_pitch: z.string().max(5000),
    prep: prepSchema.nullable(),
  })
  .partial()
  .strict()

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, user } = await getSessionContext()
  if (!user) return unauthorized()
  if (!z.uuid().safeParse(id).success) return Response.json({ error: 'Invalid id' }, { status: 400 })

  const parsed = patchSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success || Object.keys(parsed.data).length === 0) {
    return Response.json({ error: 'Invalid update' }, { status: 400 })
  }

  const update = { ...parsed.data, updated_at: new Date().toISOString() }
  if (update.checked_requirements) {
    update.checked_requirements = [...new Set(update.checked_requirements)]
  }

  const { data, error } = await supabase
    .from('opportunities')
    .update(update)
    .eq('id', id)
    .eq('user_id', user.id)
    .select(OPPORTUNITY_COLUMNS)
    .maybeSingle()

  if (error) return Response.json({ error: 'Update failed' }, { status: 500 })
  if (!data) return Response.json({ error: 'Not found' }, { status: 404 })
  return Response.json(data)
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, user } = await getSessionContext()
  if (!user) return unauthorized()
  if (!z.uuid().safeParse(id).success) return Response.json({ error: 'Invalid id' }, { status: 400 })

  const { error } = await supabase.from('opportunities').delete().eq('id', id).eq('user_id', user.id)
  if (error) return Response.json({ error: 'Delete failed' }, { status: 500 })
  return new Response(null, { status: 204 })
}
