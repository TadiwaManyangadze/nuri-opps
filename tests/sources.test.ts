import assert from 'node:assert/strict'
import Module from 'node:module'

const load = (Module as any)._load
;(Module as any)._load = function (request: string, ...rest: any[]) {
  return request === 'server-only' ? {} : load.call(this, request, ...rest)
}
const test = async (name: string, fn: () => void | Promise<void>) => { await fn(); console.log('ok  ', name) }

;(async () => {
  const S = await import('../lib/sources')
  const { isBlockedHost } = await import('../lib/scraper')

  const RSS = `<?xml version="1.0"?><rss><channel>
  <item><title><![CDATA[Mercedes-Benz beVisioneers Fellowship 2027 (Fully Funded)]]></title><link>https://www.opportunitiesforafricans.com/bevis-2027/</link><pubDate>Wed, 02 Dec 2026 08:00:00 +0000</pubDate><description><![CDATA[<p>Applications &amp; details for young innovators</p>]]></description></item>
  <item><title>Nursing bursary 2027</title><link>https://www.opportunitiesforafricans.com/nursing/</link><pubDate>Wed, 02 Dec 2026 08:00:00 +0000</pubDate></item>
  <item><title>Old Hackathon 2019</title><link>https://www.opportunitiesforafricans.com/old/</link><pubDate>Mon, 01 Jan 2019 08:00:00 +0000</pubDate></item>
  <item><title>No link here</title></item></channel></rss>`
  const ATOM = `<feed><entry><title>Zindi AI Challenge</title><link href="https://zindi.africa/competitions/x"/><updated>2026-12-01T10:00:00Z</updated><summary>Compete</summary></entry></feed>`

  await test('parseFeed: RSS with CDATA, entities, dates; skips items without a link', () => {
    const items = S.parseFeed(RSS)
    assert.equal(items.length, 3)
    assert.equal(items[0].title, 'Mercedes-Benz beVisioneers Fellowship 2027 (Fully Funded)')
    assert.equal(items[0].snippet, 'Applications & details for young innovators')
    assert.equal(typeof items[0].published, 'number')
  })

  await test('parseFeed: Atom entries with href links', () => {
    const items = S.parseFeed(ATOM)
    assert.equal(items.length, 1)
    assert.equal(items[0].link, 'https://zindi.africa/competitions/x')
  })

  await test('extractLinks: resolves relative links, handles markdown, dedupes', () => {
    const html = `<a href="/2027/call-for-papers/">Call for Papers</a><a href="/2027/call-for-papers/#top">dup</a><a href="mailto:a@b.c">mail</a><a href="https://xyz.devpost.com/">Hack</a>`
    const links = S.extractLinks(html, 'https://deeplearningindaba.com/2027/')
    assert.deepEqual(links.map((l) => l.link), ['https://deeplearningindaba.com/2027/call-for-papers/', 'https://xyz.devpost.com/'])
    const md = S.extractLinks('See [Call for Reviewers](https://deeplearningindaba.com/2027/call-for-reviewers/) now', 'https://deeplearningindaba.com/')
    assert.equal(md[0].title, 'Call for Reviewers')
  })

  await test('sameSite: subdomains count, lookalikes do not', () => {
    assert.ok(S.sameSite('https://xyz.devpost.com/a', 'https://devpost.com/hackathons'))
    assert.ok(S.sameSite('https://www.zindi.africa/x', 'https://zindi.africa'))
    assert.equal(S.sameSite('https://devpost.com.evil.io/x', 'https://devpost.com'), false)
  })

  await test('titleScore: profile terms and generic keywords rank; unrelated scores zero', () => {
    const terms = S.profileTerms({ skills: ['Machine Learning'], tech_stack: ['Python'], interests: ['agriculture'] })
    assert.ok(S.titleScore('AI for agriculture hackathon', terms) > S.titleScore('Fellowship for poets', terms))
    assert.equal(S.titleScore('Wedding photography tips', terms), 0)
    assert.ok(S.titleScore('Python workshop', terms) >= 5)
  })

  await test('isBlockedHost: social posts blocked, real sites allowed', () => {
    for (const u of ['https://x.com/a/status/1', 'https://www.facebook.com/p', 'https://www.linkedin.com/posts/x'.replace('linkedin', 'instagram')]) assert.ok(isBlockedHost(u), u)
    assert.equal(isBlockedHost('https://zindi.africa/competitions'), false)
    assert.equal(isBlockedHost('not a url'), true)
  })

  const profile = { skills: ['machine learning'], tech_stack: ['python'], interests: ['africa'] }
  const NOW = Date.parse('2026-12-12T00:00:00Z')
  const pages: Record<string, string> = {
    'https://feed.test/feed/': RSS,
    'https://list.test/2027/': `<a href="/2027/call-for-papers/">Call for Papers: research in Africa</a><a href="/2027/call-for-reviewers/">Call for reviewers (machine learning)</a><a href="/about">About our hackathon programme</a><a href="/login">Login to join the machine learning challenge</a><a href="/category/research">Research category archive</a><a href="/2027/">Home</a><a href="https://other.com/2027/x">Elsewhere</a><a href="/2027/logo.png">img</a>`,
  }
  const deps = {
    fetchText: async (u: string) => { if (!(u in pages)) throw new Error('HTTP 404'); return pages[u] },
    fetchMarkdown: async () => null,
    now: () => NOW,
  }

  await test('gather: ranks feed by profile fit, drops old + unrelated, listing filters junk/other sites, page always included', async () => {
    const { results, queries } = await S.gatherTrustedCandidates(profile, [
      { name: 'Feed', type: 'feed', url: 'https://feed.test/feed/' },
      { name: 'Indaba', type: 'listing', url: 'https://list.test/2027/', pathIncludes: '/2027/' },
      { name: 'Direct', type: 'page', url: 'https://direct.test/bevisioneers' },
      { name: 'Broken', type: 'feed', url: 'https://nope.test/feed/' },
    ], deps)
    const titles = results.map((r) => r.title)
    assert.ok(titles.includes('Mercedes-Benz beVisioneers Fellowship 2027 (Fully Funded)'))
    assert.ok(!titles.includes('Nursing bursary 2027'), 'unrelated item dropped')
    assert.ok(!titles.includes('Old Hackathon 2019'), 'item older than 90 days dropped')
    const listing = results.filter((r) => r.query === 'source: Indaba').map((r) => r.link)
    assert.deepEqual(listing.sort(), ['https://list.test/2027/call-for-papers/', 'https://list.test/2027/call-for-reviewers/'])
    assert.ok(results.some((r) => r.link === 'https://direct.test/bevisioneers'))
    const broken = queries.find((q) => q.query === 'source: Broken')!
    assert.equal(broken.error, 'HTTP 404')
    assert.equal(queries.length, 4, 'every source reports an outcome')
  })

  await test('gather: junk links (login, category, about, images) are removed even without pathIncludes', async () => {
    const page = `<a href="/competitions/ai-challenge-2027">AI machine learning challenge 2027</a>
      <a href="/login">Login to join the machine learning challenge</a>
      <a href="/category/hackathons">Hackathon category archive</a>
      <a href="/about">About our hackathon programme</a>
      <a href="/media/hackathon-banner.png">Hackathon banner machine learning</a>
      <a href="/tag/research?page=2">Research tag machine learning</a>`
    const d = { ...deps, fetchText: async () => page }
    const { results } = await S.gatherTrustedCandidates(profile, [{ name: 'NoPath', type: 'listing', url: 'https://nopath.test/' }], d)
    assert.deepEqual(results.map((r) => r.link), ['https://nopath.test/competitions/ai-challenge-2027'])
  })

  await test('gather: maxItems caps a source and duplicate links across sources are removed', async () => {
    const many = '<rss>' + Array.from({ length: 20 }, (_, i) => `<item><title>AI hackathon ${i}</title><link>https://feed.test/p${i}</link><pubDate>Wed, 02 Dec 2026 08:00:00 +0000</pubDate></item>`).join('') + '</rss>'
    const d = { ...deps, fetchText: async () => many }
    const { results } = await S.gatherTrustedCandidates(profile, [
      { name: 'A', type: 'feed', url: 'https://feed.test/a', maxItems: 3 },
      { name: 'B', type: 'feed', url: 'https://feed.test/b', maxItems: 5 },
    ], d)
    assert.equal(results.filter((r) => r.query === 'source: A').length, 3)
    assert.equal(new Set(results.map((r) => r.link)).size, results.length)
  })

  await test('config/sources.json is valid and includes the Indaba and beVisioneers', () => {
    assert.ok(S.SOURCES.length >= 5)
    for (const s of S.SOURCES) { assert.ok(['feed', 'listing', 'page'].includes(s.type), s.name); assert.match(s.url, /^https:\/\//) }
    assert.ok(S.SOURCES.some((s) => /indaba/i.test(s.name)))
    assert.ok(S.SOURCES.some((s) => /bevisioneers/i.test(s.name)))
  })
})().catch((e) => { console.error('FAIL', e); process.exit(1) })
