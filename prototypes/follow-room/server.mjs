// A local test page: one room where Sophia draws design directions and explains topics, by voice. Runs on your own computer only.
//   OPENAI_API_KEY=... node server.mjs        then open http://localhost:4754
// Stops spending at LIMIT dollars (2 by default) each time it is started. The key stays in this process.
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { core } from './core.mjs'
import { designs } from './designs.mjs'
import { photos } from './photos.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const key = process.env.OPENAI_API_KEY
if (!key) {
  console.error('Set OPENAI_API_KEY first.')
  process.exit(1)
}
const PORT = Number(process.env.PORT ?? 4754)
const LIMIT = Number(process.env.LIMIT ?? 2)
if (!(LIMIT > 0 && LIMIT < Infinity)) {
  console.error(`LIMIT has to be an amount in dollars, such as 1.50. It is “${process.env.LIMIT}”.`)
  process.exit(1)
}
const VOICE_PER_MINUTE = 0.07 // with video
const SILENT = Number(process.env.SILENT ?? 60) * 1000 // so long without a sign, and the page of a call is gone; it gives one every five seconds
let spent = 0
let held = 0 // kept back for work that is running and has not said yet what it costs
const calls = new Map() // the calls that are on: since when, and when their page was last heard
const minutes = (c, to = Date.now()) => ((to - c.from) / 60000) * VOICE_PER_MINUTE
const voice = () => [...calls.values()].reduce((all, c) => all + minutes(c), 0)
const total = () => spent + voice()
const charge = (what, usd) => {
  spent += usd
  console.log(`${what}: $${usd.toFixed(4)}, total about $${total().toFixed(3)}`)
}
/** Keeps a likely amount back, so that several things at once cannot go over the limit together. Returns what gives it free. */
const asking = new AsyncLocalStorage() // the answer that a request waits for
const hold = (usd) => {
  if (asking.getStore()?.destroyed) throw new Error('The page was closed, so nothing more is made for it.')
  if (total() + (usd && held + usd) >= LIMIT) throw new Error('The spending limit is reached. Start again with a higher LIMIT to go on.')
  held += usd
  let on = true
  return () => { if (on) held -= usd; on = false }
}
/** A page that was closed or crashed does not say that its call is over. */
setInterval(() => {
  for (const [id, call] of calls) if (Date.now() - call.heard > SILENT) {
    calls.delete(id)
    charge('voice, the page is gone', minutes(call, call.heard))
  }
}, 1000).unref()
const c = core({ key, charge, hold })
const d = designs({ key, charge, hold })
const picture = photos({ core: c, dir: join(here, 'pictures'), ...(globalThis.findPhotos && { find: globalThis.findPhotos }) })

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
  if (path === '/api/read') return json(await c.read(b, undefined))
  if (path === '/api/look') return json(await c.look(b))
  if (path === '/api/decide') return json(await c.decide(b))
  if (path === '/api/act') return json(await d.act(b))
  if (path === '/api/check') return json(await d.check(b))
  if (path === '/api/parts') return json(await d.parts(b.picture))
  if (path === '/api/drawing') {
    res.writeHead(200, { 'content-type': 'application/x-ndjson' })
    const line = (o) => res.write(JSON.stringify(o) + '\n')
    const look = (l) => line({ look: l.b64, ms: l.ms })
    const from = b.from && Buffer.from(b.from, 'base64')
    try {
      const x = b.part ? await d.part(from, b.part, b.words, look)
        : b.whole ? await d.whole(from, b.words, look)
        : from ? await d.vary(from, b.words, look)
        : await d.draw(b.words, look)
      line({ done: x.b64, ms: x.ms })
    } catch (e) {
      line({ error: e.message })
    }
    return res.end()
  }
  if (path === '/api/picture') return json(await picture({ query: String(b.query), line: String(b.line), question: String(b.question) }))
  if (path === '/api/voice') {
    const r = await c.voice(b.sdp)
    const call = randomUUID()
    if (!res.destroyed) calls.set(call, { from: Date.now(), heard: Date.now() })
    return json({ sdp: r.transport.sdp, call })
  }
  if (path === '/api/ended') {
    const on = calls.get(b.call)
    calls.delete(b.call)
    if (on) charge('voice', minutes(on))
    return json({})
  }
  if (path === '/api/allowed') {
    // A call this server does not know began before it was started again, so nobody would count it.
    const call = calls.get(b.call)
    if (call) call.heard = Date.now()
    return json({ ok: Boolean(call) && total() < LIMIT, known: Boolean(call) })
  }
  if (path === '/api/notes') {
    const name = `sessions/${new Date().toISOString().replace(/[:.]/g, '-')}`
    mkdirSync(join(here, name), { recursive: true })
    const { shots = [], pictures = [], ...words } = b
    writeFileSync(join(here, name, 'words-and-times.json'), JSON.stringify({ ...words, spentUsd: total() }, null, 1))
    for (const p of pictures) if (/^[A-Z]-(first|now)$/.test(p.name)) writeFileSync(join(here, name, `${p.name}.jpg`), Buffer.from(p.jpeg, 'base64'))
    shots.forEach((s, i) => writeFileSync(join(here, name, `page-${i + 1}.jpg`), Buffer.from(s.split(',')[1], 'base64')))
    return json({ name })
  }
  return res.writeHead(404).end()
}

createServer(async (req, res) => {
  // Only this page may spend: a request from any other site open in the browser is refused.
  if (!own.includes(req.headers.host)) return res.writeHead(403).end()
  if (!URL.canParse(req.url, 'http://x')) return res.writeHead(400).end()
  const path = new URL(req.url, 'http://x').pathname
  if (req.method === 'GET') {
    const p = path.match(/^\/pictures\/([0-9a-f]{16}\.jpg)$/)
    const file = p ? join(here, 'pictures', p[1]) : files[path] && join(here, files[path][0])
    if (!file || !existsSync(file)) return res.writeHead(404).end()
    return res.writeHead(200, { 'content-type': p ? 'image/jpeg' : `${files[path][1]}; charset=utf-8`, 'cache-control': 'no-store', 'content-security-policy': "frame-ancestors 'none'" }).end(readFileSync(file))
  }
  if (req.method !== 'POST' || !own.includes((req.headers.origin ?? '').replace('http://', ''))) return res.writeHead(403).end()
  try {
    const b = await body(req)
    await asking.run(res, () => answer(path, b, res))
  } catch (e) {
    if (res.headersSent) res.end()
    else res.writeHead(500, { 'content-type': 'application/json' }).end(JSON.stringify({ error: e.message }))
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Open http://localhost:${PORT}\nSpending stops at $${LIMIT}.`))
