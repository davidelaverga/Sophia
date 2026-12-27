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
/** Two things in a row with nothing around them, as the painter gives them back when it cuts something out. */
function things(n) {
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1 } return ~c >>> 0 }
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(8 + d.length + 4); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), 8 + d.length); return o }
  const [w, h] = [300, 180]
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8)
  const rows = Array.from({ length: h }, (_, y) => { const r = Buffer.alloc(1 + w * 4); for (let x = 0; x < w; x++) { const at = x % (w / n); if (y > 60 && y < 130 && at > 12 && at < 62) r.set([91, 69, 201, 255], 1 + x * 4) } return r })
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]).toString('base64')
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
const FLOW = { title: 'Handing over', place: false, goal: 'Does a person always know who has the control?', states: [
  { id: 'agent', name: 'Agent works', control: 'Sophia', sees: 'Sophia fills in a form.', actions: [{ label: 'Take over', to: 'person' }, { label: 'Pause', to: 'paused' }], after: null },
  { id: 'paused', name: 'Paused', control: 'nobody', sees: 'Everything stands still.', actions: [{ label: 'Go on', to: 'agent' }], after: null },
  { id: 'person', name: 'You work', control: 'you', sees: 'The person types the code.', actions: [{ label: 'Give it back', to: 'done' }], after: null },
  { id: 'done', name: 'Done', control: 'nobody', sees: 'What happened is listed.', actions: [{ label: 'Start again', to: 'agent' }], after: null }],
learnings: [{ learning: 'Only one side has the control.', seen: 'The person sees one name at the top.', from: 'talk' }, { learning: 'A pause keeps everything.', seen: 'After a pause the form is still filled.', from: 'example.org' }], content: 'Mara signs in.', walks: [{ name: 'Take over', steps: [{ press: 'Take over', then: 'person' }, { press: 'Give it back', then: 'done' }] }, { name: 'Pause', steps: [{ press: 'Pause', then: 'paused' }, { press: 'Go on', then: 'agent' }] }], changed: [] }
const PROTO = (broken) => `<style>#flow{height:100%;display:grid;place-content:center;gap:16px;justify-items:center}</style><div id="flow" data-state="agent"></div><script>const S=${JSON.stringify(Object.fromEntries(FLOW.states.map((x) => [x.id, [x.name, x.actions.map((a) => [a.label, a.to])]])))};${broken ? "S.agent[1][0][1]='paused';" : ''}function go(s){const f=document.getElementById('flow');f.dataset.state=s;f.innerHTML='<h1>'+S[s][0]+'</h1><section data-part="Actions">'+S[s][1].map((a)=>'<button class="btn" data-to="'+a[1]+'">'+a[0]+'</button>').join(' ')+'</section>';f.querySelectorAll('button').forEach((b)=>b.onclick=()=>go(b.dataset.to))}go('agent')</script>`
const NONE = { works: 'flow', pieces: [], controls: [], shows: [], rules: '', tries: [] }
/** A small working model: a rover that brakes in front of a block. */
export const ROVER = { title: 'Over the table', works: 'model', place: true, pieces: [{ id: 'rover', what: 'the small toy rover' }, { id: 'block', what: 'the lilac block' }], goal: 'Does somebody understand why the rover stops where it stops?', controls: [
  { name: 'Sensor range', kind: 'value', min: 5, max: 60, step: 5, unit: 'cm', options: [], start: '20', does: 'How far ahead the rover sees the block. More makes it stop earlier.' },
  { name: 'Run', kind: 'do', min: null, max: null, step: null, unit: '', options: [], start: '', does: 'The rover drives towards the block.' },
  { name: 'Start again', kind: 'do', min: null, max: null, step: null, unit: '', options: [], start: '', does: 'Everything goes back to the start.' }], shows: [{ key: 'distance to the block', what: 'in cm' }, { key: 'what happened', what: 'one sentence' }], rules: 'It brakes over 10 cm once it sees the block, so it stops at sensor range minus 10 cm, and never below 0.', tries: [
  { name: 'A longer look', why: 'Watch how much earlier it stops.', steps: [{ control: 'Sensor range', value: '40' }, { control: 'Run', value: '' }], expect: [{ key: 'distance to the block', is: '30' }] },
  { name: 'Too late', why: 'Watch what happens when it sees the block late.', steps: [{ control: 'Sensor range', value: '5' }, { control: 'Run', value: '' }], expect: [{ key: 'distance to the block', is: '0' }] }], states: [], learnings: [{ learning: 'More range means it stops earlier.', seen: 'The marks on the table move left.', from: 'talk' }], content: 'A toy rover on a table.', walks: [], changed: [] }
export const MODEL = (wrong = false) => `<style>#flow{height:100%;position:relative}#flow img{position:absolute;top:420px;width:120px}.plate{position:absolute;left:40px;bottom:40px;display:flex;gap:16px;align-items:center;padding:20px;border-radius:20px;background:#fff}h1{font-size:30px}</style><div id="flow"><h1 data-part="Title">Over the table</h1><img id="r" src="cut:rover" alt="rover" style="left:100px"><img src="cut:block" alt="block" style="left:1000px"><div class="plate" data-part="Controls"><label>Sensor range <b id="v">20</b> cm <input id="i" data-control="Sensor range" type="range" min="5" max="60" step="5" value="20" style="width:220px;height:40px"></label><button class="btn" data-control="Run">Run</button><button class="btn" data-control="Start again">Start again</button><p id="s" style="width:360px">Ready.</p></div></div><script>{let range=20,left=90,said='Ready.';const draw=()=>{v.textContent=range;i.value=range;s.textContent=said;r.style.left=100+(90-left)*8.6+'px'};const act={'Sensor range':async(x)=>{range=x;draw()},Run:async()=>{for(let n=1;n<=5;n++){left=90-(90-Math.max(0,range-${wrong ? 5 : 10}))*n/5;draw();await new Promise((r)=>setTimeout(r,60))}said='It stopped '+left+' cm before the block.';draw()},'Start again':async()=>{left=90;said='Ready.';draw()}};window.model={controls:${JSON.stringify(ROVER.controls.map(({ name, kind, min, max, step, unit, does }) => ({ name, kind, min, max, step, unit, does })))},state:()=>({'Sensor range':range,'distance to the block':Math.round(left),'what happened':said}),do:(n,x)=>act[n](x)};i.oninput=()=>model.do('Sensor range',+i.value);document.querySelectorAll('button[data-control]').forEach((b)=>b.onclick=()=>model.do(b.dataset.control));draw()}</script>`
const REPORT = '# How others hand over\n\nMost of them show **who works** at the top. [example](https://example.org/handover)\n\n## What they do\n\n| Product | How |\n| --- | --- |\n| One | A button |\n\n- First\n- Second\n\n## Not settled\n\nNothing on prices.'
const begun = (title, n, many) => ({ title, makes: /poster|picture/i.test(title) ? 'picture' : 'page', lines: [{ text: 'Sign in with an e-mail', from: 'person' }, { text: 'No password', from: 'person' }, { text: 'A way back for lost devices', from: 'sophia' }], directions: (/computer use/i.test(title) ? ['Shared browser', 'Approval checkpoint', 'Teach and replay'] : /shared/i.test(title) ? ['Browser First', 'Handoff Card', 'Driver Dock'] : ['Quiet card', 'At the table', 'Sophia greets', 'From above']).slice(0, many).map((name, i) => ({ name, idea: `Direction ${i + 1} leads with one clear thing.`, picture: `DIRECTION ${i + n} a card on a pale ground`, words: ['Welcome back'] })), next: [{ title: /home/i.test(title) ? 'Tasks' : 'Home', question: 'what should greet people first in the morning?' }] })
/** Picks an action by plain words. Only the test needs this to be right. */
function decided(q, t) {
  const words = t.match(/latest words: “([\s\S]*)”$/)?.[1].toLowerCase() ?? ''
  const rules = [[/show me how it works|demonstrat/, 'demo'], [/double|halve|run it|press the|set the range/, 'use'], [/codex|for building|for real/, 'package'], [/report|specialist/, /open|show/.test(words) ? 'show' : 'report'], [/prototype|simulate/, /button|colour|bigger/.test(words) ? 'change' : /show me the|open|version \d/.test(words) ? 'show' : 'prototype'], [/hold on|wait for me/, 'wait'], [/help me design/, 'ask_back'], [/tell me again|once more/, 'tell_again'], [/go deeper/, 'go_deeper'], [/are you building|how far/, 'still_coming'], [/stop/, 'stop'], [/go on/, 'go_on'], [/show me the|open it|closer|side by side/, 'show'], [/explain|how does/, 'explain'], [/take it back|undo/, 'undo'], [/keep it/, 'keep'], [/new ones|none of/, 'repaint'], [/take the|build|let's go with/, 'pick'], [/make me|begin with|start with|new .*page|directions/, 'make'], [/change|bigger|shorter|green|black|darker|instead/, 'change'], [/mhm/, 'nothing']]
  const of = (name) => q.find((x) => x.name === name)?.choices.map((c) => c.value) ?? []
  const say = (name, choice, p = 0.9) => ({ name, choice, probabilities: of(name).map((value) => ({ value, probability: value === choice ? p : 0.02 })) })
  const want = rules.find(([r]) => r.test(words))?.[1] ?? 'talk'
  const out = [say('action', of('action').includes(want) ? want : 'talk')]
  const board = t.match(/On the board: (.*)/)?.[1] ?? ''
  const named = [...board.matchAll(/(piece \d+) “([^”]+)”/g)].filter(([, , title]) => words.includes(title.toLowerCase())).at(-1)?.[1]
  const here = named ?? t.match(/They look at (piece \d+)/)?.[1] ?? of('piece')[0]
  const who = want === 'talk' && /latest|price|how much/.test(words) ? 'look_up' : want === 'package' ? 'coder' : want === 'report' ? 'specialist' : want === 'talk' || want === 'nothing' ? 'talk' : 'board'
  out.push(say('who', who))
  if (of('operate').length) { // the controls come as “control 1”, with their names in the description
    const all = q.find((x) => x.name === 'operate').choices
    const at = (r) => all.find((c) => r.test(c.description))?.value ?? 'none'
    const first = /range|double|halve/.test(words) ? at(/Sensor range/) : /run it/.test(words) ? at(/“Run”/) : all.find((c) => { const n = c.description.match(/“([^”]+)”/)?.[1]; return n && words.includes(n.toLowerCase()) })?.value ?? 'none'
    out.push({ name: 'and_then', probability: /and run/.test(words) ? 0.9 : 0.05 }, say('operate', first), say('then', /and run/.test(words) ? at(/“Run”/) : 'nothing'))
    const v = q.find((x) => x.name === `value ${first.split(' ')[1]}`)
    if (v) out.push(say(v.name, /double/.test(words) ? v.instructions.match(/Double is (\S+),/)?.[1] : /halve/.test(words) ? v.instructions.match(/half is (\S+),/)?.[1] : words.match(/\d+/)?.[0]))
  }
  const number = /\b(one|single|a design)\b/.test(words) || /poster|picture|image/.test(words) ? 'one' : /\btwo\b/.test(words) ? 'two' : /three|studio|sign-in|home|meeting|repository|website/.test(words) ? 'three' : 'open'
  out.push(say('many', number))
  if (/\(a prototype;/.test(t)) out.push({ name: 'again', probability: /remake|rebuild|again|new version|learnings/.test(words) ? 0.9 : 0.05 }, say('size', /learnings|everything/.test(words) ? 'much' : 'detail'))
  if (of('piece').length) out.push(say('piece', here))
  const n = /first/.test(words) ? 1 : /second|middle/.test(words) ? 2 : /third|last/.test(words) ? 3 : 0
  if (of('painting').length) out.push(say('painting', of('painting').find((x) => x === `${here} painting ${n}`) ?? of('painting').find((x) => x.endsWith(`painting ${n}`)) ?? 'none'))
  if (of('view').length) out.push(say('view', /everything/.test(words) ? 'project' : /open it/.test(words) ? 'open' : /side by side|closer/.test(words) ? 'wall' : /before/.test(words) ? 'before' : 'piece'))
  if (of('sort').length) out.push(say('sort', /report/.test(words) ? 'report' : /prototype/.test(words) ? 'prototype' : /diagram|architecture|explanation/.test(words) ? 'explanation' : /designs|directions/.test(words) ? 'designs' : 'unnamed'))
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
    seen.push({ what: /completely transparent background/.test(t) ? 'cut' : /Take the whole interface out/.test(t) ? 'clear' : /Change this screen of an app only/.test(t) ? 'repaint' : 'paint', t: t.slice(0, 4000) })
    await wait(900 * SLOW)
    if (/PAINTING BREAKS/.test(t)) return json({ error: { message: 'not this one' } }, 400)
    if (/completely transparent background/.test(t)) return json({ usage, data: [{ b64_json: things(/Cut one object/.test(t) ? 1 : 2) }] })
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
    if (what.endsWith('operate-a-prototype')) return answer({ steps: [{ control: 'Sensor range', value: '55' }] })
    if (what.endsWith('take-wishes-apart')) return answer({ wishes: all.match(/The words to take apart: ([^"]*)/)[1].split(' and also ') })
    if (what.endsWith('keep-the-memory')) return answer({ goal: 'A calm way to hand over the control.', decisions: ['Only one side has the control at a time.'], planned: /one by one/.test(all) ? [{ title: 'Approval checkpoint', about: 'Sophia asks before she acts.' }] : [], open: ['Who may take over?'] })
    if (what.endsWith('prepare-the-package')) return answer({ title: 'Handing over the control', goal: 'People take over and give back.', build: ['A person can take over at any time.'], simulated: ['The page in the browser is drawn.'], checks: ['Press “Take over”: the person has the control.'], open: ['Where does it belong in the code?'], first: 'Share one real browser session.' })
    if (what.endsWith('repair-a-prototype')) return answer({ seen: 'One button.', ok: !/BREAKS THE WAY/.test(all), problem: null, edits: /range-5\)/.test(all) ? [{ old: 'range-5)', new: 'range-10)' }] : /BREAKS THE WAY/.test(all) ? [{ old: "S.agent[1][0][1]='paused';", new: '' }] : [] })
    if (what.endsWith('check-the-instructions')) return answer({ asks: [1, 2, 3].map((n) => ({ n, kept: /half of it/.test(all) ? 'partly' : 'yes', where: 'In the middle of the page.' })) })
    if (what.endsWith('change-a-screen')) return /nothing at all/.test(all) ? answer({ did: 'It is calmer now.', edits: [{ old: '</style>', new: '/* calm */</style>' }] }) : answer({ did: 'The title is larger.', edits: [{ old: '</style>', new: `h1{font-size:${60 + seen.length}px!important}</style>` }] })
    if (what.endsWith('read-a-document')) return answer({ is: 'a plan', about: 'A refit plan.', facts: [{ text: 'Four boats are in the yard', page: 1, quote: 'four boats' }], words: [], wish: '' })
    if (what.endsWith('choose-what-to-open')) return answer({ paths: ['README.md'], search: ['room'] })
    if (what.endsWith('find-the-place')) return answer(/make it night/.test(all) ? { whole: true, changes: [{ part: 'the light', x0: 0, y0: 0, x1: 1, y1: 1, change: 'It is night.' }] } : { whole: false, changes: [{ part: 'the title', x0: 0.1, y0: 0.1, x1: 0.4, y1: 0.3, change: /half of it/.test(all) ? 'half of it' : 'The title is larger.' }] })
    if (what.endsWith('look-at-a-change')) return answer(/half of it/.test(all) ? { seen: 'The title is as before.', ok: false, problem: 'The title did not change.' } : { seen: 'The title is larger.', ok: true, problem: null })
    return answer({ seen: 'A greeting with one field and one button.', ok: true, problem: null, edits: [] })
  }
  const reads = all.includes('You read for Sophia')
  const plan = all.includes('You prepare an interactive prototype')
  const proto = all.includes('You build an interactive prototype') || all.includes('You build a small working model')
  const model = /rover/i.test(all)
  const report = all.includes('You are a specialist who works')
  const explain = !reads && all.includes('Write: Overview')
  const deeper = !reads && all.includes('Write: One part')
  const rewrite = !reads && all.includes('The page on screen:')
  const begin = !reads && all.includes('What the person asks for now: ')
  seen.push({ what: plan ? 'plan' : proto ? 'proto' : report ? 'report' : reads ? 'read' : explain ? 'explain' : deeper ? 'deeper' : rewrite ? 'rewrite' : begin ? 'begin' : 'build', t: all })
  const asked = all.match(/What the person asks for now: ([^"]*)/)?.[1] ?? ''
  if (/BREAKS NOW/.test(asked)) return json({ error: { message: 'busy' } }, 400)
  const NOTES = `The room keeps who is there in one list. ${(all.match(/\[\[[^\]]+\]\](?= (from|the page|a document))/) ?? ['[a page](https://example.org/rooms)'])[0]} It has no order of changes yet.`
  const many = b.text?.format?.schema?.properties?.directions?.maxItems ?? 3
  const text = plan ? JSON.stringify({ ...(model ? ROVER : { ...FLOW, ...NONE }), changed: all.includes('The version that is there now') ? ['The pause is new.'] : [] }) : proto ? (model ? MODEL(/WRONG RULE/.test(all)) : PROTO(/BREAKS THE WAY/.test(all))) : report ? REPORT : reads ? NOTES : explain ? EXPLAINED(/architect|engineering|code/i.test(all.slice(-900)) ? (/shared browser/i.test(all) ? 'One shared browser, two drivers' : 'How the room would work') : 'How it works', PLAN) : deeper ? EXPLAINED(all.match(/The part to write now: ([^.]*)/)?.[1] ?? 'One part', null) : rewrite ? REWRITTEN : begin ? JSON.stringify(begun(/computer use/i.test(asked) ? 'Computer use agents' : /this UX/i.test(asked) ? 'Shared browser' : /home/i.test(asked) ? 'Home' : /poster/i.test(asked) ? 'Poster' : /studio|room/i.test(asked) ? 'Studio room' : /meeting|develop/i.test(asked) ? 'During a meeting' : 'Sign in', /home/i.test(asked) ? 1 : 0, many)) : PAGE
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`)
  const step = Math.ceil(text.length / 20)
  for (let i = 0; i < text.length && !res.destroyed; i += step) { send({ type: 'response.output_text.delta', delta: text.slice(i, i + step) }); await wait(60 * SLOW) }
  send({ type: 'response.completed', response: { usage, service_tier: 'default' } })
  res.end()
})
if (process.argv[1]?.endsWith('fake-openai.mjs')) fake.listen(4798, '127.0.0.1', () => console.log('stand-in ready'))
