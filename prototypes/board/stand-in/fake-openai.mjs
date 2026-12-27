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
/** A small explanation in the page language: words, a drawing that a control changes, words, and an offer. */
const EXPLAINED = (title, plan) => `root = Col([intro,way,end])
intro = Col([Title("${title}"),Text("Two parts have to agree before anything changes: the room that shows it and the server that keeps it.")])
// SAY {"part":"intro","say":"In short, two parts have to agree before anything on the board changes."}
way = Col([Title("The way of one change"),Text("Switch between the steps and watch where the change is."),control,drawing,Text("Nobody waits for the slow part, because the room shows the change first.")])
$step = "0"
control = SegmentedControl($step,[{label:"1. Asked",value:"0"},{label:"2. Kept",value:"1"},{label:"3. Shown",value:"2"}],true)
x = $step == "0" ? 90 : $step == "1" ? 380 : 670
drawing = Svg([Rect(20,60,140,80,"#f1f5f9","#cbd5e1",1,1,10),SvgText("Room",90,105,15,"#172b41","middle"),Rect(310,60,140,80,"#f1f5f9","#cbd5e1",1,1,10),SvgText("Server",380,105,15,"#172b41","middle"),Rect(600,60,140,80,"#f1f5f9","#cbd5e1",1,1,10),SvgText("Everyone",670,105,15,"#172b41","middle"),Circle(x,170,12,"#5b45c9")],"0 0 760 200","A change on its way")
// SAY {"part":"way","say":"First somebody asks for the change in the room.","set":{"$step":"0"}}
// SAY {"part":"way","say":"Then the server keeps it, so that it is not lost.","set":{"$step":"1"}}
// SAY {"part":"way","say":"And then everyone in the room sees the same thing.","set":{"$step":"2"}}
end = Col([Title("What it takes"),Text("The hard part is the order: two people can ask for something in the same moment.")])
// SAY {"part":"end","say":"The hard part is the order, when two people ask in the same moment."}
// BOX {"part":"way","box":"Server","say":"The server is the only place that decides which change came first."}
// NEXT ${JSON.stringify({ ...(plan && { plan }), say: plan ? `Shall we go deeper, into ${plan[0].title.toLowerCase()}?` : 'That was this part. Is anything still open?' })}`
const PLAN = [{ title: 'The order of changes', about: 'What happens when two people ask at once?' }, { title: 'When the line breaks', about: 'What is shown when somebody loses the connection?' }]
const REWRITTEN = `// SAY {"part":"intro","say":"Sure, I am making that part shorter."}
end = Col([Title("What it takes"),Text("The hard part is the order.")])
// SAY {"part":"end","say":"Now it is only one sentence."}`
const begun = (title, n) => ({ title, makes: /poster|picture/i.test(title) ? 'picture' : 'page', lines: [{ text: 'Sign in with an e-mail', from: 'person' }, { text: 'No password', from: 'person' }, { text: 'A way back for lost devices', from: 'sophia' }], directions: ['Quiet card', 'At the table', 'Sophia greets'].map((name, i) => ({ name, idea: `Direction ${i + 1} leads with one clear thing.`, picture: `DIRECTION ${i + n} a card on a pale ground`, words: ['Welcome back'] })), next: [{ title: /home/i.test(title) ? 'Tasks' : 'Home', question: 'what should greet people first in the morning?' }] })
/** Picks an action by plain words. Only the test needs this to be right. */
function decided(q, t) {
  const words = t.match(/latest words: “([\s\S]*)”$/)?.[1].toLowerCase() ?? ''
  const rules = [[/hold on|wait for me/, 'wait'], [/help me design/, 'ask_back'], [/tell me again|once more/, 'tell_again'], [/go deeper/, 'go_deeper'], [/are you building|how far/, 'still_coming'], [/stop/, 'stop'], [/go on/, 'go_on'], [/show me the|open it|closer|side by side/, 'show'], [/explain|how does/, 'explain'], [/take it back|undo/, 'undo'], [/keep it/, 'keep'], [/new ones|none of/, 'repaint'], [/take the|build|let's go with/, 'pick'], [/make me|begin with|start with|new .*page|directions/, 'make'], [/change|bigger|shorter|green|black|darker|instead/, 'change'], [/mhm/, 'nothing']]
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
  if (of('sort').length) out.push(say('sort', /diagram|architecture|explanation/.test(words) ? 'explanation' : /designs|directions/.test(words) ? 'designs' : 'unnamed'))
  if (of('part').length) out.push(say('part', of('part')[0]))
  const brought = !/Brought by the person, to read or look at: nothing/.test(t)
  out.push({ name: 'needs', probability: /repository|my document|website/.test(words) && !brought ? 0.9 : 0.05 }, { name: 'uses', probability: brought && /repository|my document|website/.test(words) ? 0.9 : 0.05 }, { name: 'research', probability: /research|look up/.test(words) ? 0.9 : 0.05 }, say('depth', /code|engineering/.test(words) ? 'technical' : 'everyday'))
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
  const all = JSON.stringify(b.input ?? b.messages)
  if (req.url.startsWith('/chat/')) { // somebody looks at one part of an explanation, or at photos
    seen.push({ what: 'examine', t: all.slice(-4000) })
    await wait(400 * SLOW)
    return json({ usage: { prompt_tokens: 1000, completion_tokens: 100 }, choices: [{ message: { content: JSON.stringify({ seen: 'It is all there.', ok: true, problem: null, edits: [], choice: null, kind: 'scene', again: null, draw: 'A quiet harbour' }) } }] })
  }
  const answer = (o) => json({ status: 'completed', usage, output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(o) }] }] })
  if (!b.stream) {
    const what = b.prompt_cache_key
    seen.push({ what, t: all })
    await wait(700 * SLOW)
    if (what.endsWith('take-wishes-apart')) return answer({ wishes: all.match(/The words to take apart: ([^"]*)/)[1].split(' and also ') })
    if (what.endsWith('check-the-instructions')) return answer({ asks: [1, 2, 3].map((n) => ({ n, kept: /half of it/.test(all) ? 'partly' : 'yes', where: 'In the middle of the page.' })) })
    if (what.endsWith('change-a-screen')) return answer({ did: 'The title is larger.', edits: [{ old: '</style>', new: `h1{font-size:${60 + seen.length}px!important}</style>` }] })
    if (what.endsWith('read-a-document')) return answer({ is: 'a plan', about: 'A refit plan.', facts: [{ text: 'Four boats are in the yard', page: 1, quote: 'four boats' }], words: [], wish: '' })
    if (what.endsWith('choose-what-to-open')) return answer({ paths: ['README.md'], search: ['room'] })
    if (what.endsWith('find-the-place')) return answer(/make it night/.test(all) ? { whole: true, changes: [{ part: 'the light', x0: 0, y0: 0, x1: 1, y1: 1, change: 'It is night.' }] } : { whole: false, changes: [{ part: 'the title', x0: 0.1, y0: 0.1, x1: 0.4, y1: 0.3, change: /half of it/.test(all) ? 'half of it' : 'The title is larger.' }] })
    if (what.endsWith('look-at-a-change')) return answer(/half of it/.test(all) ? { seen: 'The title is as before.', ok: false, problem: 'The title did not change.' } : { seen: 'The title is larger.', ok: true, problem: null })
    return answer({ seen: 'A greeting with one field and one button.', ok: true, problem: null, edits: [] })
  }
  const reads = all.includes('You read for Sophia')
  const explain = !reads && all.includes('Write: Overview')
  const deeper = !reads && all.includes('Write: One part')
  const rewrite = !reads && all.includes('The page on screen:')
  const begin = !reads && all.includes('What the person asks for now: ')
  seen.push({ what: reads ? 'read' : explain ? 'explain' : deeper ? 'deeper' : rewrite ? 'rewrite' : begin ? 'begin' : 'build', t: all })
  const asked = all.match(/What the person asks for now: ([^"]*)/)?.[1] ?? ''
  if (/BREAKS NOW/.test(asked)) return json({ error: { message: 'busy' } }, 400)
  const NOTES = `The room keeps who is there in one list. ${(all.match(/\[\[[^\]]+\]\](?= (from|the page|a document))/) ?? ['[a page](https://example.org/rooms)'])[0]} It has no order of changes yet.`
  const text = reads ? NOTES : explain ? EXPLAINED(/architect|engineering|code/i.test(all.slice(-900)) ? 'How the room would work' : 'How it works', PLAN) : deeper ? EXPLAINED(all.match(/The part to write now: ([^.]*)/)?.[1] ?? 'One part', null) : rewrite ? REWRITTEN : begin ? JSON.stringify(begun(/home/i.test(asked) ? 'Home' : /poster/i.test(asked) ? 'Poster' : /studio|room/i.test(asked) ? 'Studio room' : /meeting|develop/i.test(asked) ? 'During a meeting' : 'Sign in', /home/i.test(asked) ? 1 : 0)) : PAGE
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`)
  const step = Math.ceil(text.length / 20)
  for (let i = 0; i < text.length && !res.destroyed; i += step) { send({ type: 'response.output_text.delta', delta: text.slice(i, i + step) }); await wait(60 * SLOW) }
  send({ type: 'response.completed', response: { usage, service_tier: 'default' } })
  res.end()
})
if (process.argv[1]?.endsWith('fake-openai.mjs')) fake.listen(4798, '127.0.0.1', () => console.log('stand-in ready'))
