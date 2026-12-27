// A local test page: Sophia explains something by voice while the page writes itself. Runs on your own computer only.
//   OPENAI_API_KEY=... node server.mjs        then open http://localhost:4752
// Stops spending at LIMIT dollars (2.8 by default) each time it is started. The key stays in this process.
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { core } from './core.mjs'
import { photos } from './photos.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const key = process.env.OPENAI_API_KEY
if (!key) {
  console.error('Set OPENAI_API_KEY first.')
  process.exit(1)
}
const PORT = Number(process.env.PORT ?? 4752)
const LIMIT = Number(process.env.LIMIT ?? 2.8)
const VOICE_PER_MINUTE = 0.07 // with video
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
const c = core({ key, charge, guard })
const picture = photos({ core: c, dir: join(here, 'pictures'), ...(globalThis.findPhotos && { find: globalThis.findPhotos }) })

async function body(req) {
  const parts = []
  let n = 0
  for await (const p of req) {
    n += p.length
    if (n > 20e6) throw new Error('too large')
    parts.push(p)
  }
  return JSON.parse(Buffer.concat(parts).toString() || '{}')
}
const files = { '/': ['index.html', 'text/html'], '/page.js': ['page.js', 'text/javascript'], '/page.css': ['page.css', 'text/css'] }
const own = [`localhost:${PORT}`, `127.0.0.1:${PORT}`]

async function answer(path, b, res) {
  const json = (o) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(o))
  if (path === '/api/write') {
    const stop = new AbortController()
    res.on('close', () => { if (!res.writableEnded) stop.abort() })
    const line = (o) => res.write(JSON.stringify(o) + '\n')
    res.writeHead(200, { 'content-type': 'application/x-ndjson' })
    try {
      if (b.sources) {
        const { notes, sources, ms } = await c.read(b, stop.signal, line)
        b.notes = [b.notes && `Read before, for the overview:\n${b.notes}`, notes].filter(Boolean).join('\n\n')
        line({ notes, sources, ms })
      }
      await c.write(b, (word) => line({ word }), stop.signal)
      line({ done: true })
    } catch (e) {
      if (!stop.signal.aborted) line({ error: e.message })
    }
    return res.end()
  }
  if (path === '/api/look') return json(await c.look(b))
  if (path === '/api/decide') return json(await c.decide(b))
  if (path === '/api/picture') return json(await picture({ query: String(b.query), line: String(b.line), question: String(b.question) }))
  if (path === '/api/voice') {
    const r = await c.voice(b.sdp)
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
  if (path === '/api/notes') {
    const name = `sessions/${new Date().toISOString().replace(/[:.]/g, '-')}`
    mkdirSync(join(here, name), { recursive: true })
    const { shots = [], ...words } = b
    writeFileSync(join(here, name, 'words-and-times.json'), JSON.stringify({ ...words, spentUsd: total() }, null, 1))
    shots.forEach((s, i) => writeFileSync(join(here, name, `page-${i + 1}.jpg`), Buffer.from(s.split(',')[1], 'base64')))
    return json({ name })
  }
  return res.writeHead(404).end()
}

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname
  // Only this page may spend: a request from any other site open in the browser is refused.
  if (!own.includes(req.headers.host)) return res.writeHead(403).end()
  if (req.method === 'GET') {
    const p = path.match(/^\/pictures\/([0-9a-f]{16}\.jpg)$/)
    const file = p ? join(here, 'pictures', p[1]) : files[path] && join(here, files[path][0])
    if (!file || !existsSync(file)) return res.writeHead(404).end()
    return res.writeHead(200, { 'content-type': p ? 'image/jpeg' : `${files[path][1]}; charset=utf-8`, 'cache-control': 'no-store' }).end(readFileSync(file))
  }
  if (req.method !== 'POST' || !own.includes((req.headers.origin ?? '').replace('http://', ''))) return res.writeHead(403).end()
  try {
    await answer(path, await body(req), res)
  } catch (e) {
    if (res.headersSent) res.end()
    else res.writeHead(500, { 'content-type': 'application/json' }).end(JSON.stringify({ error: e.message }))
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Open http://localhost:${PORT}\nSpending stops at $${LIMIT}.`))
