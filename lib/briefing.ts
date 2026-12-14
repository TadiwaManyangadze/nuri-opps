import { STATUSES, type Opportunity, type Status } from '@/lib/types'

const HOUR = 3_600_000
const WINDOW_DAYS = 14

export type BriefingItem = {
  opp: Opportunity
  priority: number
  hoursLeft: number | null
  reason: string
  action: string
}

const NEXT_ACTION: Record<Status, string> = {
  discovered: 'Decide today: shortlist it or skip it',
  shortlisted: 'Start your pitch and tick off the checklist',
  drafting: 'Finish the checklist, then submit',
  submitted: 'Nothing to do',
  won: 'Nothing to do',
}

function humanLeft(hours: number) {
  if (hours < 1) return 'under 1h'
  if (hours < 48) return `${Math.round(hours)}h`
  return `${Math.round(hours / 24)}d`
}

/**
 * Ranks what deserves attention this week.
 * priority = 50% urgency (linear over the next 14 days) + 40% profile fit + 10% "I already care" signal.
 * Rolling opportunities (no deadline) get a small constant urgency so they rank below anything closing soon.
 */
export function rankWeek(
  opportunities: Opportunity[],
  now: number,
  { limit = 3, includeSamples = true }: { limit?: number; includeSamples?: boolean } = {},
): BriefingItem[] {
  const windowMs = WINDOW_DAYS * 24 * HOUR
  const items: BriefingItem[] = []

  for (const opp of opportunities) {
    if (opp.status === 'submitted' || opp.status === 'won') continue
    if (!includeSamples && opp.source === 'sample') continue

    let urgency = 0.15
    let hoursLeft: number | null = null
    if (opp.deadline) {
      const ms = new Date(opp.deadline).getTime() - now
      if (Number.isNaN(ms) || ms <= 0 || ms > windowMs) continue
      hoursLeft = ms / HOUR
      urgency = 1 - ms / windowMs
    }

    const caring = opp.saved || STATUSES.indexOf(opp.status) >= STATUSES.indexOf('shortlisted') ? 1 : 0
    const priority = 0.5 * urgency + 0.4 * (opp.fit_score / 100) + 0.1 * caring

    const open = Math.max(0, opp.requirements.length - opp.checked_requirements.length)
    const parts = [
      hoursLeft === null ? 'Rolling deadline' : `Closes in ${humanLeft(hoursLeft)}`,
      `${opp.fit_score}% fit`,
      opp.requirements.length > 0 ? `${open} of ${opp.requirements.length} checklist items open` : null,
    ].filter(Boolean)

    items.push({ opp, priority, hoursLeft, reason: parts.join(' · '), action: NEXT_ACTION[opp.status] })
  }

  return items.sort((a, b) => b.priority - a.priority).slice(0, limit)
}
