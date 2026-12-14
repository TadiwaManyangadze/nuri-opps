import 'server-only'
import { isValidSlug } from '@/lib/card'
import { createAdminClient } from '@/lib/supabase/admin'

export type PublicCard = {
  full_name: string | null
  headline: string | null
  location: string | null
  skills: string[]
  tech_stack: string[]
  interests: string[]
  card_looking_for: string | null
  linkedin_url: string | null
}

/**
 * The ONLY place public data leaves the database.
 * Uses the service role (the viewer is anonymous) but selects an explicit
 * whitelist of columns and only for profiles that opted in with card_enabled.
 * No user id, email, Telegram or project text is ever returned.
 */
export async function getPublicCard(slug: string): Promise<PublicCard | null> {
  if (!isValidSlug(slug)) return null
  try {
    const { data } = await createAdminClient()
      .from('profiles')
      .select('full_name, headline, location, skills, tech_stack, interests, card_looking_for, linkedin_url')
      .eq('card_slug', slug)
      .eq('card_enabled', true)
      .maybeSingle<PublicCard>()
    return data ?? null
  } catch (error) {
    console.error('[nuriopps] public card lookup failed', error)
    return null
  }
}
