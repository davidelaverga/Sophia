// A local test: a board in Luis's room, where Sophia makes pages with you while you talk. Runs on your own computer only.
//   OPENAI_API_KEY=... node server.mjs        then open http://localhost:4759
// Stops spending at LIMIT dollars (4 by default) each time it is started. The key stays in this process.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { basename, dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findChrome, shut } from './camera.mjs'
import { deep } from './deep.mjs'
import { designFile, frame } from './kit.mjs'
import { maker } from './make.mjs'
import { studio } from './models.mjs'
import { photos } from './photos.mjs'
import { room } from './room.mjs'
import { sources } from './sources.mjs'
import { work, writePackage } from './work.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const key = process.env.OPENAI_API_KEY
if (!key) { console.error('Set OPENAI_API_KEY first.'); process.exit(1) }
const PORT = Number(process.env.PORT ?? 4761)
const LIMIT = Number(process.env.LIMIT ?? 4)
if (!(LIMIT > 0 && LIMIT < Infinity)) { console.error(`LIMIT has to be an amount in dollars, such as 1.50. It is “${process.env.LIMIT}”.`); process.exit(1) }
if (!findChrome()) console.error('Chrome was not found. Links and the check of the screens need it. Set CHROME_PATH if it is in another place.')
const address = `http://localhost:${PORT}`

// ---------- spending ----------
const VOICE_PER_MINUTE = 0.07 // with video
const SILENT = Number(process.env.SILENT ?? 60) * 1000 // so long without a sign, and the page of a call is gone; it gives one every five seconds
const calls = new Map() // the calls that are on: since when, and when their page was last heard
const minutes = (c, to = Date.now()) => ((to - c.from) / 60000) * VOICE_PER_MINUTE
const total = () => spent + [...calls.values()].reduce((all, c) => all + minutes(c), 0)
setInterval(() => { for (const [id, c] of calls) if (Date.now() - c.heard > SILENT) { calls.delete(id); charge('voice, the page is gone', minutes(c, c.heard)) } }, 1000).unref()
let spent = 0
let held = 0 // kept back for work that is running and has not said yet what it costs
const waiting = []
const charge = (what, usd) => { spent += usd; console.log(`${what}: $${usd.toFixed(4)}, total $${total().toFixed(3)}`) }
/** Keeps an amount back, so that several things at once cannot go over the limit together. Waits for running work before it refuses. */
async function hold(usd) {
  while (total() + held + usd > LIMIT) {
    if (!held) throw new Error('The spending limit is reached. Start again with a higher LIMIT to go on.')
    await new Promise((r) => waiting.push(r))
  }
  held += usd
  let on = true
  return () => { if (!on) return; on = false; held = Math.max(0, held - usd); if (held < 1e-9) held = 0; for (const f of waiting.splice(0)) f() }
}

const fonts = JSON.parse(readFileSync(join(here, 'fonts/list.json'), 'utf8'))
const set = JSON.parse(readFileSync(join(here, 'public/icons.json'), 'utf8'))
const ask = studio({ key, charge, hold, fonts, note: (t) => console.log(t) })
const parts3d = readFileSync(join(here, 'public/kit3d.js'), 'utf8')
const make = maker({ ask, fonts, set, address, parts3d })
const at = room(ask.tools)
const beside = work({ ...ask.tools, planLines: ask.planLines })
const library = sources({ tools: ask.tools, facts: ask.facts })
/** The same keeping back for the explanations, which are refused at once instead of waiting. */
const holdNow = (usd) => {
  if (total() + held + usd > LIMIT) throw new Error('The spending limit is reached. Start again with a higher LIMIT to go on.')
  held += usd
  let on = true
  return () => { if (on) { on = false; held = Math.max(0, held - usd); for (const f of waiting.splice(0)) f() } }
}
const tell = deep({ key, charge, hold: holdNow })
const photo = photos({ core: tell, dir: join(here, 'pictures'), ...(globalThis.findPhotos && { find: globalThis.findPhotos }) })
const inside = (f) => `data:font/woff2;base64,${readFileSync(join(here, 'fonts', f)).toString('base64')}`

// ---------- what the page can ask for ----------
async function body(req) {
  const parts = []
  let n = 0
  for await (const p of req) { n += p.length; if (n > 120e6) throw new Error('This is too large. A file may have up to 40 MB.'); parts.push(p) }
  return JSON.parse(Buffer.concat(parts).toString() || '{}')
}
const answers = {
  async look(b, line, signal) { line({ done: await ask.look(b, signal) }) },
  /** Opens what the person brings: a link, or a document. */
  async link(b, line, signal) { line({ done: await library.link(b.url, (tell) => line({ tell }), signal) }) },
  async file(b, line, signal) { line({ done: await library.file(b, (tell) => line({ tell }), signal) }) },
  /** Reads what bears on a question, and says exactly what was opened for it. */
  async study(b, line, signal) { line({ done: await library.study(b, (tell) => line({ tell }), signal) }) },
  /** A new piece: the title, the lines and the directions arrive one by one. */
  async begin(b, line, signal) { await at.begin(b, line, signal); line({ done: true }) },
  async decide(b, line, signal) { line({ done: await at.decide(b, signal) }) },
  /** The program of an explanation takes in what the person brings into it. */
  async program(b, line, signal) { line({ done: await at.program(b, signal) }) },
  async aim(b, line, signal) { line({ done: await at.aim(b, signal) }) },
  async split(b, line, signal) { line({ done: await at.split(b, signal) }) },
  async paint(b, line, signal) { line({ done: await ask.paint(b, signal) }) },
  /** Builds the chosen painting: clears its place, writes the page on top, checks it and looks at it. */
  async build(b, line, signal) { await make.screen(b, line, signal); line({ end: true }) },
  /** A prototype: its flow arrives first, then the page, then what the ways through it have shown. */
  async prototype(b, line, signal) { await make.prototype(b, line, signal); line({ end: true }) },
  /** Tries a prototype again whose check never came to its end. */
  async recheck(b, line, signal) { await make.recheck(b, line, signal); line({ end: true }) },
  async remember(b, line, signal) { line({ done: await beside.remember(b, signal) }) },
  async report(b, line, signal) { line({ done: await beside.report(b, line, signal) }) },
  /** Writes the package for a coding tool into a folder of this test. Nothing is sent anywhere. */
  async package(b, line, signal) {
    const about = await beside.pack(b, signal)
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '').slice(4, 12)
    const name = `${about.title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'package'}-${stamp}`
    line({ done: { about, ...writePackage(join(here, 'packages'), name, { ...b, about, read: b.sources ?? [], fonts, at: inside, parts3d }) } })
  },
  /** What was made and said, so that it is there again after the page was loaded anew. */
  async save(b, line) { mkdirSync(join(here, 'runs'), { recursive: true }); writeFileSync(join(here, 'runs/last.json.new'), JSON.stringify(b)); renameSync(join(here, 'runs/last.json.new'), join(here, 'runs/last.json')); line({ done: true }) },
  async last(b, line) { const f = join(here, 'runs/last.json'); line({ done: existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null }) },
  async place(b, line, signal) { line({ done: await at.place(b, signal) }) },
  async seen(b, line, signal) { line({ done: await at.seen(b, signal) }) },
  async change(b, line, signal) { line({ done: await make.change(b, signal, line) }) },
  /** A page that explains something, word by word. Each of its parts is looked at before Sophia speaks about it. */
  async tell(b, line, signal) { await tell.write(b, (word) => line({ word }), signal) },
  async examine(b, line) { line({ done: await tell.look(b) }) },
  async photo(b, line) { line({ done: await photo({ query: String(b.query), line: String(b.line), question: String(b.question) }) }) },
  /** The voice runs between the page and OpenAI. The page says every five seconds that it is still there, so that its cost can be counted. */
  async voice(b, line) {
    ;(await hold(0.05))()
    const r = await at.voice(b.sdp)
    const call = randomUUID()
    calls.set(call, { from: Date.now(), heard: Date.now() })
    line({ done: { sdp: r.transport.sdp, call } })
  },
  async allowed(b, line) { const c = calls.get(b.call); if (c) c.heard = Date.now(); line({ done: { ok: Boolean(c) && total() < LIMIT, known: Boolean(c) } }) },
  async ended(b, line) { const c = calls.get(b.call); calls.delete(b.call); if (c) charge('voice', minutes(c)); line({ done: true }) },
  /** Keeps a run in this folder. Every screen becomes a file of its own that opens without this server. */
  async keep(b, line) {
    const name = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
    const dir = join(here, 'runs', name)
    mkdirSync(dir, { recursive: true })
    const { screens = [], paintings = [], look, ...rest } = b // the explanations stay in the list as text
    if (look) writeFileSync(join(dir, 'DESIGN.md'), designFile(look))
    for (const s of screens) if (/^[a-z0-9-]{1,40}$/.test(s.id)) writeFileSync(join(dir, `${s.id}.html`), frame({ look, body: s.body, fonts, at: inside, title: s.title, places: s.places, cuts: s.cuts, parts3d }))
    for (const p of paintings) if (/^[a-z0-9-]{1,40}$/.test(p.id)) writeFileSync(join(dir, `${p.id}.jpg`), Buffer.from(p.picture, 'base64'))
    writeFileSync(join(dir, 'talk.json'), JSON.stringify({ ...rest, spentUsd: Math.round(total() * 1000) / 1000 }, null, 1))
    line({ done: { name } })
  },
}
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.zip': 'application/zip' }
const hosts = [`localhost:${PORT}`, `127.0.0.1:${PORT}`]
const server = createServer(async (req, res) => {
  // Only this page may spend: a request from any other site open in the browser is refused.
  if (!hosts.includes(req.headers.host) || !URL.canParse(req.url, address)) return res.writeHead(403).end()
  const path = new URL(req.url, address).pathname
  if (req.method === 'GET') {
    const file = /^\/fonts\/[\w.-]+\.(woff2|json)$/.test(path) ? join(here, path) : path === '/kit.mjs' ? join(here, 'kit.mjs') : /^\/house\/[\w-]+\.jpg$/.test(path) ? join(here, 'public', path) : /^\/pictures\/[0-9a-f]{16}\.jpg$/.test(path) || /^\/packages\/[a-z0-9-]{1,60}\.zip$/.test(path) ? join(here, path) : join(here, 'public', basename(path) || 'index.html')
    if (!existsSync(file) || !TYPE[extname(file)]) return res.writeHead(404).end()
    // The frames of the screens have no address of their own, so fonts are open to every frame. Nothing else is.
    return res.writeHead(200, { 'content-type': TYPE[extname(file)], 'cache-control': path.startsWith('/fonts/') ? 'max-age=3600' : 'no-store', 'x-content-type-options': 'nosniff', ...(path.startsWith('/fonts/') ? { 'access-control-allow-origin': '*' } : { 'content-security-policy': "frame-ancestors 'none'" }) }).end(readFileSync(file))
  }
  const what = path.match(/^\/api\/(\w+)$/)?.[1]
  if (req.method !== 'POST' || !Object.hasOwn(answers, what ?? '') || !hosts.includes((req.headers.origin ?? '').replace('http://', ''))) return res.writeHead(403).end()
  const stop = new AbortController()
  res.on('close', () => { if (!res.writableEnded) stop.abort() })
  res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' })
  const line = (o) => { if (!res.destroyed) res.write(JSON.stringify(o) + '\n') }
  try { await answers[what](await body(req), line, stop.signal) } catch (e) { if (!stop.signal.aborted) { console.error(`${what} failed: ${e.message}`); line({ error: e.message }) } }
  res.end()
})
server.listen(PORT, '127.0.0.1', () => console.log(`Open ${address}\nSpending stops at $${LIMIT}.`))
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { await shut(); process.exit(0) })
