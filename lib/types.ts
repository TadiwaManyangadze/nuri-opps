export const CATEGORIES = ['Hackathon', 'Certification', 'Research'] as const
export const LOCATION_MODES = ['Zimbabwe', 'Africa', 'Remote'] as const
export const STATUSES = [
  'discovered',
  'shortlisted',
  'drafting',
  'submitted',
  'won',
] as const

export type Category = (typeof CATEGORIES)[number]
export type LocationMode = (typeof LOCATION_MODES)[number]
export type Status = (typeof STATUSES)[number]

export const STATUS_LABELS: Record<Status, string> = {
  discovered: 'Discovered',
  shortlisted: 'Shortlisted',
  drafting: 'Drafting Pitch',
  submitted: 'Submitted',
  won: 'Won / Completed',
}

export const LOCATION_LABELS: Record<LocationMode, string> = {
  Zimbabwe: 'Harare / Zimbabwe',
  Africa: 'Africa Regional',
  Remote: 'Global Remote',
}

export type FitBreakdown = {
  skills: number
  interests: number
  eligibility: number
  skills_note: string
  interests_note: string
  eligibility_note: string
}

export type QueryStat = {
  query: string
  returned: number
  new: number
  read: number
  relevant: number
  error: string | null
}

import type { Prep } from '@/lib/prep'

export type Opportunity = {
  id: string
  user_id: string
  title: string
  category: Category
  organizer: string | null
  location_mode: LocationMode
  deadline: string | null
  requirements: string[]
  checked_requirements: number[]
  prize_or_value: string | null
  fit_score: number
  fit_reasoning: string | null
  fit_breakdown: FitBreakdown | null
  prep: Prep | null
  tailored_pitch: string | null
  apply_url: string
  status: Status
  saved: boolean
  source: string
  discovered_at: string
  updated_at: string
}

export type Profile = {
  id: string
  full_name: string | null
  location: string | null
  headline: string | null
  skills: string[]
  tech_stack: string[]
  interests: string[]
  past_projects: string | null
  cv_summary: string | null
  cv_updated_at: string | null
  telegram_enabled: boolean
  telegram_chat_id: string | null
  email_digest_enabled: boolean
  digest_email: string | null
  last_scan_at: string | null
  card_enabled: boolean
  card_slug: string | null
  card_looking_for: string | null
  linkedin_url: string | null
}

export type ScanLog = {
  id: string
  trigger: 'cron' | 'manual'
  status: 'running' | 'success' | 'error'
  results_found: number
  opportunities_added: number
  message: string | null
  query_stats: QueryStat[] | null
  started_at: string
  finished_at: string | null
}

export type ScanProgressEvent =
  | { type: 'stage'; stage: string; detail?: string; progress: number }
  | { type: 'done'; added: number; found: number; progress: 100; summary?: string }
  | { type: 'error'; message: string }
