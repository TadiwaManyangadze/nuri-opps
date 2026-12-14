export const THEME_KEY = 'nuri-theme'

export const THEMES = [
  { id: 'light', label: 'Daylight', hint: 'Light, neutral', swatch: ['#f7f7f4', '#0f6b4f'] },
  { id: 'dark', label: 'Graphite', hint: 'Dark, low glare', swatch: ['#0f1113', '#34d399'] },
  { id: 'sand', label: 'Sand', hint: 'Warm paper', swatch: ['#f3eee4', '#a63d1c'] },
] as const

export type ThemeId = (typeof THEMES)[number]['id']
export const DEFAULT_THEME: ThemeId = 'light'
export const isDarkTheme = (id: ThemeId) => id === 'dark'

/** Saved themes from earlier designs map onto the closest new one. */
export function normalizeTheme(value: string | null | undefined): ThemeId {
  if (value === 'light' || value === 'dark' || value === 'sand') return value
  if (value === 'aurora' || value === 'midnight') return 'dark'
  return DEFAULT_THEME
}

export function applyTheme(id: ThemeId) {
  const root = document.documentElement
  root.dataset.theme = id
  root.classList.toggle('dark', isDarkTheme(id))
  root.style.colorScheme = isDarkTheme(id) ? 'dark' : 'light'
}

/** Inline script that runs before first paint, so a saved theme never flashes the default. */
export const THEME_SCRIPT = `try{var v=localStorage.getItem('${THEME_KEY}');var t=(v==='light'||v==='dark'||v==='sand')?v:(v==='aurora'||v==='midnight')?'dark':'light';var d=document.documentElement;d.dataset.theme=t;d.classList.toggle('dark',t==='dark');d.style.colorScheme=t==='dark'?'dark':'light'}catch(e){}`
