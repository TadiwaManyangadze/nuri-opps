export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const LINKEDIN_RE = /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/(in|company)\/[A-Za-z0-9\-_%]{2,100}\/?$/

export function makeSlug(name: string | null | undefined) {
  const base = (name ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
  const suffix = Math.random().toString(36).slice(2, 8)
  return base ? `${base}-${suffix}` : `builder-${suffix}`
}

export function isValidSlug(slug: string) {
  return slug.length >= 3 && slug.length <= 40 && SLUG_RE.test(slug)
}
