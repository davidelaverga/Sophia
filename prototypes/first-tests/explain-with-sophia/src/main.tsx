// The test page: one explanation at a time. The page is written part by part, each part is looked at, and only then does Sophia talk about it.
import { useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import '@/lib/components/theme.css'
import '@/lib/components/components.css'
import { calling, end, post, start, talking, tell } from './call'
import { closure, partsOf, patch, reader, split, type Step } from './tale'
import { Page, about, library, portrait, shot, type State } from './view'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const check = reader(library.toJSONSchema())

// ---- what is known
type Look = { state: 'looking' | 'ready' | 'faulty'; problem?: string }
const page = { id: 0, question: '', code: '', writing: false, vars: {} as State, start: undefined as State | undefined }
let looks = new Map<string, Look>()
let steps: Step[] = [] // the lines of this page
let fixes: string[] = [] // repairs, laid over what is still being written
let stopWriting: AbortController | null = null
const lines: { who: string; text: string; end: number; at: number }[] = []
const notes: object[] = []
const handled: string[] = []
const shots: string[] = []
const from = performance.now()
const now = () => Math.round(performance.now() - from)

const seen = new Set<() => void>()
let version = 0
const changed = () => { version++; seen.forEach((f) => f()) }

function note(what: string, more: { ms?: number; [k: string]: unknown } = {}) {
  notes.push({ t: now(), what, ...more })
  const li = document.createElement('li')
  li.textContent = `${(now() / 1000).toFixed(1)} s: ${what}${more.ms ? `, took ${(more.ms / 1000).toFixed(1)} s` : ''}`
  $('log').append(li)
}
about.note = note

function Stage() {
  useSyncExternalStore((f) => { seen.add(f); return () => seen.delete(f) }, () => version)
  if (!page.code) return <p className="empty">{page.writing ? 'Writing the page' : 'Ask about anything. For example: “Why does the moon change shape?”'}</p>
  return <Page key={page.id} code={page.code} writing={page.writing} start={page.start} onState={(s) => { page.vars = s }} ask={(t) => ask(t)} />
}
createRoot($('view')).render(<Stage />)

/** Moves controls as a person would: what the person set before stays. */
function move(set: State) {
  const ok = Object.fromEntries(Object.entries(set).filter(([k]) => k.startsWith('$') && page.code.includes(k)))
  if (!Object.keys(ok).length) return
  page.vars = { ...page.vars, ...ok }
  page.start = page.vars
  changed()
}
/** The element of a part. The parts on screen follow the order of root. */
function element(part: string): HTMLElement | null {
  const col = $('view').querySelector('[data-theme] > *, .view > * > *')
  let list: Element | null | undefined = col
  while (list && list.children.length === 1) list = list.children[0]
  const names = partsOf(page.code).filter((n) => closure(page.code, n))
  return (list?.children[names.indexOf(part)] as HTMLElement) ?? null
}

// ---- writing a page, or changing the one on screen
async function write(question: string, change: boolean) {
  stopWriting?.abort()
  const stop = (stopWriting = new AbortController())
  const base = change ? page.code : ''
  const old = change ? steps.slice(said) : [] // what was still to be said comes after the change
  const s = performance.now()
  if (!change) {
    Object.assign(page, { id: page.id + 1, question, code: '', vars: {}, start: undefined })
    looks = new Map()
    $('stage').scrollTop = 0
  }
  Object.assign(page, { writing: true })
  Object.assign(about, { question: page.question })
  steps = []
  said = 0
  fixes = []
  const mine = page.id
  let text = ''
  let first = false
  const known = new Set<string>()
  const take = (done: boolean) => {
    const got = split(text, done)
    if (!got.code.trim() && !got.steps.length) return
    if (got.code.trim()) page.code = about.code = fixes.reduce(patch, patch(base, got.code))
    if (!first && page.code) { first = true; note('First words on the page', { ms: Math.round(performance.now() - s) }) }
    const names = partsOf(page.code)
    steps = [...got.steps.filter((x) => names.includes(x.part)), ...(done ? old.filter((x) => names.includes(x.part)) : [])]
    changed()
    // A part is complete once its lines are written and something else follows them, or everything has been written.
    const raw = text.slice(0, text.lastIndexOf('\n')).split('\n').filter((l) => l.trim())
    const tail = raw.slice(raw.findLastIndex((l) => !l.trim().startsWith('// SAY'))).join('\n')
    const whole = names.filter((n) => done || (got.steps.some((x) => x.part === n) && !tail.includes(`"part":"${n}"`) && !tail.includes(`"part": "${n}"`)))
    for (const n of whole) if (!known.has(n) && (!change || bare(closure(base, n)) !== bare(closure(page.code, n)))) { known.add(n); looks.set(n, { state: 'looking' }); examine(n, mine, got.steps.filter((x) => x.part === n)) }
  }
  walk()
  const r = await fetch('/api/write', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: stop.signal, body: JSON.stringify({ question, conversation: spoken(), page: base || null }) })
  if (!r.ok || !r.body) throw new Error((await r.json()).error)
  const dec = new TextDecoder()
  let buf = ''
  for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) {
    buf += dec.decode(c, { stream: true })
    const all = buf.split('\n')
    buf = all.pop()!
    for (const l of all) {
      const e = JSON.parse(l)
      if (e.error) throw new Error(e.error)
      if (e.word) { text += e.word; if (e.word.includes('\n')) take(false) }
    }
  }
  page.writing = false
  take(true)
  note(change ? 'The change is written' : 'The whole page is written', { ms: Math.round(performance.now() - s), text })
}

const bare = (s: string) => s.replace(/\s+/g, '')

/** Looks at one part, in every step it goes through, and repairs it once if something is wrong. */
async function examine(part: string, id: number, its: Step[]) {
  const s = performance.now()
  try {
    for (const round of [1, 2]) {
      const errors = check(page.code, part)
      const text = closure(page.code, part)
      if (!errors.length && !/\b(Svg|Chart|SearchImage|Table|Map|HtmlView|Grid|Row)\(/.test(text)) break
      const sets = its.reduce<State[]>((all, x) => (Object.keys(x.set).length ? [...all, { ...all.at(-1), ...x.set }] : all), []).slice(0, 4)
      const { url, left } = await portrait(page.code, part, sets.length ? sets : [{}], Math.min(760, $('view').clientWidth))
      if (page.id !== id) return
      shots.push(url)
      for (const q of left) errors.push(`no fitting picture was found for "${q}", so its place is left out; take the slot and its caption out, or say it another way`)
      const r = await post('/api/look', { part, statements: text, picture: url, errors, question: page.question })
      if (page.id !== id) return
      note(`Looked at ${part}: ${r.ok ? 'right' : r.problem}`, { ms: r.ms, seen: r.seen, fix: r.fix })
      if (r.ok) break
      const next = r.fix && round === 1 ? patch(page.code, split(r.fix, true).code) : null
      if (!next || !partsOf(next).includes(part) || check(next, part).length > errors.length) {
        looks.set(part, { state: 'faulty', problem: r.problem ?? r.seen })
        return
      }
      fixes.push(split(r.fix, true).code)
      page.code = about.code = next
      changed()
      note(`Repaired ${part}`)
    }
    looks.set(part, { state: 'ready' })
    note(`${part} is ready to be talked about`, { ms: Math.round(performance.now() - s) })
  } catch (e) {
    note(`Could not look at ${part}: ${(e as Error).message}`)
    looks.set(part, { state: 'faulty', problem: 'nobody could check it' })
  }
}
// ---- talking through it, one line at a time
let said = 0
let paused: false | 'asked' | 'interrupted' = false
let cut = false // the person spoke in the middle of a line
let lastSound = -1e9 // when anyone was last heard
let deciding = 0
let walking = 0
async function walk() {
  const me = ++walking
  const id = page.id
  const on = () => me === walking && id === page.id
  const until = async (ok: () => boolean) => { while (on() && !ok()) await wait(120); return on() }
  const quiet = (ms: number) => performance.now() - lastSound > ms
  while (on()) {
    if (!(await until(() => said < steps.length || !page.writing))) return
    if (said >= steps.length) break
    const step = steps[said]!
    if (!(await until(() => ['ready', 'faulty'].includes(looks.get(step.part)?.state ?? (page.writing ? '' : 'ready'))))) return
    if (!(await until(() => {
      if (paused === 'interrupted' && !deciding && quiet(3500)) { paused = false; note('Going on after the interruption') }
      return !paused && !deciding && (!talking() || quiet(900))
    }))) return
    const look = looks.get(step.part)
    element(step.part)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    move(step.set)
    await wait(500)
    said++
    note(`Line ${said}: ${step.say}`, { set: step.set, part: step.part })
    if (element(step.part)?.querySelector('[data-looking]')) tell('A picture in this part is still being looked for. Do not speak as if it were there.')
    if (look?.state === 'faulty') tell(`Something in this part of the page is not right: ${look.problem} If you speak about it, say so.`)
    await speak(step.say, on)
    if (!on()) return
    if (cut) { cut = false; said--; note('That line was interrupted, it comes again') }
  }
  if (on()) { note('The explanation is finished'); if (talking()) tell('Say now: that was the explanation, and ask in one short sentence whether it is clear.', null, true) }
}
async function speak(text: string, on: () => boolean) {
  cut = false
  if (!talking()) {
    $('said').textContent = text
    lines.push({ who: 'Sophia', text, end: 0, at: now() })
    return wait(900 + text.length * 40)
  }
  const at = performance.now()
  tell(`Say now: ${text}`, null, true)
  // She has said it once she was heard after getting it and has been quiet for a moment.
  while (on() && performance.now() - at < 25000 && !paused) {
    if (lastSound > at + 200 && performance.now() - lastSound > 900) break
    if (lastSound < at && performance.now() - at > 9000) { note('The line was not spoken'); break }
    await wait(100)
  }
  cut = Boolean(paused)
}

// ---- acting on what was asked
const spoken = () => lines.slice(-14).map((l) => `${l.who}: ${l.text.trim()}`).join('\n')
const personal = () => lines.filter((l) => l.who === 'Person').map((l) => l.text).join('\n')
let decidedOn: string | null = null
let turn: Promise<unknown> = Promise.resolve()
/** One request at a time, so each knows what the one before it started. */
function handle(id: string | null) {
  deciding++
  const mine = turn.then(() => act(id)).finally(() => { deciding-- })
  turn = mine.catch(() => {})
  return mine.catch((e) => { if ((e as Error).name === 'AbortError') return; note(`Something failed: ${(e as Error).message}`); $('said').textContent = `That did not work. ${(e as Error).message}`; tell(`That did not work: ${(e as Error).message}`, id, true) })
}
async function act(id: string | null) {
  const words = personal()
  if (id && decidedOn === words) { note('The same request came twice; the second was ignored'); return tell('This is already being worked on.', id) }
  decidedOn = words
  let d: { name: string; args: any; ms?: number }
  if (!page.code && !page.writing) d = { name: 'explain', args: { question: lines.findLast((l) => l.who === 'Person')?.text.trim() ?? '' } }
  else {
    d = await post('/api/decide', { conversation: spoken(), page: page.code, state: page.vars, handled: handled.slice(-6), view: eye.toDataURL('image/jpeg', 0.8) })
    note(`Decided: ${d.name.replaceAll('_', ' ')}`, { ms: d.ms, args: d.args })
  }
  handled.push(`${d.name} ${JSON.stringify(d.args)}`.slice(0, 300))
  if (d.name === 'explain' || d.name === 'change_page') {
    paused = false
    const change = d.name === 'change_page'
    tell(change ? 'The change has started, it is not on the page yet. Your lines follow; do not say the change is there before a line speaks of it.' : 'The page is being written. Wait for your lines, do not explain yet.', id)
    if (!talking()) $('said').textContent = 'One moment, I am putting it on the page.'
    write(change ? d.args.wish : d.args.question, change).catch((e) => { page.writing = false; changed(); if (e.name === 'AbortError') return; note(`Writing failed: ${e.message}`); $('said').textContent = `That did not work. ${e.message}`; tell(`The page could not be written: ${e.message}`, id, true) })
  } else if (d.name === 'move_controls') {
    move(Object.fromEntries(d.args.set.map((x: { name: string; value: unknown }) => [x.name, x.value])))
    if (talking()) tell(`The control has moved. Say now: ${d.args.say}`, id, true)
    else $('said').textContent = d.args.say
  } else if (d.name === 'go_on') { paused = false; tell('Going on. Your next line follows.', id) }
  else if (d.name === 'pause') { paused = 'asked'; tell('Paused. Say nothing more until the person speaks.', id) }
  else tell(d.args.fact ? `Answer yourself. Know this: ${d.args.fact}` : 'Answer yourself; nothing on the page changes.', id, true)
}
function ask(text: string) {
  lines.push({ who: 'Person', text, end: 0, at: now() })
  $('heard').textContent = `You: “${text}”`
  note(`You typed: ${text}`)
  if (talking()) tell(`The person pressed or typed: ${text}`)
  handle(null)
}

// ---- what Sophia sees: exactly the part of the page that is on screen, a little behind
const eye = Object.assign(document.createElement('canvas'), { width: 1200, height: 800 })
let whole: HTMLCanvasElement | null = null
let dirty = true
let pointer: { x: number; y: number } | null = null
new MutationObserver(() => { dirty = true }).observe($('view'), { subtree: true, childList: true, attributes: true, characterData: true })
$('stage').addEventListener('pointermove', (e) => { const r = $('stage').getBoundingClientRect(); pointer = { x: e.clientX - r.left, y: e.clientY - r.top } })
$('stage').addEventListener('pointerleave', () => { pointer = null })
async function look() {
  const open = $<HTMLDetailsElement>('sees').open
  if (dirty && (calling() || open)) { dirty = false; whole = await shot($('view')).catch(() => whole) }
  const g = eye.getContext('2d')!
  const st = $('stage')
  const k = Math.min(1200 / st.clientWidth, 800 / st.clientHeight)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 1200, 800)
  if (whole) g.drawImage(whole, 0, -st.scrollTop * k, whole.width * k, whole.height * k)
  if (pointer) { g.strokeStyle = '#ff7a00'; g.lineWidth = 6; g.beginPath(); g.arc(pointer.x * k, pointer.y * k, 20, 0, 7); g.stroke() }
}
;(async () => { for (;;) { await look(); await wait(700) } })()
$('mirror').append(eye)

// ---- the call
const on = {
  note,
  state: (text: string) => { $('said').textContent = text },
  task: (id: string) => { note('Sophia handed over a request'); handle(id) },
  words(who: 'Person' | 'Sophia', e: { delta: string; start_ms: number; end_ms: number }) {
    lastSound = performance.now()
    const last = lines.at(-1)
    if (last?.who === who && e.start_ms - last.end < 1500) Object.assign(last, { text: last.text + e.delta, end: e.end_ms })
    else lines.push({ who, text: e.delta, end: e.end_ms, at: now() })
    // “Mhm” and “okay” are listening, not interrupting.
    if (who === 'Person' && !paused && said > 0 && !/^\W*((m+h*m*|uh-?huh|a+h+|o+h+|yes|yeah|ok|okay|right|sure|wow|nice|cool|sì|ja|genau)\W*)+$/i.test(lines.at(-1)!.text)) { paused = 'interrupted'; note('Interrupted') }
    if (who === 'Sophia') $('said').textContent = lines.at(-1)!.text
    else $('heard').textContent = `You: “${lines.at(-1)!.text.trim()}”`
  },
  ended(why: string) {
    delete $('orb').dataset.live
    $('talk').textContent = 'Start talking'
    $('said').textContent = why
    walking++
    note('The call ended')
    post('/api/ended', {}).then(() => post('/api/notes', { notes, lines, page: page.code, shots })).catch(() => {})
  },
}
/** Hears whether sound is really coming out, because words can arrive before they are spoken. */
$<HTMLAudioElement>('sound').addEventListener('playing', () => {
  const ctx = new AudioContext()
  const meter = ctx.createAnalyser()
  ctx.createMediaStreamSource($<HTMLAudioElement>('sound').srcObject as MediaStream).connect(meter)
  const data = new Float32Array(meter.fftSize)
  const t = setInterval(() => {
    if (!calling()) { clearInterval(t); ctx.close(); return }
    meter.getFloatTimeDomainData(data)
    if (data.some((v) => Math.abs(v) > 0.01)) lastSound = performance.now()
  }, 60)
})
$('talk').onclick = async () => {
  if (calling()) return end(on)
  $<HTMLButtonElement>('talk').disabled = true
  await start(on, eye)
  $<HTMLButtonElement>('talk').disabled = false
  if (calling()) { $('talk').textContent = 'End the call'; $('orb').dataset.live = '' }
}
$('type').onsubmit = (e) => {
  e.preventDefault()
  const w = $<HTMLInputElement>('words')
  const text = w.value.trim()
  w.value = ''
  if (text) ask(text)
}
Object.assign(window, { explained: { page, on, get steps() { return steps }, get said() { return said }, get looks() { return [...looks] }, get paused() { return paused }, notes, shots, lines } })
