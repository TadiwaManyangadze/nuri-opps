import type { Profile } from '@/lib/types'

export type CvSuggestion = {
  full_name: string | null
  headline: string
  location: string | null
  skills: string[]
  tech_stack: string[]
  interests: string[]
  past_projects: string
  cv_summary: string
}

type Editable = Pick<Profile, 'full_name' | 'headline' | 'location' | 'skills' | 'tech_stack' | 'interests' | 'past_projects' | 'cv_summary'>

function unionList(existing: string[], incoming: string[]) {
  const seen = new Set(existing.map((x) => x.trim().toLowerCase()))
  const added = incoming.map((x) => x.trim()).filter((x) => x && !seen.has(x.toLowerCase()))
  const unique: string[] = []
  for (const x of added) if (!unique.some((u) => u.toLowerCase() === x.toLowerCase())) unique.push(x) // first spelling wins
  return { list: [...existing, ...unique], added: unique.length }
}

/**
 * Adds what the CV says to the profile without overwriting what the person already wrote:
 * lists are merged, text fields are only filled when empty. The CV summary is always replaced,
 * because a new upload means a newer CV.
 */
export function mergeCv(profile: Editable, cv: CvSuggestion) {
  const skills = unionList(profile.skills, cv.skills)
  const stack = unionList(profile.tech_stack, cv.tech_stack)
  const interests = unionList(profile.interests, cv.interests)
  const filled: string[] = []
  const fill = <K extends 'full_name' | 'headline' | 'location' | 'past_projects'>(key: K, incoming: string | null) => {
    const current = (profile[key] ?? '').toString().trim()
    if (current || !incoming?.trim()) return current || null
    filled.push(key)
    return incoming.trim()
  }
  const patch = {
    full_name: fill('full_name', cv.full_name),
    headline: fill('headline', cv.headline),
    location: fill('location', cv.location),
    past_projects: fill('past_projects', cv.past_projects),
    skills: skills.list,
    tech_stack: stack.list,
    interests: interests.list,
    cv_summary: cv.cv_summary.trim() || null,
  }
  return { patch, counts: { skills: skills.added, tech_stack: stack.added, interests: interests.added }, filled }
}
