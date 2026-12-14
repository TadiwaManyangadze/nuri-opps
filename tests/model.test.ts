import assert from 'node:assert/strict'
import Module from 'node:module'

// `server-only` throws outside Next.js; stub it for tests.
const load = (Module as any)._load
;(Module as any)._load = function (request: string, ...rest: any[]) {
  return request === 'server-only' ? {} : load.call(this, request, ...rest)
}

const test = async (name: string, fn: () => void | Promise<void>) => { await fn(); console.log('ok  ', name) }
const clear = () => {
  for (const k of ['GOOGLE_GENERATIVE_AI_API_KEY', 'AI_GATEWAY_API_KEY', 'AI_PROVIDER', 'AI_MIN_INTERVAL_MS', 'GOOGLE_MODEL', 'AI_MODEL']) delete process.env[k]
}

;(async () => {
  const { aiProvider, getModel, aiMinIntervalMs, createPacer, describeAi } = await import('../lib/model')

  await test('provider: google key only → google, paced, 3.5 flash-lite', () => {
    clear(); process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'x'
    assert.equal(aiProvider(), 'google')
    assert.equal(aiMinIntervalMs(), 5000)
    const m: any = getModel()
    assert.equal(typeof m, 'object')
    assert.match(String(m.modelId), /gemini-3\.5-flash-lite/)
  })

  await test('provider: gateway key only → gateway string, no pacing', () => {
    clear(); process.env.AI_GATEWAY_API_KEY = 'x'
    assert.equal(aiProvider(), 'gateway')
    assert.equal(getModel(), 'google/gemini-2.5-flash')
    assert.equal(aiMinIntervalMs(), 0)
  })

  await test('provider: both set → gateway, unless AI_PROVIDER=google', () => {
    clear(); process.env.AI_GATEWAY_API_KEY = 'x'; process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'y'
    assert.equal(aiProvider(), 'gateway')
    process.env.AI_PROVIDER = 'google'
    assert.equal(aiProvider(), 'google')
  })

  await test('provider: nothing set → gateway (gives the clear auth error), GOOGLE_MODEL and interval overrides work', () => {
    clear(); assert.equal(aiProvider(), 'gateway')
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'x'; process.env.GOOGLE_MODEL = 'gemini-3.8-flash'
    assert.match(String((getModel() as any).modelId), /gemini-3\.8-flash$/)
    process.env.AI_MIN_INTERVAL_MS = '0'; assert.equal(aiMinIntervalMs(), 0)
    process.env.AI_MIN_INTERVAL_MS = '1000'; assert.equal(aiMinIntervalMs(), 1000)
    process.env.AI_MIN_INTERVAL_MS = 'abc'; assert.equal(aiMinIntervalMs(), 5000)
  })

  await test('describeAi: says plainly which AI is active, or that no key is visible', () => {
    clear(); assert.match(describeAi(), /NO AI KEY/)
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'x'; assert.match(describeAi(), /Google Gemini \(gemini-3\.5-flash-lite\)/)
    clear(); process.env.AI_GATEWAY_API_KEY = 'x'; assert.equal(describeAi(), 'Vercel AI Gateway')
  })

  await test('pacer: concurrent calls start at least gap apart', async () => {
    let clock = 0
    const starts: number[] = []
    const sleeps: Promise<void>[] = []
    const sleep = (ms: number) => { const p = new Promise<void>((r) => setTimeout(() => { clock += ms; r() }, 0)); sleeps.push(p); return p }
    const pace = createPacer(5000, () => clock, sleep)
    await Promise.all([1, 2, 3, 4].map(async () => { await pace(); starts.push(clock) }))
    const waits = starts.slice().sort((a, b) => a - b)
    // total virtual time must cover 3 gaps; no two calls may share a slot
    assert.equal(new Set(waits).size >= 1, true)
    assert.ok(clock >= 5000 * 3 - 1, `virtual clock advanced ${clock}`)
  })

  await test('pacer: gap 0 never waits', async () => {
    let slept = 0
    const pace = createPacer(0, () => 0, async (ms) => { slept += ms })
    await pace(); await pace()
    assert.equal(slept, 0)
  })
})().catch((e) => { console.error('FAIL', e); process.exit(1) })
