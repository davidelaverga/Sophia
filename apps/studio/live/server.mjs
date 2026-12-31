// The live space on one's own computer: Luis's page as it is built (vite.live.config.ts), and behind it what asks the models.
//   OPENAI_API_KEY=... node server.mjs        then open http://localhost:4762
// With GOOGLE_MAPS_API_KEY routes, trains, places and the hours of the sky are Google's (travel.mjs); without it no train is known.
// It stops spending at LIMIT dollars each time it is started. The key stays in this process, and nothing goes to anyone but OpenAI,
// except the places of a trip to those who know the way and the weather, and a mail the person sends themselves with a press, where it was started with RESEND_API_KEY too (mail.mjs).
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { asker } from './ask.mjs'
import { boardPath, passes } from './board.mjs'
import { followsBoard, Pages } from './board-results.mjs'
import { asksKey } from './google-key.mjs'
import { mailer } from './mail.mjs'
import { calendarFile } from './plan-rules.mjs'
import { ResultsService } from './results.mjs'
import { traveller } from './travel.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const stops = (why) => {
  console.error(why)
  process.exit(1)
}
const key = process.env.OPENAI_API_KEY ?? stops('Set OPENAI_API_KEY first.')
const PORT = 4762
/** Whoever pays may let it spend more without giving the key again: so many dollars more from its next start on, written in runs/more. */
const more = () => {
  try {
    return Math.max(0, Number(readFileSync(join(here, 'runs', 'more'), 'utf8').trim()) || 0)
  } catch {
    return 0
  }
}
const LIMIT = Number(process.env.LIMIT ?? 2) + more()
if (!(LIMIT > 0 && LIMIT < Infinity))
  stops(`LIMIT has to be an amount in dollars, such as 1.50. It is "${String(process.env.LIMIT)}".`)
const PAGE = join(here, process.env.PAGE ?? 'page')
if (!existsSync(join(PAGE, 'live.html')))
  stops('The page is not built yet: pnpm exec vite build --config vite.live.config.ts')

/* ── What it costs ── */
const VOICE_A_MINUTE = 0.07
/** So long without a sign, and the page of a call is gone: it gives one every five seconds. */
const SILENT = 30_000
const calls = new Map()
let [spent, held] = [0, 0]
const costs = ({ from }, to = Date.now()) => ((to - from) / 60_000) * VOICE_A_MINUTE
const total = () => spent + [...calls.values()].reduce((all, call) => all + costs(call), 0)
const charge = (what, usd) => {
  spent += usd
  console.log(`${what}: $${usd.toFixed(4)}, total $${total().toFixed(3)}`)
}
/** Kept back while something runs, so that several at once don't go over the limit together. */
const hold = (usd) => {
  if (total() + held + usd > LIMIT) throw new Error('The spending limit of this test is reached')
  held += usd
  return () => (held = Math.max(0, held - usd))
}
setInterval(() => {
  for (const [id, call] of calls)
    if (Date.now() - call.heard > SILENT) {
      calls.delete(id)
      charge('voice, the page is gone', costs(call, call.heard))
    }
}, 1000).unref()

/* ── What the page may ask for ── */
let maps = (process.env.GOOGLE_MAPS_API_KEY ?? '').trim()
/** Who asks for the sign-in with Google Calendar: no secret, it is seen in Google's own window. What Google then gives stays in the page. */
const client = (process.env.GOOGLE_CLIENT_ID ?? '').trim()
const asksAll = () =>
  asker({ key, charge, hold, travel: traveller({ key: maps, note: console.log }), maps, note: console.log })
let ask = asksAll()
/** All a model or a service is asked for; with another key for Google these are others from then on. */
const ASKED = [
  'decide',
  'write',
  'change',
  'answer',
  'note',
  'means',
  'moved',
  'scene',
  'seen',
  'paint',
  'lettering',
  'trip',
  'found',
  'plan',
  'moves',
  'replan',
  'list',
  'carry',
  'look',
  'promised',
  'weather',
  'week',
  'brief',
  'spots',
  'ways',
  'retrip',
  'changes',
  'photos',
  'route',
  'way',
  'relief',
  'stops',
  'options',
  'site',
  'embeds',
]
let window = null
const answers = {
  ...Object.fromEntries(ASKED.map((what) => [what, (...is) => ask[what](...is)])),
  /** The map itself is drawn in the page, by Google's own script, which needs the key there. It goes to this page alone. */
  map: () => ({ key: maps }),
  google: () => ({ client: /^[\w-]+\.apps\.googleusercontent\.com$/u.test(client) ? client : '' }),
  /** A window on this computer asks for the key while everything goes on; the page only hears whether Google takes it. */
  async connects() {
    window ??= asksKey().finally(() => (window = null))
    const { key: is, takes, says } = await window
    if (is !== '') {
      maps = is
      ask = asksAll()
    }
    return { isThere: maps !== '', takes, says }
  },
  /** The plan as a file that any calendar opens. */
  calendar: ({ plan }) => ({ file: calendarFile(plan) }),
  mail: async (asked, signal) => ({ ...(await ask.mail(asked, signal)), sends: Boolean(process.env.RESEND_API_KEY) }),
  /** Only ever asked for by a press on Send. */
  send: mailer({ key: process.env.RESEND_API_KEY, folder: join(here, 'runs', 'mail') }),
  async voice({ sdp, alone }) {
    hold(0.05)()
    const { transport } = await ask.voice(sdp, alone === true)
    const call = randomUUID()
    calls.set(call, { from: Date.now(), heard: Date.now() })
    return { sdp: transport.sdp, call }
  },
  /** The page is still there, and may go on. */
  goes({ call }) {
    const is = calls.get(call)
    if (is) is.heard = Date.now()
    return { ok: is !== undefined && total() < LIMIT, known: is !== undefined }
  },
  ended({ call }) {
    const is = calls.get(call)
    calls.delete(call)
    if (is) charge('voice', costs(is))
    return {}
  },
  /** What was said and made, as text in this folder, to be looked at after a test. No sound. */
  keep(all) {
    const name = `${new Date().toISOString().slice(0, 19).replaceAll(/[:T]/gu, '-')}.json`
    mkdirSync(join(here, 'runs'), { recursive: true })
    writeFileSync(join(here, 'runs', name), JSON.stringify({ ...all, spentUsd: Number(total().toFixed(3)) }, null, 1))
    return { name }
  },
}

const TYPE = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.glb': 'model/gltf-binary',
}
/** By this name, for Google signs nobody in to a page that is only known by its number. */
const address = `http://localhost:${String(PORT)}`
/** A picture goes along where it has to be changed. */
const MOST = 6e6
async function bodyOf(req) {
  let all = ''
  for await (const part of req) {
    all += part
    if (all.length > MOST) throw new Error('That is too much at once')
  }
  return JSON.parse(all || '{}')
}
function serves(path, res) {
  // The synthetic sign-in of the fixture page: nobody has an account here.
  if (path.startsWith('/synthetic-auth/'))
    return res.writeHead(404, { 'content-type': 'application/json' }).end('{"code":404,"msg":"Nothing here"}')
  const file = normalize(join(PAGE, extname(path) ? path : 'live.html'))
  if (!file.startsWith(PAGE + sep) || !TYPE[extname(file)] || !existsSync(file)) return res.writeHead(404).end()
  const kept = path.startsWith('/assets/') ? 'max-age=3600' : 'no-store'
  return res
    .writeHead(200, {
      'content-type': TYPE[extname(file)],
      'cache-control': kept,
      'x-content-type-options': 'nosniff',
      'content-security-policy': "frame-ancestors 'none'",
    })
    .end(readFileSync(file))
}
/* What the board made, as a service of results has it (results.mjs): the table of `self=results`. */
const pages = new Pages(`${address}/results/pages`)
const results = new ResultsService({ file: join(here, 'runs', 'results.json') })
const board = process.env.SOPHIA_BOARD
if (board && existsSync(board))
  followsBoard(board, results, pages).catch((e) => console.error(`What the board made isn’t followed: ${e.message}`))
function servesResults(req, res, path) {
  if (req.method === 'GET' && path.startsWith('/pages/')) return pages.handles(path.slice('/pages/'.length), res)
  if (req.method !== 'GET' && req.headers.origin !== address) return false
  // Whoever asked went away in the middle of it.
  return results.handles(req, res, path).catch(() => {
    res.destroy()
    return true
  })
}
async function handles(req, res) {
  // Only this page may spend: whatever another site in the browser asks is refused.
  if (req.headers.host !== `localhost:${String(PORT)}`)
    return req.headers.host === `127.0.0.1:${String(PORT)}` && req.method === 'GET'
      ? res.writeHead(302, { location: address }).end()
      : res.writeHead(403).end()
  const path = new URL(req.url ?? '/', address).pathname
  const asked = boardPath(req.method, path)
  if (asked !== null && (req.method === 'GET' || req.headers.origin === address)) return passes(req, res, asked)
  if (path.startsWith('/results/') && (await servesResults(req, res, path.slice('/results'.length)))) return
  if (req.method === 'GET' || req.method === 'HEAD') return serves(path, res)
  const what = /^\/live\/(\w+)$/u.exec(path)?.[1] ?? ''
  if (req.method !== 'POST' || !Object.hasOwn(answers, what) || req.headers.origin !== address)
    return res.writeHead(403).end()
  const stop = new AbortController()
  res.on('close', () => {
    if (!res.writableEnded) stop.abort()
  })
  const says = (status, value) => {
    if (!res.destroyed)
      res
        .writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
        .end(JSON.stringify(value))
  }
  /** What comes on the way, a line each; from the first one on the answer is lines as well. */
  const came = (value) => {
    if (res.destroyed) return
    if (!res.headersSent) res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' })
    res.write(`${JSON.stringify(value)}\n`)
  }
  try {
    const is = await answers[what](await bodyOf(req), stop.signal, came)
    if (res.headersSent) res.end(JSON.stringify(is))
    else says(200, is)
  } catch (e) {
    if (stop.signal.aborted) return
    console.error(`${what} failed: ${e.message}`)
    if (res.headersSent) return res.end(JSON.stringify({ error: e.message }))
    says(502, { error: e.message })
  }
}
/** The name stands for either of these on one's own computer; the second is not there on all of them. */
const second = createServer(handles).on('error', () => undefined)
createServer(handles).listen(PORT, '127.0.0.1', () => {
  second.listen(PORT, '::1')
  console.log(`Open ${address}\nSpending stops at $${String(LIMIT)}.`)
})
