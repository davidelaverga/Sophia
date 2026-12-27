// A working model: its plan, the pieces cut out of the painting, the check of its rules, and Sophia operating it. Stand-in models, a real browser.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { open, shut } from '../camera.mjs'
import { frame } from '../kit.mjs'
import { fitting, maker, settle } from '../make.mjs'
import { LOOK } from '../public/look.mjs'
import { chosen, steps, valueIn } from '../room.mjs'
import { taskFile } from '../work.mjs'
process.env.SLOW = '0.05'
process.env.OPENAI_BASE_URL = 'http://127.0.0.1:4796'
const { fake, seen, MODEL, ROVER } = await import('../stand-in/fake-openai.mjs')
const { studio: made } = await import('../models.mjs?stand-in')
const fonts = JSON.parse(readFileSync(new URL('../fonts/list.json', import.meta.url), 'utf8'))
const ask = made({ key: 'k', fonts })
const make = maker({ ask, fonts, set: {}, address: 'http://localhost:1' })
before(() => new Promise((r) => fake.listen(4796, '127.0.0.1', r)))
after(async () => { await shut(); fake.close() })
const painting = Buffer.from('x').toString('base64')
const run = async (job) => { const all = []; await make.prototype({ look: LOOK, product: 'Sophia', conversation: '', ...job }, (l) => all.push(l)); return { all, done: all.find((l) => l.done).done, places: all.find((l) => l.places) } }
let first

test('a model is planned with its controls, made from the painting, and its experiments are tried', async () => {
  const r = first = await run({ wish: 'a rover on the table', painting })
  assert.equal(r.all.find((l) => l.works).works, 'model')
  assert.deepEqual(r.all.filter((l) => l.control).map((l) => l.control.name), ['Sensor range', 'Run', 'Start again'])
  assert.deepEqual(Object.keys(r.places.cuts), ['rover', 'block'])
  assert.match(r.places.cuts.rover.url, /^data:image\/webp/)
  assert.deepEqual(r.done.ways.map((w) => [w.name, w.ok]), [['A longer look', true], ['Too late', true]])
  assert.deepEqual(r.done.states.map((s) => s.name), ['At the start', 'A longer look', 'Too late'])
  assert.ok(seen.some((s) => s.what === 'cut') && seen.some((s) => s.what === 'clear'))
})
test('a model that breaks its own rule is found and repaired', async () => {
  const { done } = await run({ wish: 'a rover, WRONG RULE' })
  assert.ok(done.before >= 20)
  assert.ok(done.ways.every((w) => w.ok), JSON.stringify(done.ways))
  assert.equal(done.seen.repaired, 1)
})
test('a new version from the same painting keeps its place and its pieces', async () => {
  const n = seen.length
  const r = await run({ wish: 'the rover, carried further', painting, before: { ...first.done.plan, title: 'Over the table', code: first.done.code, shot: first.done.shot, was: first.done.states, places: first.places.places, cuts: first.places.cuts, sameDesign: true } })
  assert.deepEqual(r.places.cuts, first.places.cuts)
  assert.ok(!seen.slice(n).some((s) => ['cut', 'clear'].includes(s.what)), 'nothing is painted again')
  assert.ok(r.done.looks < 0.004, `a version that looks the same is known as such: ${r.done.looks}`)
})
test('a change that shows is told from one that does not', async () => {
  const job = { look: LOOK, device: 'proto', facts: [], names: [], pages: ['Over the table'], plan: first.done.plan, code: first.done.code, ...first.places, wish: 'x', asks: [] }
  const a = await make.change({ ...job, words: 'make the title bigger' })
  assert.ok(a.looks > 0.001, `${a.looks}`)
  const b = await make.change({ ...job, words: 'nothing at all' })
  assert.ok(b.looks < 0.0001, `${b.looks}`)
})
const inside = (body, use) => open(frame({ look: LOOK, body, fonts, at: (f) => f, cuts: { rover: { url: 'data:,r' } } }), { width: 1280, height: 800, fonts: 'http://localhost:1' }, use)
test('Sophia operates a model and hears what came of it', () => inside(MODEL(), async (p) => {
  const r = await p.run("operate('sensor range', '40')")
  assert.equal(r.ok, true)
  assert.equal(r.state['Sensor range'], 40)
  const s = await p.run("operate('Run')")
  assert.equal(s.state['distance to the block'], 30)
  assert.equal(await p.run("getComputedStyle(document.getElementById('studio-orb')).position"), 'fixed')
  const no = await p.run("operate('Fly')")
  assert.equal(no.ok, false)
  assert.match(no.why, /not there/)
  assert.match(await p.run("document.getElementById('r').getAttribute('src')"), /^data:,r/)
}))
test('of a flow the controls are read from the screen', () => inside('<div id="flow" data-state="a"><button onclick="flow.dataset.state=\'b\';this.remove()">Go on</button><label>Speed <input type="range" min="0" max="10" value="2"></label><input type="checkbox" aria-label="Quiet"><select aria-label="Size"><option>Small</option><option>Large</option></select></div>', async (p) => {
  const r = await p.run("operate('Speed','8')")
  assert.deepEqual(r.controls.map((c) => [c.name, c.kind, c.now]), [['Go on', 'do', undefined], ['Speed', 'value', 8], ['Quiet', 'choice', 'off'], ['Size', 'choice', 'Small']])
  assert.equal((await p.run("operate('Quiet','on')")).controls[2].now, 'on')
  assert.equal((await p.run("operate('Size','large')")).controls[3].now, 'Large')
  assert.equal((await p.run("operate('Go on')")).state.screen, 'b')
}))
test('numbers are compared, words are not', () => {
  assert.ok(fitting(30.2, '30'))
  assert.ok(fitting('30 cm', '30 cm'))
  assert.ok(!fitting(25, '30'))
  assert.ok(fitting('it touched the block', 'touched'))
  assert.ok(fitting(0, '0') && !fitting(1, '0'))
})
test('a plan is put into order', () => {
  const p = settle(structuredClone({ ...ROVER, controls: [{ ...ROVER.controls[0], start: '20 cm' }, ROVER.controls[1]], tries: [{ name: 'x', steps: [{ control: 'sensor range', value: '40 cm' }, { control: 'Gone', value: '' }], expect: [] }] }))
  assert.equal(p.controls[0].start, '20')
  assert.deepEqual(p.tries[0].steps, [{ control: 'Sensor range', value: '40' }])
  assert.equal(settle({ works: 'model', controls: [] }).works, 'flow')
})
test('double, half and the edges are worked out for the model that decides', () => {
  const s = steps({ min: 5, max: 60, step: 5, now: 20, unit: 'cm' })
  assert.match(s.says, /Double is 40, half is 10, a bit more is 25/)
  assert.equal(s.all.length, 12)
  assert.ok(steps({ min: 0, max: 1000, step: 1, now: 3 }).all.length <= 42)
})
test('a number in the words is found also when the model names none', () => {
  const c = { kind: 'value', min: 5, max: 60, step: 5, now: 20 }
  assert.deepEqual(['put the range to ten', 'make it 48', 'double it', 'halve it', 'make it nicer'].map((w) => valueIn(w, c)), ['10', '50', '40', '10', null])
})
const say = (name, all) => ({ name, choice: Object.entries(all).sort((x, y) => y[1] - x[1])[0][0], probabilities: Object.entries(all).map(([value, probability]) => ({ value, probability })) })
test('a prototype that is there is shown and not built again', () => {
  const proto = { key: 'piece 1', title: 'Table', kind: 'proto', versions: 1 }
  const d = (action) => chosen([say('action', action), say('who', { board: 0.9 }), { name: 'again', probability: 0.8 }], { pieces: [proto], paintings: [], left: [], controls: {}, names: [], works: ROVER.controls })
  assert.equal(d({ prototype: 0.57, show: 0.38 }).name, 'show')
  assert.equal(d({ prototype: 0.9, show: 0.05 }).name, 'prototype')
})
test('the package of a model carries its controls and rules', () => {
  const t = taskFile({ about: { title: 'T', goal: 'g', build: [], simulated: [], checks: [], open: [], first: '' }, memory: { decisions: [], open: [] }, plan: ROVER, files: [], ways: [] })
  assert.match(t, /Sensor range \| 5 to 60 cm, step 5, at first 20/)
  assert.match(t, /It brakes over 10 cm/)
})

test('with two prototypes the one that is named is meant, else the one used last', () => {
  const on = [{ key: 'piece 2', title: 'Seesaw table, prototype', kind: 'proto', versions: 2 }, { key: 'piece 3', title: 'Email sign-in', kind: 'proto', versions: 1 }]
  const d = (latest) => chosen([say('action', { demo: 0.9 }), say('who', { board: 0.9 }), say('piece', { 'piece 2': 0.6, 'piece 3': 0.4 }), say('sort', { prototype: 0.9 })], { pieces: on, paintings: [], left: [], controls: {}, names: [], latest, recent: { proto: 'piece 2' }, works: ROVER.controls })
  assert.deepEqual([d('Show me how the sign-in works')].map((x) => [x.name, x.piece, x.meant]), [['demo', 'piece 3', true]])
  assert.deepEqual([d('Show me how it works')].map((x) => [x.piece, x.meant]), [['piece 2', false]])
})
test('a prototype without a button never asks a question with a single answer', async () => {
  const { room } = await import('../room.mjs')
  const real = globalThis.fetch
  let asked
  globalThis.fetch = async (_, o) => { asked = JSON.parse(o.body).questions; return new Response(JSON.stringify({ answers: [say('action', { talk: 0.9 }), say('who', { talk: 0.9 })] })) }
  try {
    const at = room({ hold: async () => () => {}, charge: () => {}, headers: {}, API: 'http://localhost:1', text: 0, picture: 0, FORM: () => '' })
    await at.decide({ latest: 'Hello', conversation: '', pieces: [{ key: 'piece 1', title: 'Table', kind: 'proto', versions: 1, state: '' }], proto: { title: 'Table', front: true, state: {}, last: '', controls: [{ name: 'Weight', kind: 'choice', options: ['left', 'right'], now: 'left', does: '' }] } })
  } finally { globalThis.fetch = real }
  assert.ok(asked.length > 5)
  assert.deepEqual(asked.filter((q) => q.choices?.length < 2).map((q) => q.name), [])
})
test('a button that comes a moment later is waited for', () => inside('<div id="flow" data-state="a"><button onclick="this.remove();setTimeout(()=>{flow.dataset.state=\'b\';flow.innerHTML=\'<button>Open inbox</button>\'},900)">Send link</button></div>', async (p) => {
  assert.equal((await p.run("operate('Send link')")).ok, true)
  assert.equal((await p.run("operate('Open inbox')")).ok, true)
}))
test('a change without a name is for the piece in front, and a number of designs is no reason to ask back', () => {
  const on = [{ key: 'piece 1', title: 'Sign in', kind: 'page', versions: 0 }, { key: 'piece 2', title: 'Over the table', kind: 'proto', versions: 1 }]
  const d = (action, more, latest = 'Make the title bigger') => chosen([say('action', action), say('who', { board: 0.6, talk: 0.3 }), ...more], { pieces: on, paintings: [], left: [], controls: {}, names: [], latest, works: ROVER.controls, front: 'piece 2' })
  assert.equal(d({ change: 0.55, show: 0.2 }, [say('piece', { 'piece 1': 0.93, 'piece 2': 0.07 }), say('sort', { designs: 0.58, prototype: 0.23 })]).piece, 'piece 2')
  assert.equal(d({ change: 0.55, show: 0.2 }, [say('piece', { 'piece 1': 0.93, 'piece 2': 0.07 }), say('sort', { designs: 0.9 })]).piece, 'piece 1')
  assert.equal(d({ change: 0.55, show: 0.2 }, [say('piece', { 'piece 1': 0.93, 'piece 2': 0.07 })], 'Make the title on sign in bigger').piece, 'piece 1')
  assert.equal(d({ ask_back: 0.3, make: 0.28, talk: 0.2 }, [say('piece', { 'piece 1': 0.9, 'piece 2': 0.1 }), say('many', { three: 0.78, one: 0.1 })]).name, 'make')
})
