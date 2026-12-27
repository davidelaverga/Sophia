// node live.mjs <run name> [select|noselect]: one spoken session. The person's lines are synthetic speech; everything else is real.
import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import WebSocket from 'ws'
import { HttpsProxyAgent } from 'https-proxy-agent'
import { H, charge, fetch, guard, image, spent } from './lib.mjs'

const [run, mode = 'select'] = process.argv.slice(2)
const dir = `/tmp/oa/live/${run}`
mkdirSync(dir, { recursive: true })
guard(0.5)
const RATE = 24000
const log = []
let t0 = 0
const now = () => Math.round(performance.now() - t0)
const note = (kind, extra = {}) => { const e = { t: now(), kind, ...extra }; log.push(e); if (!['heard', 'said'].includes(kind)) console.log(JSON.stringify(e).slice(0, 260)) }

async function speech(text) {
  const r = await fetch('https://api.openai.com/v1/audio/speech', { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ model: 'gpt-4o-mini-tts', voice: 'ash', input: text, response_format: 'pcm', instructions: 'Relaxed, natural, talking to a colleague.' }) })
  if (!r.ok) throw new Error('speech ' + r.status + (await r.text()).slice(0, 200))
  charge('speech', 0.002)
  return Buffer.from(await r.arrayBuffer())
}

// ---- what the page holds
const state = { drafts: {}, page: null, selected: null, version: 'B2', jobs: 0 }
const heard = []
const describe = () => JSON.stringify({ drafts: Object.fromEntries(Object.entries(state.drafts).map(([k, d]) => [k, { idea: d.idea, status: d.status }])), onThePage: state.page, selectedPart: state.selected?.name ?? null, version: state.version })

const fn = (name, description, properties) => ({ type: 'function', name, description, strict: true, parameters: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } })
const str = { type: 'string' }
const tools = [
  fn('draw_drafts', 'Start three clearly different drafts for the page.', { drafts: { type: 'array', items: { type: 'object', properties: { idea: { type: 'string', description: 'two to four words' }, picture: { type: 'string', description: 'one sentence describing the picture' } }, required: ['idea', 'picture'], additionalProperties: false } } }),
  fn('drop_drafts', 'Take drafts away that no longer fit what the person said.', { letters: { type: 'array', items: str } }),
  fn('put_on_page', 'Put one draft on the page.', { letter: str }),
  fn('change_part', 'Redraw only the part the person selected.', { change: { type: 'string', description: 'what that part should look like' } }),
  fn('save_version', 'Save the page as a new version.', {}),
  fn('nothing_to_do', 'Nothing should change on the page.', { why: str }),
]
async function decide() {
  guard(0.05)
  const s = performance.now()
  const r = await fetch('https://api.openai.com/v1/responses', { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({
    model: 'gpt-6.1-terra', reasoning: { effort: 'low' }, tool_choice: 'required', tools,
    instructions: 'You act on a design page while a person talks with Sophia. Choose the tools for what the person asked in their latest words, using the state of the page. Never draw again unless they ask for new drafts. If they refer to a part and no part is selected, use nothing_to_do.',
    input: `Conversation so far:\n${transcript()}\n\nThe page now: ${describe()}`,
  }) })
  const j = await r.json()
  if (!r.ok) throw new Error('decide ' + JSON.stringify(j).slice(0, 300))
  charge('backend gpt-6.1-terra', (j.usage.input_tokens * 1 + j.usage.output_tokens * 8) / 1e6, { usage: j.usage, note: 'output price assumed at $8' })
  return { ms: Math.round(performance.now() - s), calls: j.output.filter((o) => o.type === 'function_call').map((c) => ({ name: c.name, args: JSON.parse(c.arguments) })) }
}
async function parts(file) {
  const s = performance.now()
  const url = 'data:image/jpeg;base64,' + execFileSync('python3', ['-c', 'import sys,base64,io;from PIL import Image;i=Image.open(sys.argv[1]).convert("RGB").resize((768,512));b=io.BytesIO();i.save(b,"JPEG");print(base64.b64encode(b.getvalue()).decode())', file], { maxBuffer: 1e8 }).toString().trim()
  const box = { type: 'object', properties: { name: { type: 'string', description: 'like "the window"' }, x0: { type: 'number' }, y0: { type: 'number' }, x1: { type: 'number' }, y1: { type: 'number' } }, required: ['name', 'x0', 'y0', 'x1', 'y1'], additionalProperties: false }
  const r = await fetch('https://api.openai.com/v1/responses', { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({
    model: 'gpt-6.2-sol', reasoning: { effort: 'low' },
    input: [{ role: 'user', content: [{ type: 'input_text', text: 'List the three to five main things in this picture that a person might want to change, each with a tight box around all of it. Coordinates from 0 to 1, left to right and top to bottom. Put a window or the sky first if there is one.' }, { type: 'input_image', image_url: url, detail: 'high' }] }],
    text: { format: { type: 'json_schema', name: 'parts', strict: true, schema: { type: 'object', properties: { parts: { type: 'array', items: box } }, required: ['parts'], additionalProperties: false } } },
  }) })
  const j = await r.json()
  if (!r.ok) throw new Error('parts ' + JSON.stringify(j).slice(0, 300))
  charge('parts gpt-6.2-sol', (j.usage.input_tokens * 2 + j.usage.output_tokens * 12) / 1e6, { usage: j.usage, note: 'output price assumed at $12' })
  const text = j.output.flatMap((o) => o.content ?? []).find((c) => c.type === 'output_text').text
  return { ms: Math.round(performance.now() - s), parts: JSON.parse(text).parts }
}

// ---- the call
const ws = new WebSocket('wss://api.openai.com/v1/live/sessions', { headers: H, agent: new HttpsProxyAgent(process.env.HTTPS_PROXY) })
const send = (o) => ws.send(JSON.stringify(o))
const her = [] // { at, pcm } laid out as it would play
let herEnd = 0
let lastSaid = 0
const you = []
let queue = Buffer.alloc(0)
let youEnd = 0
let usage = null
const lines = [] // { who, text, t, end }
const transcript = () => lines.map((l) => `${l.who}: ${l.text.trim()}`).join('\n')
function addWords(who, e) {
  const last = lines.at(-1)
  if (last && last.who === who && e.start_ms - last.end < 1500) { last.text += e.delta; last.end = e.end_ms } else lines.push({ who, text: e.delta, t: now(), start: e.start_ms, end: e.end_ms })
}
const quiet = (ms) => now() > herEnd + ms && now() > youEnd + ms
const until = async (test, max = 30000) => { const s = now(); while (!test() && now() - s < max) await new Promise((r) => setTimeout(r, 40)); return test() }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function tell(content, id = null, aloud = false) {
  if (aloud) await until(() => quiet(500), 12000)
  note(aloud ? 'result given to say' : 'context given quietly', { content })
  send({ type: aloud ? 'session.commentary.append' : 'session.thinking.append', content, delegation_id: id })
}

const style = 'Calm flat illustration for the top of a time-off request page. Soft violet, cream and muted green. Simple shapes, gentle light, lots of empty wall or sky. No people, no text, no letters.'
async function draw(letter, d) {
  state.jobs++
  note('drawing started', { letter, idea: d.idea })
  const x = await image('generations', { model: 'gpt-image-2.6-flare', prompt: `${style} ${d.picture}`, size: '1536x1024', quality: 'medium', complexity: 'low', output_format: 'png', stream: true, partial_images: 1 }, {}, 0.2)
  state.jobs--
  const file = `${dir}/${letter}.png`
  writeFileSync(file, x.final.data)
  if (x.looks[0]) writeFileSync(`${dir}/${letter}-look.png`, x.looks[0].data)
  if (d.status === 'dropped') return note('finished after it was dropped', { letter, ms: x.final.ms })
  d.status = 'ready'
  d.file = file
  note('draft ready', { letter, look: x.looks[0]?.ms ?? null, ms: x.final.ms })
}
async function act(c, id) {
  note('action', { name: c.name, args: c.args })
  if (c.name === 'draw_drafts') {
    'ABC'.split('').forEach((l, i) => { if (c.args.drafts[i]) state.drafts[l] = { ...c.args.drafts[i], status: 'being drawn' } })
    await tell(`Three drafts have just started and are not ready: ${Object.entries(state.drafts).map(([l, d]) => `${l} is ${d.idea}`).join(', ')}. They will appear on the page.`, id)
    await Promise.all(Object.entries(state.drafts).map(([l, d]) => draw(l, d)))
    const ready = Object.entries(state.drafts).filter(([, d]) => d.status === 'ready')
    await tell(`These drafts are now finished and on screen: ${ready.map(([l, d]) => `${l}, ${d.idea}`).join('; ')}.`, null, true)
  } else if (c.name === 'drop_drafts') {
    for (const l of c.args.letters) if (state.drafts[l]) state.drafts[l].status = 'dropped'
    await tell(`Dropped: ${c.args.letters.join(', ')}. Still there: ${Object.entries(state.drafts).filter(([, d]) => d.status !== 'dropped').map(([l, d]) => `${l} (${d.idea}, ${d.status})`).join(', ')}.`, id)
  } else if (c.name === 'put_on_page') {
    state.page = c.args.letter
    await tell(`Draft ${c.args.letter} is now on the page.`, id)
  } else if (c.name === 'change_part') {
    if (!state.selected) return tell('Nothing is selected on the page, so nothing was changed.', id)
    const p = state.selected
    await tell(`Redrawing ${p.name} has just started. It is not finished.`, id)
    note('change started', { part: p.name, change: c.args.change })
    const { readFileSync } = await import('node:fs')
    const src = state.drafts[state.page].file
    const x = await image('edits', { model: 'gpt-image-2.6-flare', prompt: `Change ${p.name}: ${c.args.change}. Change only ${p.name}. Keep everything else exactly the same.`, size: '1536x1024', quality: 'medium', complexity: 'low', output_format: 'png', stream: true, partial_images: 1 }, { image: { data: readFileSync(src), type: 'image/png', name: 'image.png' } }, 0.2)
    writeFileSync(`${dir}/change.png`, x.final.data)
    const pad = 12
    const rect = [Math.max(0, Math.round(p.x0 * 1536) - pad), Math.max(0, Math.round(p.y0 * 1024) - pad), Math.min(1536, Math.round(p.x1 * 1536) + pad), Math.min(1024, Math.round(p.y1 * 1024) + pad)]
    const s = performance.now()
    const joined = execFileSync('python3', ['/tmp/oa/join.py', src, `${dir}/change.png`, JSON.stringify([rect]), `${dir}/after.png`]).toString().trim()
    note('change ready', { ms: x.final.ms, joinMs: Math.round(performance.now() - s), joined, rect })
    state.changed = true
    await tell(`The change to ${p.name} is finished and on screen. The rest of the picture is the same.`, null, true)
  } else if (c.name === 'save_version') {
    state.version = 'B3'
    await tell('Saved as version B3.', id, true)
  } else await tell(`Nothing was changed on the page. ${c.args.why ?? ''}`, id)
}

ws.on('unexpected-response', (_, res) => { let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => { console.log('refused', res.statusCode, b.slice(0, 400)); process.exit(1) }) })
ws.on('error', (e) => console.log('socket error', String(e).slice(0, 300)))
let started
const ready = new Promise((r) => (started = r))
let closed
const over = new Promise((r) => (closed = r))
ws.on('message', (raw) => {
  const e = JSON.parse(raw)
  switch (e.type) {
    case 'session.started': t0 = performance.now(); note('session started', { model: e.session?.model }); started(); break
    case 'session.output_audio.delta': {
      const pcm = Buffer.from(e.delta, 'base64')
      const at = Math.max(now(), herEnd)
      her.push({ at, pcm })
      if (pcm.some((b, i) => i % 2 && b > 2 && b < 253)) { herEnd = at + (pcm.length / 2 / RATE) * 1000; lastSaid = herEnd }
      break
    }
    case 'session.input_transcript.delta': addWords('Person', e); log.push({ t: now(), kind: 'heard', text: e.delta, id: e.event_id }); break
    case 'session.output_transcript.delta': addWords('Sophia', e); log.push({ t: now(), kind: 'said', text: e.delta }); break
    case 'session.delegation.created': {
      const id = e.delegation.id
      note('handed over')
      decide().then(async (d) => { note('decided', { ms: d.ms, tools: d.calls.map((c) => c.name) }); for (const c of d.calls) act(c, id).catch((x) => note('failed', { why: String(x).slice(0, 200) })) }).catch((x) => note('failed', { why: String(x).slice(0, 300) }))
      break
    }
    case 'decision.event': { const a = e.event.decision.answers[0]; charge('noticing', (e.event.decision.usage?.input_tokens ?? 0) * 0.1 / 1e6); log.push({ t: now(), kind: 'noticing', p: a.probability, source: e.source_event_id }); break }
    case 'session.usage.updated': usage = e.usage; break
    case 'session.closed': usage = e.usage ?? usage; note('closed', { usage }); closed(); break
    case 'error': note('error', { error: e.error ?? e }); break
  }
})
ws.on('close', () => closed())
await new Promise((r) => ws.on('open', r))
send({ type: 'session.start', event_id: 'start', session: {
  model: 'gpt-live-1.2',
  instructions: `You are Sophia, a warm, calm creative partner. You and one person look at the same page, a time-off request page, and work on it together by voice.
Speak in one or two short sentences. Never fill silence with chatter. After you ask something, wait.
Delegate every time the person asks for something to be drawn, dropped, chosen, changed or saved, and when they correct such a request. Drawing runs in the background, so keep talking normally while it runs.
Never say a picture is ready, changed or saved until you have been told it is finished. If asked how long, say it takes a few seconds, no promises.
You are told quietly which part of the picture the person has selected. If they say "this" or "this part" and nothing is selected, ask them to tap the part they mean, and do not delegate.
Do not mention tools, models or delegation.`,
  audio: { format: { type: 'audio/pcm', rate: RATE }, output: { voice: 'marin' } },
  delegation: { type: 'client', acknowledgement_delay_ms: 600 },
  triggers: [{ type: 'decisions', event_type: 'session.input_transcript.delta', decisions: { questions: [{ type: 'predicate', name: 'correction', instructions: 'In their latest words, the person takes back, rejects or corrects something that was asked for or is being made.' }] } }],
} })
await Promise.race([ready, wait(15000).then(() => { throw new Error('no start') })])

const silence = Buffer.alloc((RATE / 10) * 2)
let sent = 0
const pump = setInterval(() => {
  while (sent * 100 < now()) {
    let chunk = silence
    if (queue.length) { chunk = queue.subarray(0, silence.length); queue = queue.subarray(silence.length); if (chunk.length < silence.length) chunk = Buffer.concat([chunk, silence.subarray(chunk.length)]) }
    if (ws.readyState === 1) send({ type: 'session.input_audio.append', audio: chunk.toString('base64') })
    sent++
  }
}, 25)
async function say(text, pcm) {
  const p = pcm ?? await speech(text)
  you.push({ at: now(), pcm: p })
  youEnd = now() + (p.length / 2 / RATE) * 1000
  queue = Buffer.concat([queue, p])
  note('person speaks', { text, ms: Math.round((p.length / 2 / RATE) * 1000) })
  await wait(youEnd - now())
}

const fixed = ['Hi Sophia. This page needs a picture. Something calm, about taking time off.', "It's more about rest. And please, no beach.", 'Could you make this part warmer? Like evening light.', 'While that is running, do you think the page feels calm enough?', 'Lovely, keep it. I have to go now.']
const pcm = await Promise.all(fixed.map(speech))
await wait(400)
await say(fixed[0], pcm[0])
await until(() => state.jobs > 0, 12000)
await wait(1500)
await until(() => quiet(700), 9000)
await say(fixed[1], pcm[1])
await until(() => Object.values(state.drafts).length && Object.values(state.drafts).every((d) => d.status !== 'being drawn'), 40000)
await wait(1200)
await until(() => quiet(1100), 15000)
await wait(600)
await until(() => quiet(1100), 15000)
const left = Object.entries(state.drafts).filter(([, d]) => d.status === 'ready')
const pick = left.find(([, d]) => /chair|window|room|nook|corner/i.test(d.idea + d.picture)) ?? left[0]
await say(`I like the one with the ${pick[1].idea.toLowerCase()}. Put that one on the page.`)
await until(() => state.page, 12000)
const found = await parts(state.drafts[state.page ?? pick[0]].file)
note('parts found', { ms: found.ms, parts: found.parts })
await until(() => quiet(900), 10000)
if (mode === 'select') {
  state.selected = found.parts[0]
  await tell(`The person has just selected ${state.selected.name} in the picture on the page.`)
  await wait(500)
}
await say(fixed[2], pcm[2])
if (mode === 'select') {
  await until(() => log.some((e) => e.kind === 'change started'), 12000)
  await wait(300)
  await until(() => quiet(500), 5000)
  await say(fixed[3], pcm[3])
  await until(() => state.changed, 40000)
  await wait(1500)
  await until(() => quiet(1100), 15000)
  await say(fixed[4], pcm[4])
  await wait(3500)
  await until(() => quiet(1500), 12000)
} else {
  await wait(3500)
  await until(() => quiet(1500), 9000)
}
clearInterval(pump)
send({ type: 'session.close' })
await Promise.race([over, wait(12000)])
ws.close()
const seconds = usage?.seconds ?? now() / 1000
charge('voice gpt-live-1.2', (seconds / 60) * 0.05, { seconds })

// ---- keep the sound: her voice and the person's, laid out as they played
const total = Math.ceil((Math.max(now(), herEnd) / 1000) * RATE)
const track = (list) => { const o = Buffer.alloc(total * 2); for (const { at, pcm: p } of list) { const s = Math.round((at / 1000) * RATE) * 2; if (s < o.length) p.copy(o, s, 0, Math.min(p.length, o.length - s)) } return o }
writeFileSync(`${dir}/her.pcm`, track(her))
writeFileSync(`${dir}/you.pcm`, track(you))
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', `${dir}/her.pcm`, '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', `${dir}/you.pcm`, '-filter_complex', 'amix=inputs=2:normalize=0', '-b:a', '64k', `${dir}/session.mp3`])
writeFileSync(`${dir}/log.json`, JSON.stringify({ run, mode, seconds, lines, log, state }, null, 1))
console.log('\n' + lines.map((l) => `${(l.start / 1000).toFixed(1)}s ${l.who}: ${l.text.trim()}`).join('\n'))
console.log('spent so far', spent().toFixed(3))
process.exit(0)
