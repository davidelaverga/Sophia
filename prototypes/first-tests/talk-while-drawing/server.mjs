// A small local test of talking with Sophia while pictures are drawn. Runs on your own computer only.
//   OPENAI_API_KEY=... node server.mjs        then open http://localhost:4747
// Stops spending at LIMIT dollars (2 by default). The key stays in this process and never reaches the page.
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { core, session } from './core.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const key = process.env.OPENAI_API_KEY
if (!key) {
  console.error('Set OPENAI_API_KEY first.')
  process.exit(1)
}
const PORT = Number(process.env.PORT ?? 4747)
const LIMIT = Number(process.env.LIMIT ?? 2)
const VOICE_PER_MINUTE = 0.05
let spent = 0
let callFrom = null
const voice = () => (callFrom ? ((Date.now() - callFrom) / 60000) * VOICE_PER_MINUTE : 0)
const total = () => spent + voice()
const charge = (what, usd) => {
  spent += usd
  console.log(`${what}: $${usd.toFixed(4)}, total about $${total().toFixed(3)}`)
}
const guard = () => {
  if (total() >= LIMIT) throw new Error('The spending limit is reached. Start again with a higher LIMIT to go on.')
}
// fetch is read at call time so a test can put a proxy under it
const c = core({ key, charge, guard, fetch: (...a) => globalThis.fetch(...a) })

async function body(req) {
  const parts = []
  let n = 0
  for await (const p of req) {
    n += p.length
    if (n > 40e6) throw new Error('too large')
    parts.push(p)
  }
  return JSON.parse(Buffer.concat(parts).toString() || '{}')
}
const files = {
  '/': ['index.html', 'text/html'],
  '/page.js': ['page.js', 'text/javascript'],
  '/page.css': ['page.css', 'text/css'],
  '/join.js': ['join.js', 'text/javascript'],
}
const own = [`localhost:${PORT}`, `127.0.0.1:${PORT}`]

async function answer(path, b, res) {
  const json = (o) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(o))
  if (path === '/api/voice') {
    guard()
    const r = await c.voice(b.sdp, session)
    callFrom = Date.now()
    return json({ sdp: r.transport.sdp })
  }
  if (path === '/api/ended') {
    const v = voice()
    callFrom = null
    if (v) charge('voice', v)
    return json({})
  }
  if (path === '/api/allowed') return json({ ok: total() < LIMIT })
  if (path === '/api/decide') return json(await c.decide(b.conversation, b.page))
  if (path === '/api/parts') return json(await c.parts(b.picture))
  if (path === '/api/draw' || path === '/api/change') {
    res.writeHead(200, { 'content-type': 'application/x-ndjson' })
    const line = (o) => res.write(JSON.stringify(o) + '\n')
    const look = (l) => line({ look: l.b64, ms: l.ms })
    try {
      const x = path === '/api/draw' ? await c.draw(b.what, look) : await c.change(Buffer.from(b.png, 'base64'), b.part, b.change, look)
      line({ done: x.b64, ms: x.ms })
    } catch (e) {
      line({ error: e.message })
    }
    return res.end()
  }
  if (path === '/api/notes') {
    mkdirSync(join(here, 'sessions'), { recursive: true })
    const name = `sessions/${new Date().toISOString().replace(/[:.]/g, '-')}.json`
    writeFileSync(join(here, name), JSON.stringify(b, null, 1))
    return json({ name })
  }
  return res.writeHead(404).end()
}

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname
  // Only this page may spend: a request from any other site open in the browser is refused.
  if (!own.includes(req.headers.host)) return res.writeHead(403).end()
  if (req.method === 'GET') {
    const f = files[path]
    if (!f) return res.writeHead(404).end()
    return res.writeHead(200, { 'content-type': `${f[1]}; charset=utf-8`, 'cache-control': 'no-store' }).end(readFileSync(join(here, f[0])))
  }
  if (req.method !== 'POST' || !own.includes((req.headers.origin ?? '').replace('http://', ''))) return res.writeHead(403).end()
  try {
    await answer(path, await body(req), res)
  } catch (e) {
    if (res.headersSent) res.end()
    else res.writeHead(500, { 'content-type': 'application/json' }).end(JSON.stringify({ error: e.message }))
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Open http://localhost:${PORT}\nSpending stops at $${LIMIT}.`))
