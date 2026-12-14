import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// WCAG 2.x contrast for every theme in app/globals.css (UI UX Pro Max checklist: text 4.5:1).
const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8')

type RGBA = [number, number, number, number]
function parse(v: string): RGBA {
  v = v.trim()
  let m = v.match(/^#([0-9a-f]{6})$/i)
  if (m) { const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1] }
  m = v.match(/^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)(?:\s*\/\s*([\d.]+))?\s*\)$/i)
  if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]]
  throw new Error(`Unparseable colour: ${v}`)
}
const over = (top: RGBA, bottom: RGBA): RGBA => {
  const a = top[3]
  return [0, 1, 2].map((i) => Math.round(top[i] * a + bottom[i] * (1 - a))).concat(1) as RGBA
}
const lum = ([r, g, b]: RGBA) => {
  const f = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
const ratio = (a: RGBA, b: RGBA) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }

function tokens(selector: RegExp) {
  const block = css.match(new RegExp(selector.source + '\\s*\\{([^}]*)\\}'))
  assert.ok(block, `theme block not found: ${selector}`)
  const out: Record<string, string> = {}
  for (const m of block![1].matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) out[m[1]] = m[2]
  return out
}

const themes = {
  light: tokens(/:root,\s*:root\[data-theme='light'\]/),
  dark: tokens(/:root\[data-theme='dark'\]/),
  sand: tokens(/:root\[data-theme='sand'\]/),
}

let failures = 0
for (const [name, t] of Object.entries(themes)) {
  const c = (k: string) => parse(t[k])
  const bg = c('background')
  const card = over(c('card'), bg)       // translucent cards are composited over the page
  const secondary = over(c('secondary'), card)
  const sidebar = c('sidebar')
  const sidebarActive = over(c('sidebar-accent'), sidebar)
  const accent = over(c('accent'), card)
  const pairs: [string, RGBA, RGBA, number][] = [
    ['text on page', c('foreground'), bg, 4.5],
    ['text on card', c('card-foreground'), card, 4.5],
    ['muted text on page', c('muted-foreground'), bg, 4.5],
    ['muted text on card', c('muted-foreground'), card, 4.5],
    ['muted text on secondary (segmented controls, chips)', c('muted-foreground'), secondary, 4.5],
    ['muted text on hover surface', c('muted-foreground'), accent, 4.5],
    ['text on sidebar', c('sidebar-foreground'), sidebar, 4.5],
    ['muted text on sidebar (inactive nav)', c('muted-foreground'), sidebar, 4.5],
    ['text on active nav item', c('sidebar-accent-foreground'), sidebarActive, 4.5],
    ['muted text on active nav item (counts)', c('muted-foreground'), sidebarActive, 4.5],
    ['primary text on page', c('primary'), bg, 4.5],
    ['primary text on card', c('primary'), card, 4.5],
    ['button label on primary', c('primary-foreground'), c('primary'), 4.5],
    ['avatar initials on primary', c('primary-foreground'), c('primary'), 4.5],
    ['urgent text on card', c('urgent'), card, 4.5],
    ['urgent text on page', c('urgent'), bg, 4.5],
    ['error text on card', c('destructive'), card, 4.5],
    ['hackathon label on card', c('hackathon'), card, 4.5],
    ['certification label on card', c('certification'), card, 4.5],
    ['research label on card', c('research'), card, 4.5],
    ['popover text', c('popover-foreground'), c('popover'), 4.5],
    ['muted text in menus', c('muted-foreground'), c('popover'), 4.5],
    ['focus ring vs page (UI, 3:1)', c('ring'), bg, 3],
    ['input border vs card (UI, 1.3:1 hairline minimum)', c('input'), card, 1.3],
  ]
  for (const [label, fg, back, min] of pairs) {
    const r = ratio(fg, back)
    if (r < min) { failures++; console.error(`FAIL ${name}: ${label} = ${r.toFixed(2)} (needs ${min})`) }
  }
  console.log(`ok   ${name}: ${pairs.length} contrast pairs checked`)
}
assert.equal(failures, 0, `${failures} contrast failure(s)`)
