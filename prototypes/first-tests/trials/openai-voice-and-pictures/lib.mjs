import { appendFileSync, readFileSync, existsSync } from 'node:fs'
import { EnvHttpProxyAgent, setGlobalDispatcher, fetch, FormData } from 'undici'

setGlobalDispatcher(new EnvHttpProxyAgent({ headersTimeout: 280000, bodyTimeout: 280000 }))
export { fetch }
export const LIMIT = 4.6
const LEDGER = '/tmp/oa/ledger.jsonl'

export function spent() {
  if (!existsSync(LEDGER)) return 0
  return readFileSync(LEDGER, 'utf8').trim().split('\n').filter(Boolean).reduce((s, l) => s + JSON.parse(l).usd, 0)
}
export function charge(what, usd, extra = {}) {
  appendFileSync(LEDGER, JSON.stringify({ at: new Date().toISOString(), what, usd, ...extra }) + '\n')
}
export function guard(need = 0) {
  const s = spent()
  if (s + need > LIMIT) throw new Error('spending stop at ' + s.toFixed(3))
}
export const H = { authorization: 'Bearer ' + (process.env.OPENAI_API_KEY ?? 'added-by-proxy') }

function imageUsd(u) {
  const d = u.input_tokens_details ?? {}
  return ((d.text_tokens ?? u.input_tokens) * 5 + (d.image_tokens ?? 0) * 8 + u.output_tokens * 30) / 1e6
}

/** Calls the Images API in streaming mode. Returns times in ms from the send, and the pictures. */
export async function image(path, fields, files = {}, need = 0.08) {
  guard(need)
  const t0 = performance.now()
  let body
  const headers = { ...H }
  if (path === 'edits') {
    body = new FormData()
    for (const [k, v] of Object.entries(fields)) body.append(k, String(v))
    for (const [k, v] of Object.entries(files)) body.append(k, new Blob([v.data], { type: v.type }), v.name)
  } else {
    body = JSON.stringify(fields)
    headers['content-type'] = 'application/json'
  }
  const r = await fetch('https://api.openai.com/v1/images/' + path, { method: 'POST', headers, body })
  if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 400))
  const looks = []
  let final = null
  let usage = null
  let buf = ''
  const dec = new TextDecoder()
  for await (const c of r.body) {
    buf += dec.decode(c, { stream: true })
    let i
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const data = buf.slice(0, i).split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('')
      buf = buf.slice(i + 2)
      if (!data || data === '[DONE]') continue
      const e = JSON.parse(data)
      const ms = Math.round(performance.now() - t0)
      if (e.type?.endsWith('partial_image')) looks.push({ ms, data: Buffer.from(e.b64_json, 'base64') })
      else if (e.type?.endsWith('.completed')) {
        final = { ms, data: Buffer.from(e.b64_json, 'base64') }
        usage = e.usage
      } else if (e.type === 'error' || e.error) throw new Error(JSON.stringify(e).slice(0, 400))
    }
  }
  if (!final) throw new Error('no final picture')
  const usd = imageUsd(usage)
  charge(`image ${path} ${fields.model} ${fields.quality}/${fields.complexity ?? 'default'}`, usd, { usage, ms: final.ms })
  return { looks, final, usage, usd }
}
