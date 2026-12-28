// A prototype from its flow to the last pressed button, its next version, the memory, the report and the package. Stand-in models, a real browser.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { LOOK } from '../public/look.mjs'
import { items } from '../room.mjs'
import { taskFile, zip } from '../work.mjs'
process.env.SLOW = '0.05'
const { fake, seen } = await import('../stand-in/fake-openai.mjs')

const here = new URL('..', import.meta.url)
const home = 'http://localhost:4785'
let server
before(async () => {
  fake.listen(4786, '127.0.0.1')
  server = spawn(process.execPath, ['server.mjs'], { cwd: here, env: { ...process.env, OPENAI_API_KEY: 'test-key', OPENAI_BASE_URL: 'http://127.0.0.1:4786', PORT: '4785', LIMIT: '20', NO_PROXY: 'localhost,127.0.0.1' } })
  await new Promise((r) => server.stdout.once('data', r))
})
after(() => { server.kill(); fake.close() })
const post = async (what, body) => (await (await fetch(`${home}/api/${what}`, { method: 'POST', headers: { origin: home }, body: JSON.stringify(body) })).text()).split('\n').filter(Boolean).map((l) => JSON.parse(l))
const job = { look: LOOK, product: 'Sophia', memory: 'Decided:\n- Only one side has the control.', conversation: '', read: [] }

let made
test('a prototype plans its flow first, is written, and every way through it is pressed', async () => {
  const r = await post('prototype', { ...job, wish: 'a prototype of the hand-over' })
  const kinds = r.map((l) => (l.stage ? l.stage : Object.keys(l)[0]))
  const order = ['title', 'state', 'plan', 'writing', 'looking', 'done', 'learned', 'end'].map((k) => kinds.indexOf(k))
  assert.ok(order.every((n, i) => n >= 0 && (!i || n > order[i - 1])), kinds.join())
  made = r.find((l) => l.done).done
  assert.deepEqual(made.ways.map((w) => [w.name, w.ok]), [['Take over', true], ['Pause', true]])
  assert.deepEqual(made.states.map((s) => s.id).sort(), ['agent', 'done', 'paused', 'person'])
  assert.ok(made.states.every((s) => s.shot.length > 1000), 'each state has its picture')
  assert.ok(seen.some((s) => /Only one side has the control/.test(s.t)), 'what the project knows is in the request')
})
test('a button that leads to the wrong place is found and repaired', async () => {
  const r = await post('prototype', { ...job, wish: 'a prototype that BREAKS THE WAY' })
  const d = r.find((l) => l.done).done
  assert.ok(d.before >= 10, 'the fault was found')
  assert.ok(d.seen.repaired >= 1)
  assert.ok(d.ways.every((w) => w.ok))
})
test('a new version starts from the one before and says what is new', async () => {
  const r = await post('prototype', { ...job, wish: 'use what we learned', before: { ...made.plan, title: 'Handing over the control', code: made.code, shot: made.shot } })
  const d = r.find((l) => l.done).done
  assert.equal(d.plan.title, 'Handing over the control', 'it stays the same piece')
  assert.deepEqual(d.plan.changed, ['The pause is new.'])
})
test('a learning counts only after it was looked for on the page', async () => {
  const r = await post('prototype', { ...job, wish: 'again' })
  const learned = r.find((l) => l.learned).learned
  assert.equal(learned.length, 2)
  assert.ok(learned.every((l) => ['yes', 'partly', 'no', null].includes(l.kept)))
  assert.ok(seen.findLast((s) => /check-the-instructions/.test(s.what)).t.includes('Only one side has the control'))
})
test('one direction is asked for as one', async () => {
  const lines = await post('begin', { words: 'a new home page', count: 1, conversation: '', on: [], pictures: [], facts: [], house: 'The app' })
  assert.equal(lines.filter((l) => l.direction).length, 1)
})
test('the memory is written anew from what was said', async () => {
  const [{ done }] = await post('remember', { memory: { goal: 'x' }, said: 'Person: only one side drives', board: '' })
  assert.deepEqual(Object.keys(done).filter((k) => k !== 'ms').sort(), ['decisions', 'goal', 'open', 'planned'])
})
test('a report arrives while it is written and names what was opened', async () => {
  const r = await post('report', { question: 'how others hand over', conversation: '', project: '', material: '' })
  assert.ok(r.some((l) => l.word))
  const { done } = r.at(-1)
  assert.equal(done.title, 'How others hand over')
  assert.ok(done.read.some((x) => /example\.org/.test(x.url ?? x.title)))
})
test('the package is a real folder that can be downloaded, and nothing outside it is served', async () => {
  const [{ done }] = await post('package', { wish: 'prepare it', project: '', memory: { goal: 'g', decisions: ['Only one side drives.'], open: ['What about the phone?'], planned: [] }, plan: made.plan, checks: '', read: [], conversation: '', learned: made.plan.learnings.map((l) => ({ ...l, kept: 'yes' })), ways: made.ways, states: made.states, sources: [], body: made.body, look: LOOK, places: null, designs: [{ name: 'One', picture: 'QUFB' }] })
  const dir = new URL(`packages/${done.name}/`, here)
  try {
    assert.deepEqual(done.files.filter((f) => !f.startsWith('states/')), ['LOOK.md', 'TASK.md', 'design-1.jpg', 'flow.json', 'prototype.html'])
    assert.match(done.task, /Only one side drives\./)
    assert.match(done.task, /What about the phone\?/)
    assert.ok(!readFileSync(new URL('prototype.html', dir), 'utf8').includes('localhost'), 'it opens without the server')
    const z = await fetch(`${home}/packages/${done.name}.zip`)
    assert.equal(z.status, 200)
    assert.equal(Buffer.from(await z.arrayBuffer()).readUInt32LE(0), 0x04034b50)
    for (const p of ['/packages/', '/packages/../server.mjs', '/packages/..%2fserver.mjs', `/packages/${done.name}/TASK.md`]) assert.ok(!/OPENAI_API_KEY|## Goal/.test(await (await fetch(home + p)).text()), p)
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(new URL(`packages/${done.name}.zip`, here), { force: true }) }
})
test('the zip opens with the usual tools', async () => {
  const { execFileSync } = await import('node:child_process')
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const dir = mkdtempSync(new URL('packages-', new URL('tests/', here)).pathname)
  try {
    writeFileSync(`${dir}/a.zip`, zip([['a/note.txt', Buffer.from('hello')], ['a/b/c.txt', Buffer.alloc(3000, 65)]]))
    execFileSync('unzip', ['-q', 'a.zip'], { cwd: dir })
    assert.equal(readFileSync(`${dir}/a/note.txt`, 'utf8'), 'hello')
    assert.equal(readFileSync(`${dir}/a/b/c.txt`).length, 3000)
  } finally { rmSync(dir, { recursive: true }) }
})
test('a task without a prototype says so and still can be read', () => {
  const t = taskFile({ about: { title: 'T', goal: 'G', build: ['b'], simulated: [], checks: ['c'], open: ['No prototype yet.'], first: 'f' }, memory: { decisions: [], open: [] }, plan: null, files: [] })
  assert.ok(!t.includes('flow.json') && !t.includes('undefined'))
  assert.match(t, /- \[ \] c/)
})
test('what was made is there again after the page was loaded anew', async () => {
  const f = new URL('runs/last.json', here)
  const old = existsSync(f) ? readFileSync(f) : null
  try {
    await post('save', { pieces: [{ title: 'One' }] })
    assert.equal((await post('last', {}))[0].done.pieces[0].title, 'One')
  } finally { if (old) (await import('node:fs')).writeFileSync(f, old); else rmSync(f, { force: true }) }
})
test('states that are still being written are given only when they are whole', () => {
  assert.equal(items('{"states":[{"id":"a","actions":[{"label":"x","to":"b"}]},{"id":"b","act', 'states').length, 1)
})
