import assert from 'node:assert/strict'
import Module from 'node:module'

// ---- fakes -------------------------------------------------------------------------------
type Row = Record<string, any>
const calls = { pages: [] as string[] }
let judge: Record<string, Partial<Row>> = {}
let trustedResults: any[] = []
let searchImpl: () => Promise<any> = async () => ({ results: [], queries: [] })

const data = (over: Partial<Row>) => ({
  title: 'Opp', category: 'Hackathon', organizer: 'Org', location_mode: 'Remote', deadline: '2027-06-01T00:00:00Z',
  requirements: ['a'], prize_or_value: '', fit_score: 80, fit_reasoning: 'ok',
  fit_breakdown: { skills: 80, interests: 80, eligibility: 80, skills_note: '', interests_note: '', eligibility_note: '' },
  tailored_pitch: 'pitch', apply_url: 'https://apply.test', is_relevant: true, is_expired: false, ...over,
})

const load = (Module as any)._load
;(Module as any)._load = function (request: string, ...rest: any[]) {
  if (request === 'server-only') return {}
  if (request === '@/lib/gemini') {
    return { extractOpportunity: async ({ url }: any) => data({ title: `T ${url}`, apply_url: url, ...(judge[url] ?? {}) }) }
  }
  if (request === '@/lib/sources') return { gatherTrustedCandidates: async () => ({ results: trustedResults, queries: [{ query: 'source: T', returned: trustedResults.length, error: null }] }) }
  if (request === '@/lib/scraper') {
    const real = load.call(this, request, ...rest)
    return { ...real, searchOpportunities: () => searchImpl(), fetchPageMarkdown: async (u: string) => { calls.pages.push(u); return `# page ${u}` } }
  }
  return load.call(this, request, ...rest)
}

function fakeDb(tables: Record<string, Row[] | undefined>) {
  const from = (name: string) => {
    const s: any = { filters: [] as ((r: Row) => boolean)[], action: 'select', payload: null, opts: {}, single: false }
    const run = () => {
      const t = tables[name]
      if (t === undefined) return { data: null, error: { message: `relation "${name}" does not exist` } }
      const match = (r: Row) => s.filters.every((f: any) => f(r))
      if (s.action === 'insert') { const row = { id: `${name}-${t.length + 1}`, ...s.payload }; t.push(row); return { data: s.single ? row : [row], error: null } }
      if (s.action === 'upsert') {
        const keys = String(s.opts.onConflict).split(',')
        const out: Row[] = []
        for (const p of s.payload as Row[]) {
          const i = t.findIndex((r) => keys.every((k) => r[k] === p[k]))
          if (i >= 0) { if (!s.opts.ignoreDuplicates) t[i] = { ...t[i], ...p } } else { const row = { id: `${name}-${t.length + 1}`, ...p }; t.push(row); out.push(row) }
        }
        return { data: out, error: null }
      }
      if (s.action === 'update') { t.filter(match).forEach((r) => Object.assign(r, s.payload)); return { data: null, error: null } }
      const rows = t.filter(match)
      return { data: s.single ? rows[0] ?? null : rows, error: null }
    }
    const b: any = {
      select: () => b,
      insert: (p: Row) => { s.action = 'insert'; s.payload = p; return b },
      upsert: (p: Row[], o: Row) => { s.action = 'upsert'; s.payload = p; s.opts = o; return b },
      update: (p: Row) => { s.action = 'update'; s.payload = p; return b },
      eq: (c: string, v: any) => { s.filters.push((r: Row) => r[c] === v); return b },
      gte: (c: string, v: any) => { s.filters.push((r: Row) => r[c] >= v); return b },
      single: () => { s.single = true; return b },
      then: (res: any, rej: any) => Promise.resolve(run()).then(res, rej),
    }
    return b
  }
  return { from } as any
}

const profile: any = { id: 'u1', skills: [], tech_stack: [], interests: [], telegram_enabled: false, telegram_chat_id: null }
const cand = (n: string, q = 'source: T') => ({ title: n, link: `https://s.test/${n}`, snippet: '', query: q })
const test = async (name: string, fn: () => Promise<void>) => { calls.pages = []; judge = {}; await fn(); console.log('ok  ', name) }

;(async () => {
  const { runScan } = await import('../lib/scan')

  await test('keeps relevant open pages, remembers rejected ones, and does not re-read them next time', async () => {
    const tables = { scan_logs: [], opportunities: [], scan_seen: [], profiles: [{ id: 'u1' }] } as any
    const db = fakeDb(tables)
    trustedResults = [cand('good'), cand('junk'), cand('closed')]
    searchImpl = async () => ({ results: [{ title: 'S', link: 'https://s.test/searched', snippet: '', query: 'web q' }], queries: [{ query: 'web q', returned: 1, error: null }] })
    judge = { 'https://s.test/junk': { is_relevant: false }, 'https://s.test/closed': { is_expired: true } }

    const first = await runScan({ supabase: db, profile, trigger: 'manual' })
    assert.equal(first.added, 2, 'good + searched are kept')
    assert.deepEqual(tables.scan_seen.map((r: Row) => `${r.url_hash.length}:${r.verdict}`).sort(), ['64:expired', '64:irrelevant'])
    assert.equal(calls.pages.length, 4)

    calls.pages = []
    trustedResults = [cand('good'), cand('junk'), cand('closed'), cand('brandnew')]
    const second = await runScan({ supabase: db, profile, trigger: 'manual' })
    assert.deepEqual(calls.pages, ['https://s.test/brandnew'], 'only the genuinely new page is read; kept, rejected and expired ones are skipped')
    assert.equal(second.added, 1)
    const log = tables.scan_logs.at(-1)
    assert.match(log.message, /1 new · 5 candidates · 4 already known · 1 pages read/)
  })

  await test('still works when the scan_seen table has not been created yet', async () => {
    const tables = { scan_logs: [], opportunities: [], scan_seen: undefined, profiles: [{ id: 'u1' }] } as any
    trustedResults = [cand('alpha'), cand('bravo')]
    searchImpl = async () => ({ results: [], queries: [] })
    const r = await runScan({ supabase: fakeDb(tables), profile, trigger: 'manual' })
    assert.equal(r.added, 2)
    assert.equal(tables.scan_logs[0].status, 'success')
  })

  await test('web search failing (e.g. no key) does not stop trusted sources, and is shown in Source health', async () => {
    const tables = { scan_logs: [], opportunities: [], scan_seen: [], profiles: [{ id: 'u1' }] } as any
    trustedResults = [cand('only')]
    searchImpl = async () => { throw new Error('No search key configured') }
    const r = await runScan({ supabase: fakeDb(tables), profile, trigger: 'manual' })
    assert.equal(r.added, 1)
    const stats = tables.scan_logs[0].query_stats
    assert.ok(stats.some((q: any) => q.query === 'web search' && /No search key/.test(q.error)))
  })

  await test('no trusted candidates and failing search → the search error is surfaced', async () => {
    const tables = { scan_logs: [], opportunities: [], scan_seen: [], profiles: [{ id: 'u1' }] } as any
    trustedResults = []
    searchImpl = async () => { throw new Error('No search key configured') }
    await assert.rejects(runScan({ supabase: fakeDb(tables), profile, trigger: 'manual' }), /No search key configured/)
    assert.equal(tables.scan_logs[0].status, 'error')
  })

  await test('the same opportunity found at several addresses is saved once, and not again on the next scan', async () => {
    const tables = { scan_logs: [], opportunities: [], scan_seen: [], profiles: [{ id: 'u1' }] } as any
    trustedResults = [cand('x1'), cand('x2'), cand('x3'), cand('other')]
    searchImpl = async () => ({ results: [], queries: [] })
    judge = {
      'https://s.test/x1': { title: 'Deep Learning Indaba 2027: Call for Papers', apply_url: 'https://indaba.test/a', fit_score: 70 },
      'https://s.test/x2': { title: 'Call for Papers: Deep Learning Indaba 2027', apply_url: 'https://ai4d.test/b', fit_score: 88 },
      'https://s.test/x3': { title: 'Call for Papers – Deep Learning Indaba 2027 (Research Showcase)', apply_url: 'https://news.test/c', fit_score: 60 },
      'https://s.test/other': { title: 'Zindi Jenga AI Challenge', apply_url: 'https://zindi.test/jenga' },
    }
    const db = fakeDb(tables)
    const first = await runScan({ supabase: db, profile, trigger: 'manual' })
    assert.equal(first.added, 2, 'one Indaba + one Zindi')
    const titles = tables.opportunities.map((r: Row) => r.title)
    assert.ok(titles.includes('Call for Papers: Deep Learning Indaba 2027'), 'the best-scored copy is kept')
    assert.match(tables.scan_logs[0].message, /2 duplicates skipped/)

    trustedResults = [cand('x4')]
    judge = { 'https://s.test/x4': { title: 'Deep Learning Indaba 2027 Call for Papers (AI4D)', apply_url: 'https://other.test/d' } }
    const second = await runScan({ supabase: db, profile, trigger: 'manual' })
    assert.equal(second.added, 0, 'already saved under another address')
  })

  await test('page budget is shared fairly: a small budget still reads from every source', async () => {
    const tables = { scan_logs: [], opportunities: [], scan_seen: [], profiles: [{ id: 'u1' }] } as any
    trustedResults = [cand('a1', 'source: A'), cand('a2', 'source: A'), cand('a3', 'source: A'), cand('b1', 'source: B'), cand('c1', 'source: C')]
    searchImpl = async () => ({ results: [], queries: [] })
    await runScan({ supabase: fakeDb(tables), profile, trigger: 'manual', maxPages: 3 })
    assert.deepEqual(calls.pages.sort(), ['https://s.test/a1', 'https://s.test/b1', 'https://s.test/c1'])
  })
})().catch((e) => { console.error('FAIL', e); process.exit(1) })
