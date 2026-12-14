import { makeSlug } from '@/lib/card'
import { profileSchema } from '@/lib/profile-schema'
import { getSessionContext, PROFILE_COLUMNS, unauthorized } from '@/lib/session'

export async function GET() {
  const { user, profile } = await getSessionContext()
  if (!user) return unauthorized()
  return Response.json({
    ...profile,
    telegram_bot_configured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
  })
}

export async function PATCH(request: Request) {
  const { supabase, user, profile } = await getSessionContext()
  if (!user || !profile) return unauthorized()

  const parsed = profileSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile' }, { status: 400 })
  }

  const update: Record<string, unknown> = { ...parsed.data, updated_at: new Date().toISOString() }
  // Track when the CV summary last changed (and clear the date when it is removed).
  if ('cv_summary' in parsed.data) update.cv_updated_at = parsed.data.cv_summary ? new Date().toISOString() : null
  const needsSlug = parsed.data.card_enabled === true && !profile.card_slug

  // The public URL slug is generated server-side, never taken from the client.
  for (let attempt = 0; attempt < 3; attempt++) {
    if (needsSlug) update.card_slug = makeSlug(parsed.data.full_name ?? profile.full_name)
    const { data, error } = await supabase
      .from('profiles')
      .update(update)
      .eq('id', user.id)
      .select(PROFILE_COLUMNS)
      .single()
    if (!error) {
      return Response.json({ ...data, telegram_bot_configured: Boolean(process.env.TELEGRAM_BOT_TOKEN) })
    }
    if (!(needsSlug && error.code === '23505')) break // only retry slug collisions
  }
  return Response.json({ error: 'Could not save profile' }, { status: 500 })
}
