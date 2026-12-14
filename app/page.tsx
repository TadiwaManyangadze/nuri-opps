import { redirect } from 'next/navigation'
import { Dashboard } from '@/components/nuri/dashboard'
import { getSessionContext, OPPORTUNITY_COLUMNS, seedSampleOpportunitiesIfNeeded } from '@/lib/session'
import type { Opportunity } from '@/lib/types'

export default async function Page() {
  const { supabase, user, profile } = await getSessionContext()
  if (!user || !profile) redirect('/auth/login')

  await seedSampleOpportunitiesIfNeeded(supabase, user.id)

  const { data } = await supabase
    .from('opportunities')
    .select(OPPORTUNITY_COLUMNS)
    .eq('user_id', user.id)
    .order('discovered_at', { ascending: false })
    .limit(500)

  return (
    <Dashboard
      initialOpportunities={(data ?? []) as Opportunity[]}
      initialProfile={{ ...profile, telegram_bot_configured: Boolean(process.env.TELEGRAM_BOT_TOKEN) }}
      userEmail={user.email ?? null}
    />
  )
}
