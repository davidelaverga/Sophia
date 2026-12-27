// The server with a stand-in for the models: who may ask, what is kept, and the limit. Nothing is paid.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'

const here = new URL('..', import.meta.url)
const PORT = 4761
const home = `http://localhost:${PORT}`
let models
let studio
const asked = []
before(async () => {
  // Every answer of the stand-in costs 20,000 tokens of GPT-6.2 Sol, which is $0.20.
  models = createServer(async (req, res) => {
    let b = ''
    for await (const c of req) b += c
    asked.push({ body: JSON.parse(b), key: req.headers.authorization })
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ status: 'completed', usage: { input_tokens: 0, output_tokens: 20000 }, output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ is: 'a poster', feel: 'calm', look: { colours: { ground: '#fff' } }, layout: { idea: '', regions: [] }, names: [] }) }] }] }))
  }).listen(4762, '127.0.0.1')
  studio = spawn(process.execPath, ['server.mjs'], { cwd: here, env: { ...process.env, OPENAI_API_KEY: 'test-key', OPENAI_BASE_URL: 'http://127.0.0.1:4762', PORT, LIMIT: '0.5', NO_PROXY: 'localhost,127.0.0.1' } })
  await new Promise((r) => studio.stdout.on('data', r))
})
after(() => { studio.kill(); models.close() })
const post = async (what, body, headers = { origin: home }) => { const r = await fetch(`${home}/api/${what}`, { method: 'POST', headers, body: JSON.stringify(body) }); return { status: r.status, lines: (await r.text()).split('\n').filter(Boolean).map((l) => JSON.parse(l)) } }

test('the page is there, and nothing beside it', async () => {
  assert.equal((await fetch(home)).status, 200)
  for (const path of ['/server.mjs', '/..%2fserver.mjs', '/%2e%2e/models.mjs', '/runs/', '/fonts/../server.mjs', '/.%./server.mjs', '/.%./run.json']) assert.notEqual((await (await fetch(home + path)).text()).includes('OPENAI_API_KEY'), true, path)
})
test('another website cannot ask anything', async () => {
  assert.equal((await post('look', {}, { origin: 'https://example.com' })).status, 403)
  assert.equal((await post('look', {}, {})).status, 403)
  assert.equal((await post('constructor', {})).status, 403)
  assert.equal(asked.length, 0)
})
test('the key goes to the models and never to the page', async () => {
  const r = await post('look', { from: 'a picture', pictures: ['AAAA'], colours: [] })
  assert.equal(r.lines.at(-1).done.is, 'a poster')
  assert.equal(asked.at(-1).key, 'Bearer test-key')
  assert.equal(asked.at(-1).body.store, false)
  assert.ok(!JSON.stringify(r.lines).includes('test-key'))
})
test('the list of what she understood and the check go to the cheapest model, and changes never to the one that writes', async () => {
  const { ROLE, models: known } = await import('../models.mjs')
  assert.deepEqual([ROLE.read, ROLE.judge, ROLE.facts], ['luna', 'luna', 'luna'])
  assert.ok(!Object.values(ROLE).includes('astra'), 'Astra only writes screens')
  await post('read', { wish: 'Exactly three goals, no search field', refs: [] })
  assert.equal(asked.at(-1).body.model, known.luna)
  assert.match(JSON.stringify(asked.at(-1).body.input), /Exactly three goals, no search field/)
})
test('it stops at the limit', async () => {
  const all = await Promise.all([1, 2, 3, 4].map(() => post('look', { from: 'a picture', pictures: ['AAAA'], colours: [] })))
  const last = all.map((r) => r.lines.at(-1))
  assert.ok(last.some((l) => /limit/.test(l.error ?? '')), 'some are refused')
  assert.ok(asked.length <= 5, `${asked.length} were asked`)
})
test('a run is kept as files that open without the studio', async () => {
  const look = { colours: { ground: '#ffffff', ink: '#111111' }, type: { head: 'Anton', text: 'Inter' } }
  const r = await post('keep', { wish: 'a test', look, screens: [{ id: 'sol-1', title: 'One', body: '<h1>Hi</h1>' }, { id: 'sol-plain', title: 'Two', html: `<html><head><style>@font-face{src:url("${home}/fonts/anton-latin-400-normal.woff2")}</style></head><body></body></html>` }, { id: '../../escape', title: 'No', body: '' }], pictures: [] })
  const dir = new URL(`runs/${r.lines.at(-1).done.name}/`, here)
  try {
    assert.deepEqual(readdirSync(dir).sort(), ['DESIGN.md', 'run.json', 'sol-1.html', 'sol-plain.html'])
    for (const f of ['sol-1.html', 'sol-plain.html']) assert.ok(!readFileSync(new URL(f, dir), 'utf8').includes('localhost'), f)
    assert.ok(!existsSync(new URL('../escape.html', dir)))
  } finally { rmSync(dir, { recursive: true }) }
})
