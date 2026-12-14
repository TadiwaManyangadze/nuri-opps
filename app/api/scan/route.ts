import { runScan } from '@/lib/scan'
import { getSessionContext, unauthorized } from '@/lib/session'
import type { ScanProgressEvent } from '@/lib/types'

export const maxDuration = 300

// Scans that finished count against the quota. Failed attempts (usually setup problems) have their own, higher cap.
const MANUAL_SCANS_PER_DAY = 10
const FAILED_SCANS_PER_DAY = 30
const RUNNING_LOCK_MS = 5 * 60 * 1000

export async function POST() {
  const { supabase, user, profile } = await getSessionContext()
  if (!user || !profile) return unauthorized()

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const { data: recent } = await supabase
    .from('scan_logs')
    .select('status, started_at')
    .eq('user_id', user.id)
    .eq('trigger', 'manual')
    .gte('started_at', since)

  const running = (recent ?? []).some(
    (l) => l.status === 'running' && Date.now() - new Date(l.started_at).getTime() < RUNNING_LOCK_MS,
  )
  if (running) return Response.json({ error: 'A scan is already running' }, { status: 409 })
  const attempts = recent ?? []
  const failed = attempts.filter((l) => l.status === 'error').length
  if (attempts.length - failed >= MANUAL_SCANS_PER_DAY || failed >= FAILED_SCANS_PER_DAY) {
    return Response.json({ error: 'Daily manual scan limit reached. The cron scan still runs at 07:00 CAT.' }, { status: 429 })
  }

  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: ScanProgressEvent) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
      }
      try {
        await runScan({ supabase, profile, trigger: 'manual', onProgress: send })
      } catch {
        // runScan already emitted an error event and logged the failure.
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' },
  })
}
