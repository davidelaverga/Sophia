// A local test page: bring a picture, a PDF and a link, and get real screens in their look. Runs on your own computer only.
//   OPENAI_API_KEY=... node server.mjs        then open http://localhost:4755
// Stops spending at LIMIT dollars (2.50 by default) each time it is started. The key stays in this process.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { basename, dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findChrome, shut, visit } from './camera.mjs'
import { designFile, frame } from './kit.mjs'
import { maker } from './make.mjs'
import { studio } from './models.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const key = process.env.OPENAI_API_KEY
if (!key) { console.error('Set OPENAI_API_KEY first.'); process.exit(1) }
const PORT = Number(process.env.PORT ?? 4755)
const LIMIT = Number(process.env.LIMIT ?? 2.5)
if (!(LIMIT > 0 && LIMIT < Infinity)) { console.error(`LIMIT has to be an amount in dollars, such as 1.50. It is “${process.env.LIMIT}”.`); process.exit(1) }
if (!findChrome()) console.error('Chrome was not found. Links and the check of the screens need it. Set CHROME_PATH if it is in another place.')
const address = `http://localhost:${PORT}`

// ---------- spending ----------
let spent = 0
let held = 0 // kept back for work that is running and has not said yet what it costs
const waiting = []
const charge = (what, usd) => { spent += usd; console.log(`${what}: $${usd.toFixed(4)}, total $${spent.toFixed(3)}`) }
/** Keeps an amount back, so that several things at once cannot go over the limit together. Waits for running work before it refuses. */
async function hold(usd) {
  while (spent + held + usd > LIMIT) {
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
const make = maker({ ask, fonts, set, address })
const inside = (f) => `data:font/woff2;base64,${readFileSync(join(here, 'fonts', f)).toString('base64')}`

// ---------- what the page can ask for ----------
async function body(req) {
  const parts = []
  let n = 0
  for await (const p of req) { n += p.length; if (n > 60e6) throw new Error('This is too large. A file may have up to 40 MB.'); parts.push(p) }
  return JSON.parse(Buffer.concat(parts).toString() || '{}')
}
const answers = {
  async look(b, line, signal) { line({ done: await ask.look(b, signal) }) },
  async facts(b, line, signal) { line({ done: await ask.facts(b, signal) }) },
  async visit(b, line) { line({ done: await visit(b.url, (tell) => line({ tell })) }) },
  async blend(b, line, signal) { line({ done: await ask.blend(b, signal) }) },
  async read(b, line, signal) { line({ done: await ask.read(b, signal) }) },
  async change(b, line, signal) { line({ done: await make.change(b, signal) }) },
  async plan(b, line, signal) { line({ done: await ask.plan(b, signal) }) },
  /** Paints every page of every direction. The first page of a direction shows the others which place they belong to. */
  async paint({ directions, pages, device, product, pictures }, line, signal) {
    await Promise.all(directions.map(async (d, n) => {
      const one = async (i, like) => {
        const painting = { ...(d.paintings.find((p) => p.page === pages[i]) ?? d.paintings[i] ?? { picture: `${d.idea} ${d.scene}`, words: [product] }), page: pages[i] }
        const { picture } = await ask.paint({ painting, product, pictures, like, device }, signal)
        line({ n, i, picture })
        return picture
      }
      try { const first = await one(0); await Promise.all(pages.slice(1).map((_, i) => one(i + 1, first))) } catch (e) { if (signal.aborted) return; console.error(`Painting ${n + 1} did not arrive: ${e.message}`); line({ n, error: e.message }) }
    }))
  },
  /** All screens at once over one connection. One that fails does not stop the others. */
  async screens(b, line, signal) {
    await Promise.all(b.jobs.map(({ id, ...job }) => make.screen({ ...b.shared, ...job }, (o) => line({ id, ...o }), signal).catch((e) => { if (signal.aborted) return; console.error(`Screen ${id} did not arrive: ${e.message}${e.cause ? ` (${e.cause.code ?? e.cause.message})` : ''}`); line({ id, error: e.message }) })))
  },
  /** Keeps a run in this folder. Every screen becomes a file of its own that opens without this server. */
  async keep(b, line) {
    const name = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
    const dir = join(here, 'runs', name)
    mkdirSync(dir, { recursive: true })
    const { screens = [], pictures = [], paintings = [], look, ...rest } = b
    if (look) writeFileSync(join(dir, 'DESIGN.md'), designFile(look))
    for (const s of screens) if (/^[a-z0-9-]{1,40}$/.test(s.id)) writeFileSync(join(dir, `${s.id}.html`), s.html ? own(s.html) : frame({ look, body: s.body, fonts, at: inside, title: s.title, places: s.places }))
    pictures.forEach((p, i) => writeFileSync(join(dir, `reference-${i + 1}.jpg`), Buffer.from(p.split(',').pop(), 'base64')))
    paintings.forEach((d, n) => d.pictures.forEach((p, i) => { if (p) writeFileSync(join(dir, `painting-${n + 1}-${i + 1}.jpg`), Buffer.from(p, 'base64')) }))
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...rest, look, paintings: paintings.map(({ name, error }) => ({ name, error })), screens: screens.map(({ html, body: _, code: __, places: ___, ...s }) => s), spentUsd: Math.round(spent * 1000) / 1000 }, null, 1))
    line({ done: { name } })
  },
}
/** The fonts of a page that was written as a whole come along inside the file. */
const own = (html) => html.replaceAll(new RegExp(`${address}/fonts/([\\w.-]+)`, 'g'), (_, f) => inside(f))

const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }
const hosts = [`localhost:${PORT}`, `127.0.0.1:${PORT}`]
const server = createServer(async (req, res) => {
  // Only this page may spend: a request from any other site open in the browser is refused.
  if (!hosts.includes(req.headers.host) || !URL.canParse(req.url, address)) return res.writeHead(403).end()
  const path = new URL(req.url, address).pathname
  if (req.method === 'GET') {
    const file = /^\/fonts\/[\w.-]+\.(woff2|json)$/.test(path) ? join(here, path) : path === '/kit.mjs' ? join(here, 'kit.mjs') : join(here, 'public', basename(path) || 'index.html')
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
