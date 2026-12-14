import { STATUSES, type Opportunity } from '@/lib/types'
import { canonicalizeUrl } from '@/lib/url'

/**
 * The same opportunity is often published at several addresses (the organiser, an aggregator, a
 * partner site), so web addresses alone cannot detect duplicates. This compares titles as well,
 * with two safeguards:
 *   - different editions are different: "Indaba 2026" is not "Indaba 2027"
 *   - different calls are different: "call for papers" is not "call for reviewers"
 */
export type Dedupable = { title: string; apply_url: string }

const STOP = new Set([
  'the', 'of', 'for', 'and', 'to', 'in', 'a', 'an', 'on', 'at', 'by', 'with', 'from', 'is', 'are',
  'call', 'calls', 'applications', 'application', 'apply', 'open', 'now', 'fully', 'funded', 'new', 'programme', 'program',
])

export function titleTokens(title: string): string[] {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !STOP.has(t))
}

const years = (tokens: string[]) => new Set(tokens.filter((t) => /^20\d{2}$/.test(t)))
const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x))

function jaccard(a: string[], b: string[]) {
  const sa = new Set(a)
  const sb = new Set(b)
  if (sa.size === 0 || sb.size === 0) return 0
  let inter = 0
  for (const x of sa) if (sb.has(x)) inter++
  return inter / (sa.size + sb.size - inter)
}

/** One title is the other plus a short subtitle. Needs 5+ distinctive words, so short names never match this way. */
function addsOnlyAFewWords(a: string[], b: string[]) {
  const [small, large] = new Set(a).size <= new Set(b).size ? [new Set(a), new Set(b)] : [new Set(b), new Set(a)]
  return small.size >= 5 && [...small].every((t) => large.has(t)) && large.size - small.size <= 3
}

export function isDuplicate(a: Dedupable, b: Dedupable): boolean {
  const ta = titleTokens(a.title)
  const tb = titleTokens(b.title)
  const ya = years(ta)
  const yb = years(tb)
  if (ya.size > 0 && yb.size > 0 && !sameSet(ya, yb)) return false // a different edition
  const sim = jaccard(ta, tb)
  const sameLink = canonicalizeUrl(a.apply_url) === canonicalizeUrl(b.apply_url)
  return sim >= 0.85 || (sameLink && sim >= 0.5) || addsOnlyAFewWords(ta, tb)
}

/** Drops candidates that duplicate something already saved, or an earlier/better candidate in the same batch. */
export function dropDuplicates<T extends Dedupable & { fit_score?: number }>(candidates: T[], existing: Dedupable[]) {
  const kept: T[] = []
  let dropped = 0
  for (const c of candidates) {
    if (existing.some((e) => isDuplicate(c, e))) { dropped++; continue }
    const i = kept.findIndex((k) => isDuplicate(c, k))
    if (i === -1) { kept.push(c); continue }
    dropped++
    if ((c.fit_score ?? 0) > (kept[i].fit_score ?? 0)) kept[i] = c // keep the better-scored copy
  }
  return { kept, dropped }
}

/** Groups of two or more items that are the same opportunity. */
export function duplicateGroups<T extends Dedupable>(items: T[]): T[][] {
  const groups: T[][] = []
  for (const item of items) {
    const g = groups.find((grp) => grp.some((x) => isDuplicate(item, x)))
    if (g) g.push(item)
    else groups.push([item])
  }
  return groups.filter((g) => g.length > 1)
}

type Keepable = Pick<Opportunity, 'status' | 'saved' | 'fit_score' | 'discovered_at' | 'tailored_pitch' | 'checked_requirements'>

/** Which copy to keep: the one you have worked on most, then the best-scored, then the oldest. */
export function pickKeeper<T extends Keepable>(group: T[]): T {
  const progress = (o: T) => STATUSES.indexOf(o.status)
  const touched = (o: T) => (o.checked_requirements?.length ?? 0) + (o.tailored_pitch ? 1 : 0)
  return [...group].sort(
    (a, b) =>
      progress(b) - progress(a) ||
      Number(b.saved) - Number(a.saved) ||
      touched(b) - touched(a) ||
      b.fit_score - a.fit_score ||
      new Date(a.discovered_at).getTime() - new Date(b.discovered_at).getTime(),
  )[0]
}

type Cleanable = Dedupable & Keepable & { id: string; source: string }

/**
 * What a cleanup would do. Demo rows are never touched. In each group the copy you worked on most
 * survives; if any copy was starred, the survivor is starred too.
 */
export function planCleanup<T extends Cleanable>(items: T[]) {
  const groups = duplicateGroups(items.filter((i) => i.source !== 'sample'))
  const deleteIds: string[] = []
  const starKeepers: string[] = []
  const details: { keep: string; removed: string[] }[] = []
  for (const group of groups) {
    const keeper = pickKeeper(group)
    const others = group.filter((g) => g.id !== keeper.id)
    deleteIds.push(...others.map((o) => o.id))
    if (!keeper.saved && others.some((o) => o.saved)) starKeepers.push(keeper.id)
    details.push({ keep: keeper.title, removed: others.map((o) => o.title) })
  }
  return { groups: groups.length, deleteIds, starKeepers, details }
}
