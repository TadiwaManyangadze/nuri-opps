import { STATUSES, type Category, type Opportunity, type Status } from '@/lib/types'

const rank = (s: Status) => STATUSES.indexOf(s)

export type Analytics = {
  total: number
  excludedSamples: number
  funnel: { status: Status; reached: number; pctOfTotal: number }[]
  fitBuckets: { label: string; total: number; shortlistedPlus: number; submittedPlus: number; won: number }[]
  categories: { category: Category; total: number; submittedPlus: number; won: number }[]
  avgFit: { submittedPlus: number | null; notSubmitted: number | null }
  lowSample: boolean
}

const BUCKETS = [
  { label: 'Under 65', min: 0, max: 64 },
  { label: '65 to 84', min: 65, max: 84 },
  { label: '85 and up', min: 85, max: 100 },
]

const avg = (nums: number[]) => (nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : null)

/**
 * Funnel is "reached at least this stage", derived from the CURRENT status.
 * There is no status history table, so something that moved back from Drafting to Shortlisted is counted at Shortlisted.
 * Sample/demo rows are excluded so the numbers reflect only real opportunities.
 */
export function computeAnalytics(all: Opportunity[]): Analytics {
  const real = all.filter((o) => o.source !== 'sample')
  const total = real.length

  const funnel = STATUSES.map((status) => {
    const reached = real.filter((o) => rank(o.status) >= rank(status)).length
    return { status, reached, pctOfTotal: total ? Math.round((reached / total) * 100) : 0 }
  })

  const fitBuckets = BUCKETS.map((b) => {
    const inBucket = real.filter((o) => o.fit_score >= b.min && o.fit_score <= b.max)
    return {
      label: b.label,
      total: inBucket.length,
      shortlistedPlus: inBucket.filter((o) => rank(o.status) >= rank('shortlisted')).length,
      submittedPlus: inBucket.filter((o) => rank(o.status) >= rank('submitted')).length,
      won: inBucket.filter((o) => o.status === 'won').length,
    }
  })

  const categories = (['Hackathon', 'Certification', 'Research'] as const).map((category) => {
    const inCat = real.filter((o) => o.category === category)
    return {
      category,
      total: inCat.length,
      submittedPlus: inCat.filter((o) => rank(o.status) >= rank('submitted')).length,
      won: inCat.filter((o) => o.status === 'won').length,
    }
  })

  const done = real.filter((o) => rank(o.status) >= rank('submitted'))
  const notDone = real.filter((o) => rank(o.status) < rank('submitted'))

  return {
    total,
    excludedSamples: all.length - total,
    funnel,
    fitBuckets,
    categories,
    avgFit: { submittedPlus: avg(done.map((o) => o.fit_score)), notSubmitted: avg(notDone.map((o) => o.fit_score)) },
    lowSample: done.length < 5,
  }
}
