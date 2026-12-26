// The parts that run in the server, without a browser, a model or a key: node --test tests/offline.mjs
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { core } from '../core.mjs'
import { designs } from '../designs.mjs'
import { photos, skipped } from '../photos.mjs'

const PORT = 4799
const at = (path) => fileURLToPath(new URL(path, import.meta.url))
/** Answers every request with what `f` returns, for as long as `run` takes. */
async function answered(f, run) {
  const real = globalThis.fetch
  globalThis.fetch = f
  try { return await run() } finally { globalThis.fetch = real }
}
function server(env) {
  const p = spawn(process.execPath, ['--import', new URL('./fake-openai.mjs', import.meta.url).href, at('../server.mjs')], { env: { ...process.env, PORT, OPENAI_API_KEY: 'none', ...env } })
  p.text = ''
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { p.text += d })
  return p
}
const up = async (p) => { while (!p.text.includes('Open http')) { assert.equal(p.exitCode, null, p.text); await new Promise((f) => setTimeout(f, 30)) } }
const url = `http://localhost:${PORT}`
const ask = (path, body, more) => fetch(url + path, { method: 'POST', headers: { origin: url }, body: JSON.stringify(body), ...more })
const total = (p) => Number(p.text.match(/total about \$([\d.]+)(?![\s\S]*total about)/)?.[1] ?? 0)
const get = (path) => new Promise((done, bad) => request({ port: PORT, path, host: '127.0.0.1', headers: { host: `localhost:${PORT}` } }, (r) => { r.resume(); done(r.statusCode) }).on('error', bad).end())

test('a request is understood while the board is empty, and after an offer with nothing left', async () => {
  const c = core({ key: 'none' })
  const bodies = []
  const reply = async (_, init) => { bodies.push(JSON.parse(init.body)); return Response.json({ answers: [{ name: 'action', choice: 'draw_designs', probabilities: [{ value: 'draw_designs', probability: 0.9 }] }] }) }
  const asked = { conversation: 'Person: make them dark', latest: 'make them dark' }
  await answered(reply, async () => {
    assert.equal((await c.decide({ ...asked, stage: 'designs', board: null })).name, 'draw_designs')
    await c.decide({ ...asked, stage: 'topic', page: 'root = Col([])', title: 'Rivers', offered: true, left: [] })
  })
  assert.doesNotMatch(JSON.stringify(bodies[1].input), /has just offered/)
})

test('an address that cannot be read does not lose what was read', async () => {
  const said = 'A fact ([a](https://example.org/50%-off)). Another ([b](https://example.org/stra%DFe)). A third ([c](https://example.org/caf%C3%A9)). [d](https://%).'
  const events = [{ type: 'response.output_text.delta', delta: said }, { type: 'response.completed', response: { usage: { input_tokens: 1, output_tokens: 1 } } }]
  const r = await answered(async () => new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')), () => core({ key: 'none' }).read({ conversation: '', question: 'x' }))
  assert.deepEqual(r.sources.map((s) => s.title), ['example.org / 50%-off', 'example.org / stra%DFe', 'example.org / café'])
})

test('photos are only left out for whole words, and one that stalls does not take the others along', async () => {
  for (const t of ['File:Harbor seal at rest.jpg', 'File:Japanese maple.jpg', 'Silicon_wafer.jpg', 'File:Flagstaff.jpg']) assert.equal(skipped(t), false, t)
  for (const t of ['File:Map of Rome.png', 'Company_logo.png', 'File:Seal of Ohio.jpg', 'File:Coat_of_arms.png', 'File:Heart.svg', 'File:Icons.png']) assert.equal(skipped(t), true, t)
  const page = (n) => ({ index: n, title: `File:Photo ${n}.jpg`, imageinfo: [{ mime: 'image/jpeg', thumburl: `https://upload.wikimedia.org/${n}.jpg`, descriptionurl: `https://commons.wikimedia.org/${n}` }] })
  let seen
  const get = photos({ dir: mkdtempSync(join(tmpdir(), 'photos-')), web: async () => [], core: { choose: async ({ found }) => { seen = found.length; return { choice: 1, seen: '', kind: 'real', ms: 1 } } } })
  const reply = async (url) => {
    if (/\/w\/api/.test(url)) return Response.json({ query: { pages: /commons/.test(url) ? [page(1), page(2), page(3)] : [] } })
    return /\/2\.jpg/.test(url) ? new Response(new ReadableStream({ start: (c) => c.error(new DOMException('too slow', 'TimeoutError')) })) : new Response('picture', { headers: { 'content-type': 'image/jpeg' } })
  }
  const got = await answered(reply, () => get({ query: 'a photo', line: 'x', question: 'y' }))
  assert.equal(seen, 2)
  assert.ok(got.src)
})

test('a limit that is no amount stops the start', async () => {
  for (const LIMIT of ['1,50', '0', '-1', 'two']) {
    const p = server({ LIMIT })
    const [code] = await once(p, 'close')
    assert.equal(code, 1, LIMIT)
    assert.match(p.text, /LIMIT has to be an amount/)
  }
})

test('a broken address does not stop the server, and pictures at once stay under the limit', async () => {
  const p = server({ LIMIT: '0.5' })
  try {
    await up(p)
    assert.equal(await get('//'), 400)
    assert.equal(await get('/'), 200)
    const all = await Promise.all(Array.from({ length: 30 }, () => ask('/api/drawing', { words: 'a cup' }).then((r) => r.text())))
    const drawn = all.filter((t) => t.includes('"done"')).length
    assert.ok(drawn > 0 && Math.abs(total(p) - drawn * 0.0485) < 0.001, `${drawn} drawn, ${total(p)}`)
    assert.ok(total(p) < 0.5)
    assert.ok(all.some((t) => t.includes('spending limit')))
    // What was kept back is free again, so the rest of the money can still be used.
    assert.match(await ask('/api/drawing', { words: 'a cup' }).then((r) => r.text()), /"done"/)
  } finally { p.kill(); await once(p, 'close') }
})

test('what breaks off is paid for and is no success', async () => {
  const p = server({ LIMIT: '2' })
  try {
    await up(p)
    assert.match(await ask('/api/drawing', { words: 'this breaks off' }).then((r) => r.text()), /"look".*\n.*"error"/)
    assert.ok(total(p) > 0.04, p.text)
    const page = await ask('/api/write', { question: 'too long', conversation: '' }).then((r) => r.text())
    assert.match(page, /broke off/)
    assert.doesNotMatch(page, /"done"/)
  } finally { p.kill(); await once(p, 'close') }
})

test('a call is counted for as long as its page is there, and only known calls are allowed', async () => {
  const p = server({ LIMIT: '2', SILENT: '1' })
  try {
    await up(p)
    const { call } = await ask('/api/voice', { sdp: 'x' }).then((r) => r.json())
    assert.deepEqual(await ask('/api/allowed', { call }).then((r) => r.json()), { ok: true, known: true })
    assert.equal((await ask('/api/allowed', { call: 'from before' }).then((r) => r.json())).ok, false)
    await new Promise((f) => setTimeout(f, 2500))
    assert.match(p.text, /the page is gone/)
    assert.equal((await ask('/api/allowed', { call }).then((r) => r.json())).known, false)
    // No other site may lay the room under its own buttons.
    assert.match((await fetch(url)).headers.get('content-security-policy'), /frame-ancestors 'none'/)
  } finally { p.kill(); await once(p, 'close') }
})

test('money that is only kept back does not end a call', async () => {
  const p = server({ LIMIT: '0.1' })
  try {
    await up(p)
    const { call } = await ask('/api/voice', { sdp: 'x' }).then((r) => r.json())
    const drawing = ask('/api/drawing', { words: 'a cup' }).then((r) => r.text())
    await new Promise((f) => setTimeout(f, 80))
    assert.equal((await ask('/api/allowed', { call }).then((r) => r.json())).ok, true)
    assert.match(await ask('/api/drawing', { words: 'a cup' }).then((r) => r.text()), /spending limit/)
    await drawing
  } finally { p.kill(); await once(p, 'close') }
})

test('two places that like the same photo get two photos, also after a restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'photos-'))
  const found = ['one', 'two'].map((page) => ({ page, title: page, bytes: Buffer.from(page), credit: '' }))
  const make = () => photos({ dir, find: async () => found, web: async () => [], core: { choose: async ({ found }) => { await new Promise((f) => setTimeout(f, 20)); return { choice: found.length ? 1 : null, seen: '', kind: 'real', ms: 1 } } } })
  const at = (query) => ({ query, line: query, question: 'q' })
  const get = make()
  const got = await Promise.all([get(at('a')), get(at('b'))])
  assert.deepEqual(got.map((g) => g.page).sort(), ['one', 'two'])
  const again = make()
  await again(at('a')); await again(at('b'))
  assert.equal((await again(at('c'))).none, true)
})

test('an answer without words is not taken for a judgement', async () => {
  const refused = async () => Response.json({ output: [{ content: [{ type: 'refusal', refusal: 'no' }] }], choices: [{ message: { content: null, refusal: 'no' } }], usage: { input_tokens: 1, output_tokens: 1, prompt_tokens: 1, completion_tokens: 1 } })
  await answered(refused, async () => {
    await assert.rejects(core({ key: 'none' }).right({ words: 'x', line: 'x', picture: 'data:' }), /gave no answer/)
    await assert.rejects(designs({ key: 'none' }).check({ picture: 'data:', asked: 'x' }), /gave no answer/)
  })
  await answered(async () => new Response('<html>Bad gateway</html>', { status: 502 }), () => assert.rejects(core({ key: 'none' }).right({ words: 'x', line: 'x', picture: 'data:' }), /502/))
})
