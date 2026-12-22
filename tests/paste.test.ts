import assert from 'node:assert/strict'
import Module from 'node:module'

type Ctx = { supabase: any; user: { id: string } | null }
let ctx: Ctx = { supabase: null, user: null }
const aiCalls: any[] = []
let aiMode: 'ok' | 'fail' = 'ok'
const AI_RESULT = { criteria: ['  Innovation (30%) ', 'Impact (40%)', ''], tracks: ['Agritech'], rules: ['Public repo required'], team_min: 0, team_max: 4 }

const load = (Module as any)._load
;(Module as any)._load = function (request: string, ...rest: any[]) {
  if (request === 'server-only') return {}
  if (request === '@/lib/session') return { getSessionContext: async () => ctx, unauthorized: () => Response.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (request === '@/lib/gemini') return { extractPrepInfo: async (p: any) => { aiCalls.push(p); if (aiMode === 'fail') throw new Error('model overloaded'); return AI_RESULT } }
  return load.call(this, request, ...rest)
}

const OPP = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const db = (rows: any[]) => ({
  from: () => {
    const f: ((r: any) => boolean)[] = []
    const b: any = { select: () => b, eq: (c: string, v: any) => { f.push((r) => r[c] === v); return b }, maybeSingle: async () => ({ data: rows.find((r) => f.every((x) => x(r))) ?? null, error: null }) }
    return b
  },
})
const world = () => { ctx = { user: { id: 'u1' }, supabase: db([{ id: OPP, user_id: 'u1', title: 'Zindi Jenga AI Challenge' }, { id: OTHER, user_id: 'u2', title: 'Not yours' }]) } }
const test = async (name: string, fn: () => Promise<void>) => { aiCalls.length = 0; aiMode = 'ok'; world(); await fn(); console.log('ok  ', name) }

;(async () => {
  const { POST } = await import('../app/api/opportunities/[id]/prep/paste/route')
  const call = (id: string, body: unknown, raw = false) =>
    POST(new Request('https://nuri.test/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: raw ? (body as string) : JSON.stringify(body) }), { params: Promise.resolve({ id }) })
  const RULES = 'Judging criteria: Innovation 30%, Impact 40%, Technical depth 30%. Teams of up to 4. A public GitHub repo is required.'

  await test('pasted rules become cleaned criteria, tracks, rules and team size', async () => {
    const res = await call(OPP, { text: `   ${RULES}   ` })
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { criteria: ['Innovation (30%)', 'Impact (40%)'], tracks: ['Agritech'], rules: ['Public repo required'], team_min: null, team_max: 4 })
    assert.equal(aiCalls.length, 1)
    assert.equal(aiCalls[0].pageMarkdown, RULES, 'the AI sees exactly what you pasted, trimmed')
    assert.equal(aiCalls[0].title, 'Zindi Jenga AI Challenge')
  })

  await test('not signed in is refused before anything else happens', async () => {
    ctx = { user: null, supabase: null }
    assert.equal((await call(OPP, { text: RULES })).status, 401)
    assert.equal(aiCalls.length, 0)
  })

  await test('a bad id, bad body, too little or too much text is refused with a helpful reason, without calling the AI', async () => {
    assert.equal((await call('not-a-uuid', { text: RULES })).status, 400)
    for (const body of [null, {}, { text: 42 }, { text: '' }, { text: 'too short' }, { text: 'x'.repeat(40_001) }]) {
      const res = await call(OPP, body)
      assert.equal(res.status, 400, JSON.stringify(body)?.slice(0, 40))
      assert.ok(((await res.json()) as { error: string }).error.length > 5)
    }
    assert.match(((await (await call(OPP, { text: 'short' })).json()) as { error: string }).error, /at least 30/)
    assert.match(((await (await call(OPP, { text: 'x'.repeat(40_001) })).json()) as { error: string }).error, /too long/)
    assert.equal((await call(OPP, 'not json', true)).status, 400)
    assert.equal(aiCalls.length, 0)
  })

  await test('someone else\'s opportunity, or one that does not exist, is a 404 and never reaches the AI', async () => {
    assert.equal((await call(OTHER, { text: RULES })).status, 404)
    assert.equal((await call('00000000-0000-4000-8000-0000000000ff', { text: RULES })).status, 404)
    assert.equal(aiCalls.length, 0)
  })

  await test('an AI failure gives a calm message and leaks no internals', async () => {
    aiMode = 'fail'
    const res = await call(OPP, { text: RULES })
    assert.equal(res.status, 502)
    const msg = ((await res.json()) as { error: string }).error
    assert.match(msg, /try again/i)
    assert.ok(!msg.includes('overloaded'))
  })
})().catch((e) => { console.error('FAIL', e); process.exit(1) })
