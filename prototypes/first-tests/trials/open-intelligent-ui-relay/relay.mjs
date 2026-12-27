// Stands between Open Intelligent UI and OpenAI on this computer, so the repo itself stays untouched.
//   OPENAI_API_KEY=... node relay.mjs      then start the repo with LLM_BASE_URL=http://127.0.0.1:4750/v1
// It does three things: holds the key, drops one setting OpenAI refuses ("reasoning", meant for OpenRouter),
// and stops spending at LIMIT dollars. It writes down times and sizes, never the key.
import { createServer } from 'node:http'
import { appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const key = process.env.OPENAI_API_KEY
if (!key) { console.error('Set OPENAI_API_KEY first.'); process.exit(1) }
const PORT = Number(process.env.PORT ?? 4750)
const LIMIT = Number(process.env.LIMIT ?? 5)
const MODEL = process.env.MODEL ?? 'gpt-6.3-astra'
const PRICE = { in: 8, cached: 0.4, write: 10, out: 40, ...JSON.parse(process.env.PRICE ?? '{}') } // dollars per million tokens
const MOST = 16000 // the repo's own cap for one answer
const log = fileURLToPath(new URL('./answers.jsonl', import.meta.url))
const worst = (body) => (body.length / 3 * PRICE.write + MOST * PRICE.out) / 1e6
let spent = 0
let held = 0 // set aside for answers still being written

createServer(async (req, res) => {
  const refuse = (code, message) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message } }))
  // Only the repo's server on this computer calls this. A page in a browser always sends an Origin, so it is refused.
  if (req.headers.origin || ![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host)) return refuse(403, 'Not allowed.')
  if (req.method !== 'POST' || req.url !== '/v1/chat/completions') return refuse(404, 'Only chat answers go through here.')
  const parts = []
  for await (const p of req) parts.push(p)
  let ask
  try { ask = JSON.parse(Buffer.concat(parts).toString()) } catch { return refuse(400, 'Not readable.') }
  if (ask.model !== MODEL) return refuse(400, `Only ${MODEL} is allowed here.`)
  delete ask.reasoning
  const body = JSON.stringify({ ...ask, stream: true, stream_options: { include_usage: true }, max_completion_tokens: MOST })
  const hold = worst(body)
  if (spent + held + hold > LIMIT) return refuse(402, `The spending limit of $${LIMIT} is reached.`)
  held += hold
  const from = performance.now()
  const stop = new AbortController()
  res.on('close', () => { if (!res.writableEnded) stop.abort() })
  let usage = null
  let first = null
  let text = ''
  try {
    const r = await globalThis.fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body, signal: stop.signal })
    if (!r.ok) { const t = await r.text(); usage = { prompt_tokens: 0, completion_tokens: 0 }; console.log(`refused ${r.status}: ${t.slice(0, 200)}`); return refuse(r.status, JSON.parse(t).error?.message ?? 'refused') }
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const dec = new TextDecoder()
    let buf = ''
    for await (const c of r.body) {
      res.write(c)
      buf += dec.decode(c, { stream: true })
      const lines = buf.split('\n')
      buf = lines.pop()
      for (const l of lines) {
        if (!l.startsWith('data: {')) continue
        const e = JSON.parse(l.slice(6))
        if (e.usage) usage = e.usage
        const d = e.choices?.[0]?.delta?.content
        if (d) { first ??= Math.round(performance.now() - from); text += d }
      }
    }
    res.end()
  } catch (e) {
    if (!res.headersSent) refuse(502, 'OpenAI could not be reached.')
    else res.end()
    console.log(`stopped: ${e.message}`)
  } finally {
    held -= hold
    // An answer broken off never reports its size, so the most it could have cost is counted.
    const cached = usage?.prompt_tokens_details?.cached_tokens ?? 0
    const written = usage?.prompt_tokens_details?.cache_write_tokens ?? 0
    const usd = usage ? ((usage.prompt_tokens - cached - written) * PRICE.in + cached * PRICE.cached + written * PRICE.write + usage.completion_tokens * PRICE.out) / 1e6 : hold
    spent += usd
    if (text) appendFileSync(log, JSON.stringify({ at: new Date().toISOString(), ask: ask.messages.at(-1).content, first, ms: Math.round(performance.now() - from), usage, usd, text }) + '\n')
    console.log(`$${usd.toFixed(4)}, total $${spent.toFixed(3)} of $${LIMIT}`)
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Ready on ${PORT}. Spending stops at $${LIMIT}.`))
