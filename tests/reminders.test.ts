import assert from 'node:assert/strict'
import { applyAction, digestKeyboard, digestTasks, encodeAction, formatPrepDigest, parseAction, withoutTask, type RoomRef } from '../lib/prep-reminders'
import { emptyPrep, prepSchema, type Prep } from '../lib/prep'

const test = (name: string, fn: () => void) => { fn(); console.log('ok  ', name) }
const NOW = Date.parse('2026-12-12T08:00:00Z') // 10:00 in Harare
const DAY = 86_400_000
const ID1 = '00000000-0000-4000-8000-000000000001'
const ID2 = '00000000-0000-4000-8000-000000000002'
const task = (id: string, title: string, due: string | null, done = false) => ({ id, title, due, done, auto: false })
const room = (id: string, title: string, tasks: Prep['tasks'], deadline: string | null = new Date(NOW + 5 * DAY).toISOString()): RoomRef => ({ id, title, deadline, prep: { ...emptyPrep(), tasks } })

const rooms = [
  room(ID1, 'Zindi Jenga AI Challenge', [task('team', 'Lock your team', '2026-12-10'), task('idea', 'Choose one idea', '2026-12-12'), task('build', 'Build the core feature', '2026-12-20'), task('rules', 'Read the rules', '2026-12-01', true)]),
  room(ID2, 'Cloud certification', [task('learn', 'Finish the learning path', '2026-12-11'), task('exam', 'Take the exam', null)]),
]

test('digest lists only open steps that are due today or late, most overdue first', () => {
  const d = digestTasks(rooms, NOW)
  assert.equal(d.mode, 'due')
  const flat = d.groups.flatMap((g) => g.tasks.map((t) => `${t.taskId}:${t.overdueDays}`))
  assert.deepEqual(flat.sort(), ['idea:0', 'learn:1', 'team:2'].sort())
  assert.equal(d.groups[0].tasks[0].taskId, 'team', 'most overdue step leads')
  assert.ok(!flat.some((x) => x.startsWith('build') || x.startsWith('rules') || x.startsWith('exam')), 'future, finished and undated steps are left out')
})

test('nothing due: the morning message stays silent, but a manual test still shows what is coming up', () => {
  const calm = [room(ID1, 'Calm event', [task('a', 'Later step', '2026-12-30'), task('b', 'Undated step', null)])]
  assert.equal(digestTasks(calm, NOW).mode, 'none')
  const forced = digestTasks(calm, NOW, { force: true })
  assert.equal(forced.mode, 'upcoming')
  assert.equal(forced.groups[0].tasks[0].taskId, 'a', 'the next dated step')
  assert.match(formatPrepDigest(forced, NOW), /coming up/)
  assert.match(formatPrepDigest(digestTasks([], NOW, { force: true }), NOW), /all caught up/)
})

test('long lists are capped and say how many more are in the app', () => {
  const many = [room(ID1, 'Busy', Array.from({ length: 10 }, (_, i) => task(`t${i}`, `Step ${i}`, '2026-12-01')))]
  const d = digestTasks(many, NOW, { max: 6 })
  assert.equal(d.groups[0].tasks.length, 6)
  assert.equal(d.more, 4)
  assert.match(formatPrepDigest(d, NOW), /\+4 more in the app/)
})

test('the message reads clearly, shows readiness and deadline, and escapes HTML in titles', () => {
  const tricky = [room(ID1, 'AI <script> & Co', [task('x', 'Write <b>pitch</b>', '2026-12-12')], new Date(NOW + 3 * DAY).toISOString())]
  const msg = formatPrepDigest(digestTasks(tricky, NOW), NOW)
  assert.match(msg, /<b>Prep for today<\/b>/)
  assert.match(msg, /AI &lt;script&gt; &amp; Co/)
  assert.match(msg, /Write &lt;b&gt;pitch&lt;\/b&gt;/)
  assert.match(msg, /closes in 3d · \d+% ready/)
  assert.match(msg, /Today: /)
  assert.match(formatPrepDigest(digestTasks(rooms, NOW), NOW), /Overdue 2d: Lock your team/)
})

test('buttons: two per step, within Telegram\'s 64-byte limit, and parse back exactly', () => {
  const kb = digestKeyboard(digestTasks(rooms, NOW))!
  assert.equal(kb.inline_keyboard.length, 3)
  for (const row of kb.inline_keyboard) {
    assert.equal(row.length, 2)
    for (const b of row) assert.ok(Buffer.byteLength(b.callback_data) <= 64, b.callback_data)
  }
  const done = parseAction(kb.inline_keyboard[0][0].callback_data)!
  assert.deepEqual(done, { kind: 'done', oppId: ID1, taskId: 'team' })
  assert.equal(parseAction(kb.inline_keyboard[0][1].callback_data)!.kind, 'snooze')
  assert.equal(digestKeyboard({ groups: [], more: 0, mode: 'none' }), null)
})

test('a step whose id is too long for Telegram is listed but gets no buttons', () => {
  const r = [room(ID1, 'X', [task('a'.repeat(40), 'Very long id', '2026-12-01')])]
  assert.equal(digestKeyboard(digestTasks(r, NOW)), null)
  assert.match(formatPrepDigest(digestTasks(r, NOW), NOW), /Very long id/)
})

test('parseAction rejects anything that is not exactly one of our buttons', () => {
  for (const bad of [undefined, null, '', 'x|' + ID1 + '|a', `d|not-a-uuid|a`, `d|${ID1}|`, `d|${ID1}|a b`, `d|${ID1}|a|extra`, `d|${ID1}|${'a'.repeat(41)}`, `D|${ID1}|a`, `d|${ID1}|../x`]) {
    assert.equal(parseAction(bad as any), null, String(bad))
  }
  assert.equal(encodeAction({ kind: 'snooze', oppId: ID2, taskId: 'c-ab12' }), `s|${ID2}|c-ab12`)
})

test('tapping Done marks only that step; tapping again says already done; unknown steps are reported', () => {
  const prep = rooms[0].prep
  const r1 = applyAction(prep, { kind: 'done', oppId: ID1, taskId: 'team' }, NOW)
  assert.equal(r1.result, 'done')
  assert.deepEqual(r1.prep.tasks.filter((t) => t.done).map((t) => t.id).sort(), ['rules', 'team'])
  assert.equal(r1.prep.tasks.find((t) => t.id === 'idea')!.done, false, 'other steps untouched')
  assert.equal(applyAction(r1.prep, { kind: 'done', oppId: ID1, taskId: 'team' }, NOW).result, 'already')
  assert.equal(applyAction(prep, { kind: 'done', oppId: ID1, taskId: 'ghost' }, NOW).result, 'missing')
  assert.ok(prepSchema.safeParse(r1.prep).success, 'the saved room is still valid')
})

test('+1 day: late and due-today steps move to tomorrow, future steps move one day later, undated get tomorrow', () => {
  const prep: Prep = { ...emptyPrep(), tasks: [task('late', 'L', '2026-12-05'), task('today', 'T', '2026-12-12'), task('future', 'F', '2026-12-20'), task('none', 'N', null)] }
  const due = (id: string) => applyAction(prep, { kind: 'snooze', oppId: ID1, taskId: id }, NOW).due
  assert.equal(due('late'), '2026-12-13')
  assert.equal(due('today'), '2026-12-13')
  assert.equal(due('future'), '2026-12-21')
  assert.equal(due('none'), '2026-12-13')
  const s = applyAction(prep, { kind: 'snooze', oppId: ID1, taskId: 'late' }, NOW)
  assert.equal(s.result, 'snoozed')
  assert.equal(s.prep.tasks.find((t) => t.id === 'late')!.done, false, 'snoozing does not complete it')
  assert.ok(prepSchema.safeParse(s.prep).success)
})

test('withoutTask removes just the pressed step\'s buttons from the message', () => {
  const kb = digestKeyboard(digestTasks(rooms, NOW))!
  const after = withoutTask(kb, { kind: 'done', oppId: ID1, taskId: 'team' })
  assert.equal(after.inline_keyboard.length, 2)
  assert.ok(!after.inline_keyboard.flat().some((b) => b.callback_data.endsWith('|team')))
  assert.deepEqual(withoutTask(undefined, { kind: 'done', oppId: ID1, taskId: 'x' }), { inline_keyboard: [] })
})
