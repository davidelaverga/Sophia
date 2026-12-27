// The server with a stand-in for the models: who may ask, how a piece grows, what is kept, and the limit. Nothing is paid.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { LOOK } from '../public/look.mjs'
import { items } from '../room.mjs'
process.env.SLOW = '0.05'
const { fake, seen } = await import('../stand-in/fake-openai.mjs')

const here = new URL('..', import.meta.url)
const servers = []
const serve = async (PORT, LIMIT) => { const s = spawn(process.execPath, ['server.mjs'], { cwd: here, env: { ...process.env, OPENAI_API_KEY: 'test-key', OPENAI_BASE_URL: 'http://127.0.0.1:4782', PORT, LIMIT, NO_PROXY: 'localhost,127.0.0.1' } }); servers.push(s); let out = ''; s.stdout.on('data', (d) => { out += d }); await new Promise((r) => s.stdout.once('data', r)); return () => out }
const home = 'http://localhost:4781'
before(async () => { fake.listen(4782, '127.0.0.1'); await Promise.all([serve(4781, '9'), serve(4783, '0.06')]) })
after(() => { for (const s of servers) s.kill(); fake.close() })
const post = async (what, body, headers = { origin: home }, at = home) => { const r = await fetch(`${at}/api/${what}`, { method: 'POST', headers, body: JSON.stringify(body) }); return { status: r.status, lines: (await r.text()).split('\n').filter(Boolean).map((l) => JSON.parse(l)) } }
const done = (r) => r.lines.at(-1).done

test('the page is there, and nothing beside it', async () => {
  for (const path of ['', '/room.js', '/kit.mjs', '/house/office.jpg']) assert.equal((await fetch(home + path)).status, 200, path)
  for (const path of ['/server.mjs', '/..%2fserver.mjs', '/%2e%2e/models.mjs', '/runs/', '/house/../server.mjs', '/fonts/../server.mjs', '/.%./server.mjs']) assert.ok(!(await (await fetch(home + path)).text()).includes('OPENAI_API_KEY'), path)
})
test('another website cannot ask anything', async () => {
  const n = seen.length
  assert.equal((await post('begin', {}, { origin: 'https://example.com' })).status, 403)
  assert.equal((await post('begin', {}, {})).status, 403)
  assert.equal((await post('constructor', {})).status, 403)
  assert.equal(seen.length, n)
})
test('a list that is still being written gives its complete entries only', () => {
  assert.deepEqual(items('{"lines":[{"text":"a ] } \\" b"},{"te', 'lines'), [{ text: 'a ] } " b' }])
  assert.deepEqual(items('{"title":"x","directions":[{"words":["a","b"]},{"words":[]}],"next":[{"q":1}]}', 'directions'), [{ words: ['a', 'b'] }, { words: [] }])
  assert.deepEqual(items('{"title":"x"', 'lines'), [])
})
test('a new piece arrives bit by bit: title, lines, three directions, then what comes next', async () => {
  const r = await post('begin', { words: 'a new home page, fewer cards', conversation: '', on: [], pictures: [], facts: [], house: 'The app' })
  assert.deepEqual(r.lines.map((l) => Object.keys(l).sort().join()), ['title', ...Array(3).fill('line,n'), ...Array(3).fill('direction,n'), 'next', 'done'])
  assert.equal(r.lines[0].title, 'Home')
  assert.match(seen.at(-1).t, /fewer cards/)
})
test('what is meant is told from the words and from what is on the board', async () => {
  const pieces = [{ key: 'piece 1', title: 'Sign in', kind: 'page', state: 'built', busy: false, versions: 2 }, { key: 'piece 2', title: 'Home', kind: 'page', state: 'three painted directions wait', busy: false, versions: 0, paintings: ['A', 'B', 'C'] }]
  const ask = async (latest, more = {}) => done(await post('decide', { conversation: latest, latest, pieces, view: 'room', focus: 'piece 2 “Home”', ...more }))
  const a = await ask('take the second one')
  assert.deepEqual([a.name, a.piece, a.painting], ['pick', 'piece 2', { piece: 'piece 2', n: 1 }])
  const b = await ask('make the title on sign in bigger')
  assert.deepEqual([b.name, b.piece, b.several], ['change', 'piece 1', false])
  assert.equal((await ask('take it back and also open it')).several, true)
  assert.equal((await ask('take the second one', { pieces: [] })).name, 'talk', 'what cannot be done on an empty board is not offered')
})
let built
test('a painting is cleared, built on its place, checked, and shown as it grows', async () => {
  const picture = done(await post('paint', { painting: { page: 'Home', picture: 'DIRECTION 1', words: ['Hello'] }, product: 'Sophia', pictures: [] })).picture
  const { lines } = await post('build', { wish: 'a home', asks: [{ text: 'Sign in with an e-mail' }], pages: ['Home'], product: 'Sophia', device: 'computer', model: 'astra', look: LOOK, facts: [], names: [], pictures: [], paintings: [{ page: 'Home', painting: picture }], direction: { name: 'x', idea: '', build: ['y'], scene: '', state: '', detail: '' } })
  const kinds = lines.map((l) => (l.stage ? l.stage : l.word ? 'word' : Object.keys(l)[0]))
  assert.deepEqual([...new Set(kinds)], ['clearing', 'places', 'word', 'looking', 'done', 'kept', 'end'])
  built = lines.find((l) => l.done).done
  assert.ok(built.shot.length > 1000, 'Sophia can see it')
  assert.deepEqual(built.found.parts.map((p) => p.name ?? p), ['Title', 'Form', 'Send'])
})
test('a change is shown first, and then checked in the words of the person against how it was', async () => {
  const { lines } = await post('change', { words: 'make the title bigger', asks: [], code: built.code, look: LOOK, device: 'computer', facts: [], names: [], pages: ['Home'] })
  assert.equal(lines[0].stage, 'looking')
  assert.equal(lines[0].did, 'The title is larger.')
  assert.equal(lines.at(-1).done.kept[0].kept, 'yes')
  const judged = seen.findLast((s) => /check-the-instructions/.test(s.what)).t
  assert.match(judged, /1\. make the title bigger/)
  assert.match(judged, /How it looked before the change/)
})
test('an explanation says what belongs to which part, and what could come next', async () => {
  const e = done(await post('explain', { words: 'how a code works', conversation: '', look: LOOK, facts: [] }))
  assert.equal(e.title, 'How the code works')
  assert.deepEqual(e.says.map((s) => s.part), ['Start', 'Way', 'Try'])
  assert.deepEqual(e.deeper, ['The one-time code', 'Lost devices'])
})
test('a call is counted from its start until it ends, and an unknown one may not go on', async () => {
  const { call } = done(await post('voice', { sdp: 'x' }))
  assert.deepEqual(done(await post('allowed', { call })), { ok: true, known: true })
  await post('ended', { call })
  assert.deepEqual(done(await post('allowed', { call })), { ok: false, known: false })
})
test('it stops at the limit', async () => {
  const small = 'http://localhost:4783'
  const r = await post('paint', { painting: { page: 'Home', picture: 'DIRECTION 1', words: [] }, product: 'x', pictures: [] }, { origin: small }, small)
  assert.match(r.lines.at(-1).error, /limit/)
})
test('what was made is kept as files that open without the server', async () => {
  const r = await post('keep', { look: LOOK, said: [{ who: 'Person', text: 'hello' }], screens: [{ id: 'piece-1-1', title: 'One', body: '<h1>Hi</h1>', places: { Home: 'QUFB' } }, { id: '../../escape', title: 'No', body: '' }], paintings: [{ id: 'piece-1-painting-1', picture: 'QUFB' }] })
  const dir = new URL(`runs/${done(r).name}/`, here)
  try {
    assert.deepEqual(readdirSync(dir).sort(), ['DESIGN.md', 'piece-1-1.html', 'piece-1-painting-1.jpg', 'talk.json'])
    assert.match(readFileSync(new URL('piece-1-1.html', dir), 'utf8'), /body\{background:url\(data:image\/jpeg;base64,QUFB\)/)
    assert.ok(!readFileSync(new URL('piece-1-1.html', dir), 'utf8').includes('localhost'))
    assert.ok(!existsSync(new URL('../escape.html', dir)))
  } finally { rmSync(dir, { recursive: true }) }
})
