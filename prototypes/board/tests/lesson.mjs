// Lessons, programs, comparisons, and versions that nobody loses. Stand-in models, a real browser.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { open, shut, silent } from '../camera.mjs'
import { PLAIN } from '../kit.mjs'
import { sound } from '../lesson.mjs'
import { maker, settle } from '../make.mjs'
import { LOOK } from '../public/look.mjs'
import { chosen } from '../room.mjs'
process.env.SLOW = '0.05'
const { fake, seen, LEARN, LESSONS, MODEL, ROVER } = await import('../stand-in/fake-openai.mjs')

const here = new URL('..', import.meta.url)
const home = 'http://localhost:4787'
const read = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)))
const make = maker({ ask: {}, fonts: read('fonts/list.json'), set: read('public/icons.json'), address: home })
let server
before(async () => {
  fake.listen(4788, '127.0.0.1')
  server = spawn(process.execPath, ['server.mjs'], { cwd: here, env: { ...process.env, OPENAI_API_KEY: 'test-key', OPENAI_BASE_URL: 'http://127.0.0.1:4788', PORT: '4787', LIMIT: '20', NO_PROXY: 'localhost,127.0.0.1' } })
  await new Promise((r) => server.stdout.once('data', r))
})
after(async () => { server.kill(); fake.close(); await shut() })
const post = async (what, body) => (await (await fetch(`${home}/api/${what}`, { method: 'POST', headers: { origin: home }, body: JSON.stringify(body) })).text()).split('\n').filter(Boolean).map((l) => JSON.parse(l))
const job = { look: LOOK, product: 'Sophia', memory: '', conversation: '', read: [] }
const walk = (code, plan) => make.walk(code, { look: PLAIN, plan: settle(structuredClone(plan)) })

let made
test('a lesson is planned with its question, written, and its whole round is tried', async () => {
  const r = await post('prototype', { ...job, wish: 'let me try that', lesson: { subject: 'The rover', part: { title: 'Seeing in time', about: 'Why does it stop too late?' }, told: 'It sees and brakes.', notes: '' } })
  assert.ok(seen.some((s) => s.what === 'plan a lesson' && /Why does it stop too late/.test(s.t)))
  assert.ok(seen.some((s) => s.what === 'lesson'), 'it is written by the rules for lessons')
  made = r.find((l) => l.done).done
  assert.equal(r.find((l) => l.plan).plan.round.answers.length, 3, 'the question is known before anything is written')
  const names = made.ways.map((w) => w.name)
  for (const n of ['Guessed right, then the new case', 'Guessed wrong', 'Guessed wrong in another way', 'Just shown']) assert.ok(names.includes(n), n)
  assert.deepEqual(made.ways.filter((w) => !w.ok), [])
  assert.equal(made.unchecked, null)
})
test('a new case that never counts as solved is noticed', async () => {
  const w = await walk(LEARN(true), { ...LESSONS, works: 'model' })
  const way = w.walks.find((x) => /new case/.test(x.name))
  assert.equal(way.ok, false)
  assert.match(way.steps.at(-1).why, /solved, but the round stands at/)
})
test('a page without its round is no lesson', async () => {
  const w = await walk(MODEL(), { ...LESSONS, works: 'model', pieces: ROVER.pieces })
  assert.ok(w.walks.filter((x) => /Guessed|shown/.test(x.name)).every((x) => /window\.round/.test(x.steps[0].why)))
})
test('a lesson needs exactly one right answer and controls that exist', () => {
  assert.deepEqual(sound(LESSONS), [])
  const wrong = structuredClone(LESSONS)
  wrong.round.answers[0].right = true
  wrong.round.solve[0].control = 'Speed'
  assert.equal(sound(wrong).length, 2)
})

// ---------- prototypes that end somewhere ----------
const flow = (more = {}) => ({ works: 'flow', title: 'Pay', states: [{ id: 'one', name: 'One', actions: [{ label: 'Next', to: 'two' }], after: null }, { id: 'two', name: 'Two', actions: [], after: null }], walks: [{ name: 'Through', steps: [{ press: 'Next', then: 'two' }] }], ...more })
test('every end gets a way back, and the check goes it', () => {
  const p = settle(flow())
  assert.deepEqual(p.states[1].actions, [{ label: 'Start again', to: 'one' }])
  assert.deepEqual(p.walks[0].steps.at(-1), { press: 'Start again', then: 'one' })
  const loop = settle(flow({ states: [{ id: 'one', name: 'One', actions: [{ label: 'Next', to: 'two' }], after: null }, { id: 'two', name: 'Two', actions: [{ label: 'Back', to: 'one' }], after: null }] }))
  assert.equal(loop.states[1].actions.length, 1, 'who can already go back gets nothing more')
})
const screens = (extra = '', end = true) => `<style>#flow{height:100%;display:grid;place-content:center;gap:16px}</style><div id="flow" data-state="one"></div><script>const S={one:['One','Next','two'],two:['Two',${end ? "'Start again','one'" : "'',''"}]};function go(s){const f=document.getElementById('flow');f.dataset.state=s;const [t,b,to]=S[s];f.innerHTML='<h1 data-part="Title">'+t+'</h1>'+(b?'<button class="btn" onclick="go(\\''+to+'\\')">'+b+'</button>':'')+${JSON.stringify(extra)}}go('one')</script>`
test('a last screen without a way back is a fault, with one it is none', async () => {
  assert.equal((await walk(screens('', false), flow())).walks[0].ok, false)
  assert.equal((await walk(screens(), flow())).walks[0].ok, true)
})
test('what looks as if it could be pressed and stays silent is found', async () => {
  const w = await walk(screens('<button class="btn">Settings</button><button class="btn" onclick="this.textContent=1-(+this.textContent||0)">0</button>'), flow())
  assert.deepEqual([...new Set(w.faults.filter((f) => f.kind === 'dead').map((f) => f.text))], ['Settings'])
})

// ---------- nothing gets lost ----------
test('a page that was not checked can be checked later, without writing it again', async () => {
  seen.length = 0
  const r = await post('recheck', { ...job, wish: 'x', plan: made.plan, code: made.code, lesson: null })
  const d = r.find((l) => l.done).done
  assert.ok(d.ways.length && d.ways.every((w) => w.ok))
  assert.ok(!seen.some((s) => ['lesson', 'proto', 'plan', 'plan a lesson'].includes(s.what)))
})
test('a page that never answers is not called broken, and a slow one gets a second try', async () => {
  let n = 0
  assert.equal(await open('<p>x</p>', { width: 300, height: 200, fonts: home }, async () => { if (!n++) throw new Error('Runtime.evaluate did not answer in time'); return 'there' }), 'there')
  assert.equal(n, 2)
  await assert.rejects(open('<p>x</p>', { width: 300, height: 200, fonts: home }, async () => { n++; throw new Error('a real fault') }), /a real fault/)
  assert.equal(n, 3, 'a real fault is not tried twice')
  assert.ok(silent(new Error('Page.captureScreenshot did not answer in time')))
})

// ---------- a program that follows the person ----------
test('a new aspect goes into the program that is there', async () => {
  const [r] = await post('program', { latest: 'later we should look at what it costs', conversation: '', title: 'How it works', parts: [{ title: 'The order of changes', about: 'x', done: false }], told: 'x', notes: '' })
  assert.deepEqual((r.parts ?? r.program?.parts ?? r.done?.parts).map((p) => p.is), ['kept', 'new', 'kept'])
})
const cua = { key: 'piece 1', title: 'Agents that use a computer', kind: 'explain', versions: 1 }
const decide = (action, scope, more = {}, extra = {}) => {
  const all = (name, o) => ({ name, choice: Object.entries(o).sort((a, b) => b[1] - a[1])[0][0], probabilities: Object.entries(o).map(([value, probability]) => ({ value, probability })) })
  return chosen([all('action', action), all('scope', scope), all('who', { board: 0.8, talk: 0.2 }), ...Object.entries(more).map(([k, v]) => all(k, v))], { pieces: [cua], paintings: [], left: [{ title: 'Small steps' }, { title: 'Stopping' }], controls: {}, names: [], offered: '', front: 'piece 1', ...extra })
}
test('what it is about decides: another subject, a new aspect, or the next part', () => {
  assert.equal(decide({ go_deeper: 0.9 }, { other: 0.9 }).name, 'explain', 'another subject gets its own explanation')
  const wider = decide({ explain: 0.8 }, { aspect: 0.9 })
  assert.deepEqual([wider.name, wider.aspect], ['go_deeper', true])
  const next = decide({ go_deeper: 0.9 }, { part: 0.9 }, { part: { 'part 2': 0.9 } })
  assert.deepEqual([next.name, next.aspect, next.part], ['go_deeper', false, 1])
  assert.equal(decide({ tell_again: 0.5, compare: 0.4 }, { compare: 0.8 }).name, 'compare', 'the differences are not the same page once more')
  assert.equal(decide({ explain: 0.4, talk: 0.45 }, { other: 0.8 }).name, 'explain', '“switch to the other subject” is a wish')
  assert.equal(decide({ talk: 0.9, explain: 0.05 }, { other: 0.8 }).name, 'talk', 'talking about something else is still talking')
})
test('“start over” in front of a prototype puts it back, and “go deeper” is never only talk', () => {
  const pieces = [cua, { key: 'piece 2', title: 'Shared browser', kind: 'proto', versions: 1 }]
  const works = [{ name: 'Take over', kind: 'do' }]
  for (const latest of ['start over', 'Please start again', 'can you restart it', 'go back to the beginning']) assert.equal(decide({ use: 0.5, show: 0.3 }, { none: 0.9 }, { operate: { 'control 1': 0.8 } }, { pieces, works, front: 'piece 2', latest }).restart, true, latest)
  for (const latest of ['take over', 'go back to the designs', 'start the search again with Berlin']) assert.equal(decide({ use: 0.9 }, { none: 0.9 }, { operate: { 'control 1': 0.8 } }, { pieces, works, front: 'piece 2', latest }).restart, false, latest)
  assert.equal(decide({ talk: 0.6, go_deeper: 0.3 }, { part: 0.6, other: 0.2 }, {}, { latest: 'yes, go deeper into that' }).name, 'go_deeper')
})
test('a guess is one of the three answers, or none', () => {
  assert.equal(decide({ guess: 0.9 }, { none: 0.9 }, { guess: { 'answer 2': 0.8 } }).guess, 1)
  assert.equal(decide({ guess: 0.9 }, { none: 0.9 }, { guess: { skip: 0.8 } }).guess, 'skip')
})
test('a comparison is written as one, and knows what was read for both subjects', async () => {
  seen.length = 0
  const r = await post('tell', { conversation: '', question: 'what are the differences', depth: 'everyday', kind: 'Comparison', notes: 'From the first: it takes pictures.\nFrom the second: it watches a live video.', elsewhere: 'Agents that use a computer' })
  const asked = seen.find((s) => s.what === 'compare')?.t ?? ''
  assert.match(asked, /it takes pictures/)
  assert.match(asked, /it watches a live video/)
  assert.match(asked, /explained elsewhere/)
  assert.match(r.map((l) => l.word ?? '').join(''), /Side by side/)
})

// ---------- a lesson without breaks ----------
test('when our own measuring stumbles, no page is blamed for it', async () => {
  const said = []
  const { error } = console
  console.error = (t) => said.push(t)
  const broken = '<script>Object.defineProperty(document.body, "innerText", { get() { throw new TypeError("ours") } })</script>'
  const w = await walk(MODEL() + broken, { ...ROVER, works: 'model' }).finally(() => { console.error = error })
  assert.ok(said.some((t) => /ours/.test(t)), 'the measuring did stumble')
  assert.ok(!w.faults.some((f) => /ours/.test(f.what ?? '')), JSON.stringify(w.faults))
  assert.ok(!w.walks.some((x) => x.steps.some((y) => /ours/.test(y.why ?? ''))))
})
test('“build the second one” beside paintings picks it, also when it is a close call', () => {
  const page = { key: 'piece 1', title: 'Sign in', kind: 'page', versions: 0, paintings: ['Quiet', 'Loud'] }
  const all = (name, o) => ({ name, choice: Object.entries(o).sort((a, b) => b[1] - a[1])[0][0], probabilities: Object.entries(o).map(([value, probability]) => ({ value, probability })) })
  const paintings = page.paintings.map((name, i) => ({ key: `piece 1 painting ${i + 1}`, p: page, i, name }))
  const d = chosen([all('action', { prototype: 0.42, pick: 0.38, make: 0.2 }), all('who', { board: 0.88, talk: 0.12 }), all('painting', { 'piece 1 painting 2': 0.95 })], { pieces: [page], paintings, left: [], controls: {}, names: [], offered: '', front: 'piece 1', latest: 'build the second one' })
  assert.deepEqual([d.name, d.painting?.n], ['pick', 1])
})
const chiller = { key: 'piece 2', title: 'Inside the chiller', kind: 'proto', versions: 1 }
test('a prototype of another part is another one, a new version is a new version', () => {
  const again = (latest, more = {}) => { const all = [{ name: 'again', probability: 0.9 }]; const r = chosen([{ name: 'action', choice: 'prototype', probabilities: [{ value: 'prototype', probability: 0.9 }] }, { name: 'who', choice: 'board', probabilities: [{ value: 'board', probability: 0.9 }] }, ...all], { pieces: [cua, chiller], paintings: [], left: [], controls: {}, names: [], offered: '', front: 'piece 2', latest, ...more }); return [r.name, r.again] }
  for (const t of ['Yes, would you build me a prototype also on the air handling unit', 'and one for the cabin too', 'build another prototype for the pump']) assert.deepEqual(again(t), ['prototype', false], t)
  for (const t of ['build the prototype again', 'build a new version of the prototype, also with the pump', 'remake the prototype']) assert.deepEqual(again(t), ['prototype', true], t)
})
test('“continue with the lesson” goes on with it, however it is said', () => {
  const say = (latest, action = { talk: 0.7, go_deeper: 0.2 }) => decide(action, { part: 0.5, other: 0.2 }, {}, { latest })
  for (const t of ['In the meantime that the prototype um, finish, would you continue with the teaching lesson', 'Okay, bring me to the lesson', 'Okay, Sophia, let’s go back to the teaching lesson', 'please carry on with the program']) assert.deepEqual([say(t).name, say(t).resume], ['go_deeper', true], t)
  for (const t of ['what did you think of the lesson', 'don’t continue the lesson yet', 'go back to the first lesson', 'let us wait before we continue the lesson']) assert.equal(say(t).resume, false, t)
  assert.equal(say('build me a prototype and continue with the lesson', { prototype: 0.9 }).name, 'prototype')
})
test('a more interactive model of what is being learned is a lesson, a prototype stays a prototype', () => {
  const say = (latest) => decide({ prototype: 0.89 }, { part: 0.8 }, {}, { latest }).name
  assert.equal(say('show me more interactive model that simulate how the chiller work from inside'), 'lesson')
  assert.equal(say('build me a prototype of the chiller'), 'prototype')
  assert.equal(say('make it a clickable screen of the app'), 'prototype')
})
