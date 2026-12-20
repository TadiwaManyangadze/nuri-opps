import assert from 'node:assert/strict'
import Module from 'node:module'

const sent: { chat: string; html: string; kb: any }[] = []
let webhookConnected = true
let adminDb: any = null
const load = (Module as any)._load
;(Module as any)._load = function (request: string, ...rest: any[]) {
  if (request === 'server-only') return {}
  if (request === '@/lib/session') return { OPPORTUNITY_COLUMNS: '' }
  if (request === '@/lib/supabase/admin') return { createAdminClient: () => adminDb }
  if (request === '@/lib/telegram') {
    const real = load.call(this, request, ...rest)
    return { ...real, isTelegramConfigured: () => true, isWebhookConnected: async () => webhookConnected, sendTelegramMessage: async (chat: string, html: string, kb: any) => { sent.push({ chat, html, kb }) } }
  }
  return load.call(this, request, ...rest)
}

type Row = Record<string, any>
function fakeDb(tables: Record<string, Row[]>, opts: { failUpdate?: boolean } = {}) {
  const writes: { table: string; patch: Row }[] = []
  const from = (name: string) => {
    const f: ((r: Row) => boolean)[] = []
    let action = 'select', patch: Row = {}
    const run = () => {
      const rows = tables[name] ?? []
      const match = (r: Row) => f.every((x) => x(r))
      if (action === 'update') {
        if (opts.failUpdate) return { data: null, error: { message: 'boom' } }
        rows.filter(match).forEach((r) => Object.assign(r, patch)); writes.push({ table: name, patch }); return { data: null, error: null }
      }
      return { data: rows.filter(match), error: null }
    }
    const b: any = {
      select: () => b, limit: () => b,
      update: (p: Row) => { action = 'update'; patch = p; return b },
      eq: (c: string, v: any) => { f.push((r) => r[c] === v); return b },
      neq: (c: string, v: any) => { f.push((r) => r[c] !== v); return b },
      not: (c: string, op: string, v: any) => { f.push((r) => (op === 'is' ? r[c] !== v : !String(v).replace(/[()]/g, '').split(',').includes(r[c]))); return b },
      maybeSingle: () => Promise.resolve({ ...run(), data: (run().data as Row[] | null)?.[0] ?? null }),
      then: (res: any, rej: any) => Promise.resolve(run()).then(res, rej),
    }
    return b
  }
  return { client: { from } as any, writes }
}

const NOW = Date.parse('2026-12-12T08:00:00Z')
const U1 = 'user-1', U2 = 'user-2'
const OPP = '00000000-0000-4000-8000-000000000001'
const OTHERS = '00000000-0000-4000-8000-000000000002'
const base = { version: 1, idea: '', criteria: [], tracks: [], rules: [], team: [], team_size: { min: null, max: null }, links: { repo: '', demo: '', video: '', slides: '', submission: '' }, notes: '', researched_at: null, review: null, winners: null }
const mkPrep = () => ({ ...base, tasks: [
  { id: 'team', title: 'Lock your team', due: '2026-12-10', done: false, auto: true },
  { id: 'idea', title: 'Choose one idea', due: '2026-12-12', done: false, auto: true },
] })
const kb = () => ({ inline_keyboard: [
  [{ text: '✓ Lock your team', callback_data: `d|${OPP}|team` }, { text: '+1 day', callback_data: `s|${OPP}|team` }],
  [{ text: '✓ Choose one idea', callback_data: `d|${OPP}|idea` }, { text: '+1 day', callback_data: `s|${OPP}|idea` }],
] })
const tap = (data: string, chat = 777) => ({ callback_query: { id: 'cb1', data, message: { message_id: 55, chat: { id: chat }, reply_markup: kb() } } })

const world = (over: { failUpdate?: boolean } = {}) => fakeDb({
  profiles: [{ id: U1, telegram_chat_id: '777', telegram_enabled: true }, { id: U2, telegram_chat_id: '888', telegram_enabled: true }],
  opportunities: [{ id: OPP, user_id: U1, title: 'Zindi', prep: mkPrep() }, { id: OTHERS, user_id: U2, title: 'Not yours', prep: mkPrep() }],
}, over)
function recorder() {
  const answers: string[] = [], keyboards: any[] = []
  return { answers, keyboards, tg: { answer: async (_id: string, t: string) => { answers.push(t) }, setKeyboard: async (_c: string, _m: number, k: any) => { keyboards.push(k) } } }
}
const test = async (name: string, fn: () => Promise<void>) => { sent.length = 0; await fn(); console.log('ok  ', name) }

;(async () => {
  const { handleTelegramUpdate } = await import('../lib/telegram-actions')
  const { webhookSecret, secretsMatch } = await import('../lib/telegram')
  const { sendPrepDigest } = await import('../lib/reminders')
  const stepOf = (w: ReturnType<typeof world>, id = OPP) => w.client.from('opportunities')

  await test('tapping Done marks only that step, saves it, answers, and removes that step\'s buttons', async () => {
    const w = world(); const r = recorder()
    const out = await handleTelegramUpdate({ update: tap(`d|${OPP}|team`), db: w.client, tg: r.tg, now: NOW })
    assert.equal(out, 'done')
    assert.equal(w.writes.length, 1)
    const saved = w.writes[0].patch.prep.tasks
    assert.deepEqual(saved.map((t: any) => [t.id, t.done]), [['team', true], ['idea', false]])
    assert.deepEqual(r.answers, ['Marked done ✓'])
    assert.equal(r.keyboards[0].inline_keyboard.length, 1)
    assert.ok(!JSON.stringify(r.keyboards[0]).includes('|team'))
  })

  await test('+1 day moves a late step to tomorrow without completing it', async () => {
    const w = world(); const r = recorder()
    assert.equal(await handleTelegramUpdate({ update: tap(`s|${OPP}|team`), db: w.client, tg: r.tg, now: NOW }), 'snoozed')
    const t = w.writes[0].patch.prep.tasks.find((x: any) => x.id === 'team')
    assert.deepEqual([t.due, t.done], ['2026-12-13', false])
    assert.deepEqual(r.answers, ['Moved to 2026-12-13'])
  })

  await test('tapping twice is harmless: the second tap says "Already done" and writes nothing', async () => {
    const w = world(); const r = recorder()
    await handleTelegramUpdate({ update: tap(`d|${OPP}|team`), db: w.client, tg: r.tg, now: NOW })
    const out = await handleTelegramUpdate({ update: tap(`d|${OPP}|team`), db: w.client, tg: r.tg, now: NOW })
    assert.equal(out, 'already')
    assert.equal(w.writes.length, 1)
    assert.equal(r.answers.at(-1), 'Already done')
  })

  await test('a chat that is not linked to an account can change nothing', async () => {
    const w = world(); const r = recorder()
    assert.equal(await handleTelegramUpdate({ update: tap(`d|${OPP}|team`, 999), db: w.client, tg: r.tg, now: NOW }), 'not-linked')
    assert.equal(w.writes.length, 0)
    assert.match(r.answers[0], /not linked/)
  })

  await test('a linked user cannot touch someone else\'s room, even with the right ids', async () => {
    const w = world(); const r = recorder()
    // chat 888 belongs to user 2, but the button names user 1's opportunity
    assert.equal(await handleTelegramUpdate({ update: tap(`d|${OPP}|team`, 888), db: w.client, tg: r.tg, now: NOW }), 'no-room')
    assert.equal(w.writes.length, 0)
    // and chat 777 (user 1) cannot reach user 2's room
    assert.equal(await handleTelegramUpdate({ update: tap(`d|${OTHERS}|team`, 777), db: w.client, tg: r.tg, now: NOW }), 'no-room')
    assert.equal(w.writes.length, 0)
  })

  await test('a profile with Telegram switched off is ignored', async () => {
    const w = fakeDb({ profiles: [{ id: U1, telegram_chat_id: '777', telegram_enabled: false }], opportunities: [{ id: OPP, user_id: U1, prep: mkPrep() }] }); const r = recorder()
    assert.equal(await handleTelegramUpdate({ update: tap(`d|${OPP}|team`), db: w.client, tg: r.tg, now: NOW }), 'not-linked')
    assert.equal(w.writes.length, 0)
  })

  await test('garbage button data, other update types and malformed bodies are ignored safely', async () => {
    const w = world(); const r = recorder()
    assert.equal(await handleTelegramUpdate({ update: tap('drop table'), db: w.client, tg: r.tg, now: NOW }), 'unknown-button')
    assert.equal(await handleTelegramUpdate({ update: { message: { text: 'hi' } }, db: w.client, tg: r.tg, now: NOW }), 'ignored')
    for (const junk of [null, 'x', 42, [], { callback_query: 5 }, { callback_query: { id: 1 } }]) {
      assert.equal(await handleTelegramUpdate({ update: junk, db: w.client, tg: r.tg, now: NOW }), 'ignored')
    }
    assert.equal(w.writes.length, 0)
  })

  await test('a database failure is reported to the user and never half-applied', async () => {
    const w = world({ failUpdate: true }); const r = recorder()
    assert.equal(await handleTelegramUpdate({ update: tap(`d|${OPP}|team`), db: w.client, tg: r.tg, now: NOW }), 'error')
    assert.match(r.answers.at(-1)!, /Something went wrong/)
    assert.equal(r.keyboards.length, 0, 'the buttons stay so you can try again')
  })

  await test('the webhook secret is stable, secret-specific, and compared safely', async () => {
    const a = webhookSecret('cron-secret-one'), b = webhookSecret('cron-secret-two')
    assert.equal(a, webhookSecret('cron-secret-one'))
    assert.notEqual(a, b)
    assert.match(a, /^[0-9a-f]{64}$/)
    assert.ok(!a.includes('cron-secret-one'))
    assert.equal(secretsMatch(a, a), true)
    assert.equal(secretsMatch(b, a), false)
    assert.equal(secretsMatch('', a), false)
    assert.equal(secretsMatch(a.slice(0, 10), a), false)
  })

  /* ---------------------------------------------------------------- the morning message */
  const dueRoom = (id: string, over: Row = {}) => ({ id, user_id: U1, title: `Room ${id.slice(-1)}`, deadline: new Date(NOW + 4 * 86_400_000).toISOString(), status: 'shortlisted', source: 'manual', prep: mkPrep(), ...over })
  const profile: any = { id: U1, telegram_enabled: true, telegram_chat_id: '777' }
  const realNow = Date.now
  Date.now = () => NOW

  await test('morning digest: lists due steps with buttons when Telegram is connected', async () => {
    webhookConnected = true
    const w = fakeDb({ opportunities: [dueRoom(OPP)] })
    const r = await sendPrepDigest(w.client, profile)
    assert.deepEqual(r, { sent: 2, buttons: true })
    assert.equal(sent.length, 1)
    assert.match(sent[0].html, /Prep for today/)
    assert.match(sent[0].html, /Overdue 2d: Lock your team/)
    assert.equal(sent[0].kb.inline_keyboard.length, 2)
    assert.equal(sent[0].chat, '777')
  })

  await test('morning digest: without the webhook there are no dead buttons, and it says how to enable them', async () => {
    webhookConnected = false
    const r = await sendPrepDigest(fakeDb({ opportunities: [dueRoom(OPP)] }).client, profile)
    assert.equal(r.buttons, false)
    assert.equal(sent[0].kb, null)
    assert.match(sent[0].html, /Turn on action buttons/)
  })

  await test('morning digest: silent when nothing is due, and skips demo, finished and broken rooms', async () => {
    webhookConnected = true
    const calm = { ...mkPrep(), tasks: [{ id: 'later', title: 'Later', due: '2026-12-30', done: false, auto: true }] }
    const w = fakeDb({ opportunities: [
      dueRoom(OPP, { prep: calm }),
      dueRoom(OTHERS, { source: 'sample' }),
      dueRoom('00000000-0000-4000-8000-000000000003', { status: 'submitted' }),
      dueRoom('00000000-0000-4000-8000-000000000004', { prep: { nonsense: true } }),
    ] })
    assert.deepEqual(await sendPrepDigest(w.client, profile), { sent: 0, buttons: false })
    assert.equal(sent.length, 0)
    const forced = await sendPrepDigest(w.client, profile, { force: true })
    assert.equal(sent.length, 1, 'the "send it now" button always sends something')
    assert.match(sent[0].html, /coming up/)
    assert.equal(forced.sent, 1)
  })

  await test('morning digest: Telegram switched off means nothing is sent', async () => {
    const w = fakeDb({ opportunities: [dueRoom(OPP)] })
    assert.deepEqual(await sendPrepDigest(w.client, { ...profile, telegram_enabled: false }), { sent: 0, buttons: false })
    assert.deepEqual(await sendPrepDigest(w.client, { ...profile, telegram_chat_id: null }), { sent: 0, buttons: false })
    assert.equal(sent.length, 0)
  })
  Date.now = realNow

  /* ----------------------------------------------------------------- the public webhook route */
  const calls: { url: string; body: any }[] = []
  ;(globalThis as any).fetch = async (url: string, init: any) => { calls.push({ url, body: JSON.parse(init.body) }); return { ok: true, status: 200, json: async () => ({ ok: true }) } }
  process.env.TELEGRAM_BOT_TOKEN = 'test-token'; process.env.CRON_SECRET = 'cron-secret-for-tests'
  const { POST } = await import('../app/api/telegram/webhook/route')
  const good = webhookSecret('cron-secret-for-tests')
  const call = (headers: Record<string, string>, body: unknown) => POST(new Request('https://nuri.test/api/telegram/webhook', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }))

  await test('webhook route: no secret, or the wrong secret, is refused and changes nothing', async () => {
    const w = world(); adminDb = w.client; calls.length = 0
    assert.equal((await call({}, tap(`d|${OPP}|team`))).status, 401)
    assert.equal((await call({ 'x-telegram-bot-api-secret-token': 'guess' }, tap(`d|${OPP}|team`))).status, 401)
    assert.equal((await call({ 'x-telegram-bot-api-secret-token': webhookSecret('some-other-secret') }, tap(`d|${OPP}|team`))).status, 401)
    assert.equal(w.writes.length, 0)
    assert.equal(calls.length, 0, 'Telegram is not even contacted')
  })

  await test('webhook route: the right secret applies the tap, answers Telegram, and returns 200', async () => {
    const w = world(); adminDb = w.client; calls.length = 0
    const res = await call({ 'x-telegram-bot-api-secret-token': good }, tap(`d|${OPP}|idea`))
    assert.equal(res.status, 200)
    assert.equal(w.writes.length, 1)
    assert.ok(calls.some((c) => c.url.endsWith('/answerCallbackQuery') && c.body.text === 'Marked done ✓'))
    assert.ok(calls.some((c) => c.url.endsWith('/editMessageReplyMarkup')))
    assert.ok(calls.every((c) => c.url.startsWith('https://api.telegram.org/bottest-token/')))
  })

  await test('webhook route: a bad body with the right secret still returns 200 so Telegram does not retry forever', async () => {
    adminDb = world().client
    const res = await POST(new Request('https://nuri.test/api/telegram/webhook', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': good }, body: 'not json' }))
    assert.equal(res.status, 200)
  })

  await test('webhook route: switched off (no token or no CRON_SECRET) answers 503', async () => {
    const saved = process.env.CRON_SECRET; delete process.env.CRON_SECRET
    assert.equal((await call({ 'x-telegram-bot-api-secret-token': good }, tap(`d|${OPP}|team`))).status, 503)
    process.env.CRON_SECRET = saved
    const tok = process.env.TELEGRAM_BOT_TOKEN; delete process.env.TELEGRAM_BOT_TOKEN
    assert.equal((await call({ 'x-telegram-bot-api-secret-token': good }, tap(`d|${OPP}|team`))).status, 503)
    process.env.TELEGRAM_BOT_TOKEN = tok
  })
})().catch((e) => { console.error('FAIL', e); process.exit(1) })
