// What is built, designed and explained comes from the board's own program (prototypes/board), a server of its own on this computer. The page asks
// this server alone, which has looked at who asks before anything comes here (server.mjs); it is passed on as it is, and so is the answer, a line
// at a time. So the board goes on refusing everyone but its own page, and keeps its own limit of what it may spend.
import { request } from 'node:http'

const PORT = Number(process.env.BOARD_PORT ?? 4761)
const HOST = `localhost:${String(PORT)}`
/** What its page is made of, and what it made: nothing else of its folder is asked for. */
const FILE =
  /^\/board(\/(?:[\w-]+\.(?:m?js|css|json)|fonts\/[\w.-]+\.(?:woff2|json)|packages\/[a-z0-9-]{1,60}\.zip|house\/[\w-]+\.jpg))$/u
/** The photos of an explanation have their address from the board. */
const PICTURE = /^\/(?:pictures\/[0-9a-f]{16}|house\/[\w-]+)\.jpg$/u
const ASKED = /^\/board(\/api\/[a-z]+)$/u
const KEPT = ['content-type', 'cache-control', 'x-content-type-options', 'access-control-allow-origin']
const NOT_THERE = 'The program that builds and explains is not running on this computer.'

/** Whose it is by its address: null where it is none of the board's. */
export function boardPath(method, path) {
  if (method === 'POST') return ASKED.exec(path)?.[1] ?? null
  return FILE.exec(path)?.[1] ?? (PICTURE.test(path) ? path : null)
}
export function passes(req, res, path) {
  const isAsked = req.method === 'POST'
  const headers = { host: HOST, ...(isAsked && { origin: `http://${HOST}`, 'content-type': 'application/json' }) }
  const on = request({ host: '127.0.0.1', port: PORT, method: req.method, path, headers }, (is) => {
    const kept = KEPT.filter((name) => is.headers[name] !== undefined).map((name) => [name, is.headers[name]])
    res.writeHead(is.statusCode ?? 502, Object.fromEntries(kept))
    is.pipe(res)
  })
  on.on('error', () => {
    if (res.destroyed) return
    if (res.headersSent) return res.end()
    // As the board itself says what went wrong, in a line of its own.
    if (isAsked)
      res.writeHead(200, { 'content-type': 'application/x-ndjson' }).end(`${JSON.stringify({ error: NOT_THERE })}\n`)
    else res.writeHead(404).end()
  })
  // Whoever asked is gone: the work for it ends there as well.
  res.on('close', () => on.destroy())
  req.pipe(on)
}
