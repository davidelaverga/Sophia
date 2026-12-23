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
    const [code] = await once(p, 'exit')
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
    const url = `http://localhost:${PORT}`
    const all = await Promise.all(Array.from({ length: 30 }, () => fetch(`${url}/api/drawing`, { method: 'POST', headers: { origin: url }, body: '{"words":"a cup"}' }).then((r) => r.text())))
    const drawn = all.filter((t) => t.includes('"done"')).length
    assert.ok(drawn > 0 && drawn * 0.0485 < 0.5, `${drawn} drawn`)
    assert.ok(all.some((t) => t.includes('spending limit')))
    // What was kept back is free again, so the rest of the money can still be used.
    assert.match(await fetch(`${url}/api/drawing`, { method: 'POST', headers: { origin: url }, body: '{"words":"a cup"}' }).then((r) => r.text()), /"done"/)
  } finally { p.kill() }
})
