// A stand-in for the models, so that the room can be tried without paying. It answers by simple words and draws plain pictures.
import { deflateSync } from 'node:zlib'
import { createServer } from 'node:http'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const SLOW = Number(process.env.SLOW ?? 1)
const usage = { input_tokens: 1000, input_tokens_details: { cached_tokens: 0, text_tokens: 300, image_tokens: 700 }, output_tokens: 500, output_tokens_details: { reasoning_tokens: 0 } }
export const seen = []
/** A plain picture in one colour, as a PNG. The page only needs something it can show. */
function png(rgb) {
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1 } return ~c >>> 0 }
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(8 + d.length + 4); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), 8 + d.length); return o }
  const [w, h] = [96, 60]
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8)
  const line = Buffer.concat([Buffer.from([0]), Buffer.concat(Array(w).fill(Buffer.from(rgb)))])
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(line)))), chunk('IEND', Buffer.alloc(0))]).toString('base64')
}
const COLOURS = [[214, 205, 246], [246, 217, 190], [205, 232, 216], [250, 240, 200]]
const PAGE = '<style>.w{height:100%;display:grid;place-content:center;gap:16px;justify-items:center}.f{width:340px}</style><div class="w"><section data-part="Title"><h1 id="t">Welcome back</h1></section><section data-part="Form"><label class="field f"><input aria-label="E-mail" placeholder="mara@company.com"></label></section><section data-part="Send"><button class="btn" onclick="t.textContent=\'Check your email\'">Email me a link</button></section></div>'
const EXPLAINED = '<!--{"title":"How the code works","deeper":["The one-time code","Lost devices"]}--><style>.w{height:100%;display:grid;place-content:center;gap:24px}</style><div class="w"><section data-part="Start" data-say="It begins with your e-mail address. Nothing else is asked, because there is no password."><h1>How the code works</h1></section><section data-part="Way" data-say="Then a code travels to your inbox, and only you can read it there."><svg viewBox="0 0 600 160" width="600"><rect x="10" y="40" width="160" height="70" rx="14" fill="var(--tint)"/><text x="90" y="82" text-anchor="middle" font-size="18">Address</text><rect x="420" y="40" width="160" height="70" rx="14" fill="var(--tint)"/><text x="500" y="82" text-anchor="middle" font-size="18">Inbox</text><path d="M172 75H416" stroke="var(--accent)" stroke-width="3"/></svg></section><section data-part="Try" data-say="Shall we look at what happens when a device is lost?"><button class="btn" onclick="this.textContent=\'Sent\'">Send a code</button></section></div>'
const begun = (title, n) => ({ title, lines: [{ text: 'Sign in with an e-mail', from: 'person' }, { text: 'No password', from: 'person' }, { text: 'A way back for lost devices', from: 'sophia' }], directions: ['Quiet card', 'At the table', 'Sophia greets'].map((name, i) => ({ name, idea: `Direction ${i + 1} leads with one clear thing.`, picture: `DIRECTION ${i + n} a card on a pale ground`, words: ['Welcome back'] })), next: [{ title: /home/i.test(title) ? 'Tasks' : 'Home', question: 'what should greet people first in the morning?' }] })
/** Picks an action by plain words. Only the test needs this to be right. */
function decided(q, t) {
  const words = t.match(/latest words: “([\s\S]*)”$/)?.[1].toLowerCase() ?? ''
  const rules = [[/hold on/, 'wait'], [/stop/, 'stop'], [/go on/, 'go_on'], [/explain|how does/, 'explain'], [/take it back|undo/, 'undo'], [/closer|side by side|open it|show me/, 'show'], [/keep it/, 'keep'], [/new ones|none of/, 'repaint'], [/take the|build|let's go with/, 'pick'], [/make me|begin with|start with|new .*page/, 'make'], [/change|bigger|green|black|darker|instead/, 'change'], [/mhm/, 'nothing']]
  const of = (name) => q.find((x) => x.name === name)?.choices.map((c) => c.value) ?? []
  const say = (name, choice, p = 0.9) => ({ name, choice, probabilities: of(name).map((value) => ({ value, probability: value === choice ? p : 0.02 })) })
  const want = rules.find(([r]) => r.test(words))?.[1] ?? 'talk'
  const out = [say('action', of('action').includes(want) ? want : 'talk')]
  const board = t.match(/On the board: (.*)/)?.[1] ?? ''
  const named = [...board.matchAll(/(piece \d+) “([^”]+)”/g)].filter(([, , title]) => words.includes(title.toLowerCase())).at(-1)?.[1]
  const here = named ?? t.match(/They look at (piece \d+)/)?.[1] ?? of('piece')[0]
  if (of('piece').length) out.push(say('piece', here))
  const n = /first/.test(words) ? 1 : /second|middle/.test(words) ? 2 : /third|last/.test(words) ? 3 : 0
  if (of('painting').length) out.push(say('painting', of('painting').find((x) => x === `${here} painting ${n}`) ?? of('painting').find((x) => x.endsWith(`painting ${n}`)) ?? 'none'))
  if (of('view').length) out.push(say('view', /open it/.test(words) ? 'open' : /side by side|closer/.test(words) ? 'wall' : /before/.test(words) ? 'before' : 'piece'))
  out.push({ name: 'belongs', probability: 0.9 }, { name: 'several', probability: / and also /.test(words) ? 0.9 : 0.05 })
  return out
}
export const fake = createServer(async (req, res) => {
  const parts = []; for await (const p of req) parts.push(p)
  const raw = Buffer.concat(parts)
  const json = (o, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(o))
  if (req.url.startsWith('/images/')) {
    const t = raw.toString('latin1')
    seen.push({ what: /Take the whole interface out/.test(t) ? 'clear' : /Change this screen of an app only/.test(t) ? 'repaint' : 'paint', t: t.slice(0, 4000) })
    await wait(900 * SLOW)
    if (/PAINTING BREAKS/.test(t)) return json({ error: { message: 'not this one' } }, 400)
    const n = Number(t.match(/DIRECTION (\d+)/)?.[1] ?? 3)
    return json({ usage, data: [{ b64_json: png(COLOURS[n % 4]) }] })
  }
  if (req.url.startsWith('/live/')) { seen.push({ what: 'voice' }); return json({ transport: { sdp: 'v=0 m=video 9' } }) }
  const b = JSON.parse(raw.toString())
  if (req.url.startsWith('/decisions')) { seen.push({ what: 'decide', t: b.input }); return json({ usage, answers: decided(b.questions, b.input) }) }
  const all = JSON.stringify(b.input)
  const answer = (o) => json({ status: 'completed', usage, output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(o) }] }] })
  if (!b.stream) {
    const what = b.prompt_cache_key
    seen.push({ what, t: all })
    await wait(700 * SLOW)
    if (what.endsWith('take-wishes-apart')) return answer({ wishes: all.match(/The words to take apart: ([^"]*)/)[1].split(' and also ') })
    if (what.endsWith('check-the-instructions')) return answer({ asks: [1, 2, 3].map((n) => ({ n, kept: /half of it/.test(all) ? 'partly' : 'yes', where: 'In the middle of the page.' })) })
    if (what.endsWith('change-a-screen')) return answer({ did: 'The title is larger.', edits: [{ old: '</style>', new: `h1{font-size:${60 + seen.length}px!important}</style>` }] })
    if (what.endsWith('read-a-document')) return answer({ is: 'a plan', about: 'A refit plan.', facts: [{ text: 'Four boats are in the yard', page: 1, quote: 'four boats' }], words: [], wish: '' })
    return answer({ seen: 'A greeting with one field and one button.', ok: true, problem: null, edits: [] })
  }
  const explain = all.includes('Explain this: ')
  const begin = !explain && all.includes('What the person asks for now: ')
  seen.push({ what: explain ? 'explain' : begin ? 'begin' : 'build', t: all })
  const asked = all.match(/What the person asks for now: ([^"]*)/)?.[1] ?? ''
  if (/BREAKS NOW/.test(asked)) return json({ error: { message: 'busy' } }, 400)
  const text = explain ? EXPLAINED : begin ? JSON.stringify(begun(/home/i.test(asked) ? 'Home' : /poster/i.test(asked) ? 'Poster' : 'Sign in', /home/i.test(asked) ? 1 : 0)) : PAGE
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`)
  const step = Math.ceil(text.length / 20)
  for (let i = 0; i < text.length && !res.destroyed; i += step) { send({ type: 'response.output_text.delta', delta: text.slice(i, i + step) }); await wait(60 * SLOW) }
  send({ type: 'response.completed', response: { usage, service_tier: 'default' } })
  res.end()
})
if (process.argv[1]?.endsWith('fake-openai.mjs')) fake.listen(4798, '127.0.0.1', () => console.log('stand-in ready'))
