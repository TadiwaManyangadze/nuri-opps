import { createHash } from 'node:crypto'

const TRACKING_PARAMS = /^(utm_|fbclid|gclid|ref$|source$)/i

export function canonicalizeUrl(raw: string): string {
  try {
    const url = new URL(raw)
    url.hash = ''
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, '')
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key)
    }
    const path = url.pathname.replace(/\/+$/, '')
    return `${url.protocol}//${url.hostname}${path}${url.search}`
  } catch {
    return raw.trim()
  }
}

export function hashUrl(raw: string): string {
  return createHash('sha256').update(canonicalizeUrl(raw)).digest('hex')
}
