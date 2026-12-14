import 'server-only'
import { createClient } from '@supabase/supabase-js'

// Service-role client for the secured cron job only. Bypasses RLS, so every
// query made with it must scope rows by user_id explicitly.
export function createAdminClient() {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error('Supabase service role credentials are not configured')
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
