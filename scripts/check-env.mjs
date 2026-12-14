// Run with: pnpm doctor
// Checks .env.local so you find missing keys before the app does.
import { existsSync, readFileSync } from 'node:fs'

const file = '.env.local'
if (!existsSync(file)) {
  console.error('✗ .env.local not found. Run:  cp .env.example .env.local   then fill it in.')
  process.exit(1)
}

const env = {}
for (const line of readFileSync(file, 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
  if (m && !line.trim().startsWith('#')) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
}

const groups = [
  { title: 'Required to run', vars: ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'] },
  { title: 'Required for live scans', vars: ['SUPABASE_SERVICE_ROLE_KEY'] },
  { title: 'Required for the daily cron and public builder card', vars: ['CRON_SECRET', 'SUPABASE_SERVICE_ROLE_KEY'] },
  { title: 'Optional: Telegram reminders and weekly briefing', vars: ['TELEGRAM_BOT_TOKEN'] },
]

const missing = (k) => !env[k] || /^your-|YOUR-/.test(env[k])
let bad = 0
const counted = new Set()
for (const g of groups) {
  console.log(`\n${g.title}`)
  for (const v of g.vars) {
    const isMissing = missing(v)
    const optional = g.title.startsWith('Optional')
    if (isMissing && !optional && !counted.has(v)) { bad++; counted.add(v) }
    console.log(`  ${isMissing ? (optional ? '○' : '✗') : '✓'} ${v}${isMissing ? (optional ? '  (not set)' : '  MISSING') : ''}`)
  }
}
console.log('\nAI: pitches, copilot, CV import, scoring (set at least one)')
const hasGoogleAi = !missing('GOOGLE_GENERATIVE_AI_API_KEY')
const hasGateway = !missing('AI_GATEWAY_API_KEY')
console.log(`  ${hasGoogleAi ? '✓' : '○'} GOOGLE_GENERATIVE_AI_API_KEY${hasGoogleAi ? '' : '  (not set)'}`)
console.log(`  ${hasGateway ? '✓' : '○'} AI_GATEWAY_API_KEY${hasGateway ? '' : '  (not set)'}`)
if (!hasGoogleAi && !hasGateway) { console.log('  ✗ No AI key: scans, pitches and the copilot will not work'); bad++ }

console.log('\nSearch (set at least one)')
const hasSerper = !missing('SERPER_API_KEY')
const hasTavily = !missing('TAVILY_API_KEY')
console.log(`  ${hasSerper ? '✓' : '○'} SERPER_API_KEY${hasSerper ? '' : '  (not set)'}`)
console.log(`  ${hasTavily ? '✓' : '○'} TAVILY_API_KEY${hasTavily ? '' : '  (not set)'}`)
if (!hasSerper && !hasTavily) { console.log('  ✗ No search key: live scans will not work yet'); bad++ }

if (env.SUPABASE_SERVICE_ROLE_KEY && env.NEXT_PUBLIC_SUPABASE_ANON_KEY && env.SUPABASE_SERVICE_ROLE_KEY === env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
  console.log('\n✗ SUPABASE_SERVICE_ROLE_KEY equals the anon key. Copy the *service_role* key instead.')
  bad++
}
console.log(bad ? `\n${bad} problem(s) to fix.` : '\nAll set. Run: pnpm dev')
process.exit(bad ? 1 : 0)
