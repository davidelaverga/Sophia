import { join } from './join.js'

const $ = (id) => document.getElementById(id)
const W = 1536
const H = 1024
const state = { drafts: {}, page: null, parts: [], selected: null, version: 'B2', before: null, cut: 50, busy: new Map(), saved: false }
const lines = [] // { who, text, at }
const notes = []
const from = performance.now()
let line = null // the open data channel while a call is on
let peer = null
let lastWord = -1e9 // when either side last made a sound we know of

function note(what, extra = {}) {
  const t = Math.round(performance.now() - from)
  notes.push({ t, what, ...extra })
  const li = document.createElement('li')
  li.textContent = `${(t / 1000).toFixed(1)} s: ${what}${extra.ms ? `, took ${(extra.ms / 1000).toFixed(1)} s` : ''}`
  $('log').append(li)
}
async function post(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({ error: 'No answer from the local server.' }))
  if (!r.ok) throw new Error(j.error)
  return j
}
/** A picture that arrives as early looks and then the finished one. */
async function stream(path, body, look) {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error((await r.json()).error)
  let buf = ''
  let done = null
  const dec = new TextDecoder()
  const take = (l) => {
    const e = JSON.parse(l)
    if (e.error) throw new Error(e.error)
    if (e.look) look(`data:image/png;base64,${e.look}`, e.ms)
    if (e.done) done = { url: `data:image/png;base64,${e.done}`, ms: e.ms }
  }
  for await (const c of r.body) {
    buf += dec.decode(c, { stream: true })
    const all = buf.split('\n')
    buf = all.pop()
    all.filter(Boolean).forEach(take)
  }
  if (buf.trim()) take(buf)
  if (!done) throw new Error('No finished picture came back.')
  return done
}
async function pixels(url, w = W, h = H) {
  const img = new Image()
  img.src = url
  await img.decode()
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(img, 0, 0, w, h)
  return { c, g, data: () => g.getImageData(0, 0, w, h) }
}

// ---- what is on the stage
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props)
  n.append(...kids)
  return n
}
function paint() {
  const doing = [...state.busy.values()].at(-1)
  $('doing').hidden = !doing
  $('doing').replaceChildren(el('i'), doing ?? '')
  const s = $('stage')
  if (state.page) return s.replaceChildren(onPage())
  const letters = Object.keys(state.drafts)
  if (!letters.length) return s.replaceChildren(el('div', { className: 'sent' }, el('div', { className: 'empty' }, 'No picture yet'), words()))
  const row = el('div', { className: 'drafts' })
  for (const l of letters) {
    const d = state.drafts[l]
    const pic = el('span', { className: 'pic' })
    if (d.url) pic.append(el('img', { src: d.url, alt: d.idea, className: 'picture' }))
    const b = el('button', { className: 'draft', disabled: d.status !== 'ready', onclick: () => put(l) }, pic, el('span', { className: 'cap' }, el('b', {}, l), d.status === 'dropped' ? 'Dropped' : d.status === 'ready' ? 'Put this on the page' : d.status === 'failed' ? 'Did not work' : d.url ? 'First look' : 'Starting'))
    b.dataset.look = d.status === 'being drawn' && d.url ? '3' : '4'
    if (d.status === 'dropped') b.dataset.gone = ''
    row.append(b)
  }
  s.replaceChildren(row)
}
function words() {
  return el('div', { className: 'sent-words' }, el('b', { className: 'd-brand' }, 'Finch'), el('h3', {}, 'Your request is with Noor'), el('p', {}, '11 to 15 January. You’ll hear back by tomorrow.'))
}
function onPage() {
  const d = state.drafts[state.page]
  const box = el('div', { className: 'sent-pic' }, el('img', { src: d.url, alt: d.idea, className: 'picture' }))
  if (state.before) {
    const was = el('img', { src: state.before, alt: 'Before', className: 'picture was' })
    const bar = el('span', { className: 'line' })
    const range = el('input', { type: 'range', min: 0, max: 100, value: state.cut, ariaLabel: 'Compare before and after' })
    const show = () => { was.style.clipPath = `inset(0 ${100 - range.value}% 0 0)`; bar.style.left = `${range.value}%`; state.cut = range.value }
    range.oninput = show
    show()
    box.classList.add('compare')
    box.append(was, bar, el('span', { className: 'tag l' }, 'Before'), el('span', { className: 'tag r' }, 'After'), range)
  } else {
    for (const p of [...state.parts].sort((a, b) => size(b) - size(a))) {
      const b = el('button', { className: 'part', ariaLabel: `Select ${p.name}`, ariaPressed: String(p === state.selected), onclick: () => select(p) })
      Object.assign(b.style, { left: `${p.x0 * 100}%`, top: `${p.y0 * 100}%`, width: `${(p.x1 - p.x0) * 100}%`, height: `${(p.y1 - p.y0) * 100}%` })
      box.append(b)
    }
  }
  const side = words()
  if (state.saved) side.append(el('p', { className: 'ok' }, `Saved as ${state.version}`))
  if (state.before) side.append(el('div', { className: 'press' }, el('button', { onclick: () => { state.before = null; paint() } }, 'Keep it'), el('button', { onclick: undo }, 'Undo')))
  else if (state.parts.length) {
    const p = state.selected
    const row = el('div')
    for (const c of p?.changes ?? []) row.append(el('button', { disabled: state.busy.size > 0, onclick: () => change(c) }, c))
    side.append(el('div', { className: 'choices' }, el('span', {}, p ? `Change ${p.name}` : 'Tap a part of the picture'), row))
  } else side.append(el('p', { className: 'meta' }, 'Finding the parts you can tap'))
  return el('div', { className: 'sent' }, box, side)
}
const size = (p) => (p.x1 - p.x0) * (p.y1 - p.y0)

// ---- telling Sophia what the page knows
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function tell(content, id = null, aloud = false) {
  if (!line) {
    if (aloud) { lines.push({ who: 'Sophia', text: content }); $('said').textContent = content }
    return
  }
  // A result waits for a pause, at most ten seconds.
  for (let i = 0; aloud && i < 100 && performance.now() - lastWord < 1300; i++) await wait(100)
  if (line) line.send(JSON.stringify({ type: aloud ? 'session.commentary.append' : 'session.thinking.append', content, delegation_id: id }))
  note(aloud ? 'Sophia was given a result to say' : 'Sophia was told quietly', { content })
}
const page = () => ({ drafts: Object.fromEntries(Object.entries(state.drafts).map(([l, d]) => [l, { idea: d.idea, status: d.status }])), onThePage: state.page, selectedPart: state.selected?.name ?? null, version: state.version })
const talk = () => lines.slice(-14).map((l) => `${l.who}: ${l.text.trim()}`).join('\n')
function oops(e) {
  note(`Something failed: ${e.message}`)
  state.busy.clear()
  $('said').textContent = `That did not work. ${e.message}`
  paint()
}

// ---- actions
async function handle(id = null) {
  const d = await post('/api/decide', { conversation: talk(), page: page() })
  note(`Decided: ${d.actions.map((a) => a.name.replaceAll('_', ' ')).join(', ')}`, { ms: d.ms })
  await Promise.all(d.actions.map((a) => run(a, id)))
}
async function run({ name, args }, id) {
  if (name === 'draw_drafts') return drafts(args.drafts, id)
  if (name === 'drop_drafts') {
    for (const l of args.letters) if (state.drafts[l]) state.drafts[l].status = 'dropped'
    paint()
    const rest = Object.entries(state.drafts).filter(([, d]) => d.status !== 'dropped').map(([l, d]) => `${l}, ${d.idea}, ${d.status}`)
    return tell(`Draft ${args.letters.join(' and ')} is gone. Still there: ${rest.join('; ') || 'nothing'}.`, id, !line)
  }
  if (name === 'put_on_page') return put(args.letter, id)
  if (name === 'change_part') return change(args.change, id)
  if (name === 'save_version') {
    state.version = `B${Number(state.version.slice(1)) + 1}`
    state.saved = true
    state.before = null
    paint()
    return tell(`The page is saved as ${state.version}.`, id, true)
  }
  return tell(line ? `Nothing was changed on the page. ${args.why ?? ''}` : args.why ?? 'Nothing was changed.', id, !line)
}
async function drafts(list, id) {
  Object.assign(state, { drafts: {}, page: null, parts: [], selected: null, before: null, saved: false })
  list.slice(0, 3).forEach((d, i) => { state.drafts['ABC'[i]] = { ...d, status: 'being drawn' } })
  const mine = state.drafts
  state.busy.set('draw', 'Drawing three drafts')
  paint()
  tell(`Three drafts have just started and are not ready: ${Object.entries(mine).map(([l, d]) => `${l} is ${d.idea}`).join(', ')}. They appear on the page as they finish.`, id)
  await Promise.all(Object.entries(mine).map(async ([l, d]) => {
    try {
      const x = await stream('/api/draw', { what: d.picture }, (url, ms) => { if (d.status === 'being drawn') { d.url = url; note(`First look at ${l}`, { ms }); paint() } })
      d.url = x.url
      if (d.status === 'being drawn') d.status = 'ready'
      note(`Draft ${l} finished (${d.idea})`, { ms: x.ms })
    } catch (e) {
      if (d.status === 'being drawn') d.status = 'failed'
      note(`Draft ${l} failed: ${e.message}`)
    }
    paint()
  }))
  if (mine !== state.drafts) return
  state.busy.delete('draw')
  paint()
  const ready = Object.entries(mine).filter(([, d]) => d.status === 'ready')
  if (state.page) return
  await tell(ready.length ? `Finished and on screen now: ${ready.map(([l, d]) => `${l}, ${d.idea}`).join('; ')}.` : 'The drafts could not be drawn.', null, true)
}
async function put(l, id = null) {
  const d = state.drafts[l]
  if (d?.status !== 'ready') return tell(`Draft ${l} is not ready, so it is not on the page.`, id, !line)
  Object.assign(state, { page: l, parts: [], selected: null, before: null, saved: false })
  paint()
  note(`Draft ${l} is on the page`)
  tell(`Draft ${l}, ${d.idea}, is on the page now.`, id, !line)
  const small = await pixels(d.url, 768, 512)
  const p = await post('/api/parts', { picture: small.c.toDataURL('image/jpeg', 0.9) })
  if (state.page !== l) return
  state.parts = p.parts
  note(`Found ${p.parts.length} parts to tap`, { ms: p.ms })
  paint()
}
function select(p) {
  state.selected = p
  paint()
  note(`Selected ${p.name}`)
  tell(`The person has just selected ${p.name} in the picture. "This" now means ${p.name}.`)
}
async function change(what, id = null) {
  const p = state.selected
  const d = state.drafts[state.page]
  if (!p || !d) return tell('Nothing is selected on the page, so nothing was changed. Ask the person to tap the part they mean.', id, !line)
  state.busy.set('change', `Changing ${p.name}`)
  state.before = null
  paint()
  tell(`Changing ${p.name} has just started. It is not finished.`, id)
  const was = d.url
  const old = await pixels(was)
  const x = await stream('/api/change', { png: old.c.toDataURL('image/png').split(',')[1], part: p.name, change: what }, () => {})
  const fresh = await pixels(x.url)
  const s = performance.now()
  const rect = [Math.max(0, p.x0 * W - 12), Math.max(0, p.y0 * H - 12), Math.min(W, p.x1 * W + 12), Math.min(H, p.y1 * H + 12)].map(Math.round)
  const joined = join(old.data(), fresh.data(), rect)
  old.g.putImageData(new ImageData(joined, W, H), 0, 0)
  if (d !== state.drafts[state.page]) return
  d.url = old.c.toDataURL('image/png')
  Object.assign(state, { before: was, cut: Math.round(((p.x0 + p.x1) / 2) * 100), saved: false })
  state.busy.delete('change')
  note(`Changed ${p.name}: ${what}`, { ms: x.ms })
  note(`Joined it so nothing outside ${p.name} moved`, { ms: performance.now() - s })
  paint()
  await tell(`The change to ${p.name} is finished and on screen, with before and after. The rest of the picture is exactly the same.`, null, true)
}
function undo() {
  state.drafts[state.page].url = state.before
  state.before = null
  note('Undone')
  paint()
  tell('The person undid the last change.')
}

// ---- the call
function addWords(who, e) {
  lastWord = performance.now()
  const last = lines.at(-1)
  if (last?.who === who && e.start_ms - last.end < 1500) Object.assign(last, { text: last.text + e.delta, end: e.end_ms })
  else lines.push({ who, text: e.delta, end: e.end_ms, at: Math.round(performance.now() - from) })
  $(who === 'Sophia' ? 'said' : 'heard').textContent = who === 'Sophia' ? lines.at(-1).text : `You: “${lines.at(-1).text.trim()}”`
}
function hear(e) {
  if (e.type === 'session.started') note('The call started')
  else if (e.type === 'session.input_transcript.delta') addWords('Person', e)
  else if (e.type === 'session.output_transcript.delta') addWords('Sophia', e)
  else if (e.type === 'session.delegation.created') {
    note('Sophia handed over a task')
    handle(e.delegation.id).catch(oops)
  } else if (e.type === 'decision.event' && e.delegation_id === null) {
    const p = e.event.decision.answers[0]?.probability ?? 0
    if (p >= 0.5) note(`Heard a likely correction (${Math.round(p * 100)}%)`)
  } else if (e.type === 'session.closed') hangUp()
  else if (e.type === 'error') note(`The voice reported: ${e.error?.message ?? 'an error'}`)
}
async function start() {
  $('talk').disabled = true
  $('said').textContent = 'Connecting'
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    peer = new RTCPeerConnection()
    peer.ontrack = (e) => { $('sound').srcObject = e.streams[0] }
    mic.getTracks().forEach((t) => peer.addTrack(t, mic))
    const ch = peer.createDataChannel('oai-events')
    ch.onmessage = (m) => hear(JSON.parse(m.data))
    ch.onopen = () => { line = ch; $('said').textContent = 'Listening. Ask for a picture for this page.'; $('orb').dataset.live = '' }
    peer.onconnectionstatechange = () => { if (['failed', 'closed'].includes(peer?.connectionState)) hangUp() }
    await peer.setLocalDescription(await peer.createOffer())
    if (peer.iceGatheringState !== 'complete') await Promise.race([new Promise((r) => peer.addEventListener('icegatheringstatechange', () => peer.iceGatheringState === 'complete' && r())), wait(3000)])
    const { sdp } = await post('/api/voice', { sdp: peer.localDescription.sdp })
    await peer.setRemoteDescription({ type: 'answer', sdp })
    $('talk').textContent = 'End the call'
    timer = setInterval(async () => { if (!(await post('/api/allowed', {})).ok) end() }, 5000)
  } catch (e) {
    note(`The call did not start: ${e.message}`)
    $('said').textContent = `The call did not start. ${e.message}`
    hangUp()
  }
  $('talk').disabled = false
}
let timer = 0
function end() {
  if (line) line.send(JSON.stringify({ type: 'session.close' }))
  setTimeout(hangUp, 1500)
}
function hangUp() {
  if (!peer) return
  clearInterval(timer)
  peer.getSenders().forEach((s) => s.track?.stop())
  const p = peer
  if (!line) $('said').textContent = 'The call could not connect. Check the microphone and the network, then try again.'
  peer = null
  line = null
  p.close()
  delete $('orb').dataset.live
  $('talk').textContent = 'Start talking'
  note('The call ended')
  post('/api/ended', {}).then(() => post('/api/notes', { notes, lines })).catch(() => {})
}
$('talk').onclick = () => (peer ? end() : start())
addEventListener('pagehide', () => { if (peer) navigator.sendBeacon('/api/ended', new Blob(['{}'], { type: 'application/json' })) })
$('type').onsubmit = (e) => {
  e.preventDefault()
  const text = $('words').value.trim()
  if (!text) return
  $('words').value = ''
  lines.push({ who: 'Person', text })
  $('heard').textContent = `You: “${text}”`
  note(`You typed: ${text}`)
  handle().catch(oops)
}
paint()
