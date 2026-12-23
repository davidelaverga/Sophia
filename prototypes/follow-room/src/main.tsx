// The room: one stage for the board of design directions and for explanations. What the person says decides which of them is on it; the other one stays.
// An explanation is written part by part, each part is looked at, and only then does Sophia talk about it.
import { useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import '@/lib/components/theme.css'
import '@/lib/components/components.css'
import { boardEye, drawEye } from './eye'
import { keep } from './board'
import * as designs from './designs'
import { boxAt, element, moved, named, reading, standing, titleOf, wordsOf, type Box } from './attention'
import { calling, end, post, start, steer, talking, tell } from './call'
import { closure, controlsOf, missing, partsOf, patch, reader, split, type BoxLine, type Next, type Part, type Step } from './tale'
import { Page, about, library, portrait, shot, type State } from './view'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const check = reader(library.toJSONSchema())

// ---- what is known
type Look = { state: 'looking' | 'ready' | 'faulty'; problem?: string }
type Explained = { id: number; question: string; title: string; code: string; writing: boolean; vars: State; start?: State; sources: { url: string; title: string }[]; notes?: string; topic: Topic; part?: Part; next?: Next; words?: string; lines?: Step[]; boxes?: BoxLine[] }
/** A topic: its overview, the parts it falls into, and which of them were explained. */
type Topic = { title: string; plan: (Part & { page?: number })[]; depth: string; sources: boolean; }
const fresh = (): Topic => ({ title: '', plan: [], depth: 'everyday', sources: false })
let topic = fresh() // the one that is talked about
let count = 0
const left = (t: Topic) => t.plan.filter((p) => !p.page)
let page: Explained = { id: 0, question: '', title: '', code: '', writing: false, vars: {}, sources: [], topic: fresh() }
const kept: Explained[] = [] // everything explained so far, topic by topic; `page` is the newest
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
  return kept.map((e) => (
    <section key={e.id} id={`e${e.id}`} className="entry">
      <p className="asked">{e.question}</p>
      {e.code ? <div className="shown"><Page question={e.question} code={e.code} writing={e.writing} start={e.start} onState={(s) => controls(e, s)} ask={(t) => ask(t)} /></div> : <p className="empty">{status}</p>}
      {e.sources.length > 0 && <p className="sources">Read for this: {e.sources.map((s, i) => <span key={s.url}>{i > 0 && ' · '}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></span>)}</p>}
      {!page.writing && e.code && e === kept.findLast((x) => x.topic === e.topic) && <Offer topic={e.topic} />}
    </section>
  ))
}
/** What comes next in this topic. The first button is what Sophia offers; the others are there for whoever wants another order. */
function Offer({ topic }: { topic: Topic }) {
  const [first, ...rest] = left(topic)
  if (!first) return null
  return (
    <div className="offer">
      <button className="deeper" onClick={() => goInto(first, topic)}><b>Go deeper: {first.title}</b><span>{first.about}</span></button>
      {rest.length > 0 && <p>Or first: {rest.map((p) => <button key={p.title} title={p.about} onClick={() => goInto(p, topic)}>{p.title}</button>)}</p>}
    </div>
  )
}
function goInto(part: Part, of: Topic) {
  if (page.writing) return
  topic = of
  heard(`Go deeper: ${part.title}`)
  if (talking()) tell(`The person pressed “Go deeper: ${part.title}”. The page is being written. Wait for your lines.`)
  heardUpTo = lines.length
  handled.push(`go deeper: ${part.title}`)
  deeper(part, `Go deeper: ${part.title}`)
}
let status = 'Writing the page'
let inView = 0 // the explanation in the middle of the screen
function List() {
  useSyncExternalStore((f) => { seen.add(f); return () => seen.delete(f) }, () => version)
  const boards = board.pictures.size > 0 && <li key="board"><button className="boards" onClick={() => put('designs')} aria-current={place === 'designs' || undefined}>Design directions<span ref={(n) => n?.replaceChildren(...[...board.pictures.values()].slice(-4).map(mini))} /></button></li>
  return <ol>{boards}{kept.flatMap((e, i) => [
    <li key={e.id} className={e.part && 'part'}><button onClick={() => { put('topic'); takeOver(); show(e.id) }} aria-current={(place === 'topic' && e.id === inView) || undefined}>{e.part?.title ?? (e.title || e.question)}</button></li>,
    ...(!page.writing && e.topic === topic && kept[i + 1]?.topic !== topic ? left(topic).map((p) => <li key={p.title} className="part later"><button onClick={() => goInto(p, topic)} title={`Not explained yet: ${p.about}`}>{p.title}</button></li>) : []),
  ])}</ol>
}
function mini(p: { now: HTMLCanvasElement; letter: string }) {
  const c = Object.assign(document.createElement('canvas'), { width: 96, height: 64 })
  c.getContext('2d')!.drawImage(p.now, 0, 0, 96, 64)
  if (board.chosen === p.letter) c.dataset.chosen = ''
  return c
}
/** Moves only the explanations, never the window around them. */
function reveal(e: HTMLElement | null) {
  const st = $('stage')
  if (e) st.scrollTo({ top: st.scrollTop + e.getBoundingClientRect().top - st.getBoundingClientRect().top - 4, behavior: 'smooth' })
}
/** Goes to where Sophia speaks, unless it can already be seen well. */
function follow(e: HTMLElement | null) {
  const [s, r] = [$('stage').getBoundingClientRect(), e?.getBoundingClientRect()]
  if (r && !(r.top > s.top - 8 && (r.bottom < s.bottom || r.top < s.top + s.height * 0.2))) reveal(e)
}
const show = (id: number) => reveal(document.getElementById(`e${id}`))
createRoot($('view')).render(<Stage />)
createRoot($('list')).render(<List />)

/** Moves controls as a person would: what the person set before stays. */
function move(set: State) {
  const ok = Object.fromEntries(Object.entries(set).filter(([k]) => k.startsWith('$') && page.code.includes(k)))
  if (!Object.keys(ok).length) return
  page.vars = { ...page.vars, ...ok }
  page.start = page.vars
  changed()
}
// ---- what stands on the stage
type Place = 'empty' | 'designs' | 'topic'
let place: Place = 'empty'
const { board } = designs
/** Puts the board or the explanations on the stage. An explanation that is left half told waits where it was. */
function put(to: Place) {
  if (place === to) return
  if (place === 'topic' && (toTell() || page.writing)) paused = 'away'
  place = to
  $('room').dataset.on = to
  dirty = true
  note(to === 'designs' ? 'The board is on the stage' : 'The explanation is on the stage')
  changed()
}
/** Everything in the room that is still being made, in words. */
function doing() {
  const busy = designs.state().pictures.filter((p) => p.busy).map((p) => `picture ${p.letter} is ${p.busy}`)
  if (page.writing) busy.push(`“${page.title || page.question}” is being written, and parts of it are not on the page yet`)
  else if (toTell()) busy.push(place === 'topic' ? 'the explanation is on the page and Sophia is talking through it' : 'the last explanation was left in the middle')
  if (readingUp) busy.push('Sophia is reading up before she draws; nothing is drawn yet')
  return busy.join('; ')
}
const news: string[] = [] // results from the board that wait until Sophia has finished explaining
/** A result from the board. It never cuts into an explanation. */
async function report(text: string, id: string | null = null) {
  note(`From the board: ${text}`)
  if (place === 'topic' && !paused && (toTell() || page.writing)) { news.push(text); return tell(`${text} Do not mention it now, you are explaining something. It comes later.`, id) }
  if (!talking()) { lines.push({ who: 'Sophia', text, end: 0, at: now() }); $('said').textContent = text; return }
  for (let i = 0; i < 100 && performance.now() - lastSound < 1300; i++) await wait(100)
  tell(text, id, true)
}
function choose(letter: string, id: string | null = null) {
  const p = board.pictures.get(letter)
  if (!p) return
  Object.assign(board, { chosen: (board.chosen as string | null) === letter && !id ? null : letter })
  put('designs')
  designs.show(letter)
  if (board.chosen) report(talking() ? `${letter}, “${p.title}”, is chosen and marked on the board. Say so warmly in one sentence, and ask what comes next: refine it, or something else.` : `${letter} is chosen. Shall we refine it, or go on with something else?`, id)
}
let readingUp = false
Object.assign(designs.io, { settled: () => turn, note, tell, report, talking, post, choose })
designs.mount($('board'))
designs.onChange(() => { dirty = true; changed() })

// ---- writing a page, or changing the one on screen
async function write(question: string, change: boolean, how: { depth: string; sources: boolean }, part?: Part) {
  // A change waits for the page it belongs to. A new subject stops the writing, and what is there stays.
  const about = page
  if (change) {
    await writing
    if (page !== about) throw new DOMException('Another subject came first', 'AbortError')
  } else {
    stopWriting?.abort()
    if (page.id && !page.code) kept.splice(kept.indexOf(page), 1)
  }
  const stop = (stopWriting = new AbortController())
  const base = change ? page.code : ''
  const old = change ? steps.filter((_, i) => !done.has(i)) : [] // what was still to be said comes after the change
  const s = performance.now()
  const picture = place === 'designs' ? designs.large() : null // the design they were looking at when they asked
  put('topic')
  if (!change) {
    page.writing = false
    if (!part) topic = { ...fresh(), depth: how.depth, sources: how.sources }
    const before = kept.findLastIndex((e) => e.topic === topic)
    page = { id: ++count, question: part?.about ?? question, title: '', code: '', writing: true, vars: {}, sources: [], topic, part, notes: part && kept.find((e) => e.topic === topic)?.notes }
    offered = false
    leading = true // they asked for this page, so it comes to them
    kept.splice(before < 0 ? kept.length : before + 1, 0, page)
    looks = new Map()
    status = 'Writing the page'
    changed()
    inView = page.id
    setTimeout(() => show(page.id), 60)
  }
  page.writing = true
  steps = []
  done.clear()
  last = -1
  press = null
  fixes = []
  const own = page
  const mine = page.id
  let text = ''
  let first = false
  let told = false
  const known = new Set<string>()
  // A part is explained on its own page, on top of what was said before.
  const context = !change && part && { title: own.topic.title, plan: own.topic.plan.map((p) => ({ ...p, done: Boolean(p.page) })), told: kept.filter((e) => e !== own && e.topic === own.topic).map((e) => `“${e.title}”\n${e.words ?? ''}`).join('\n\n'), part, after: left(own.topic).find((p) => p !== part) ?? null }
  const take = (done: boolean) => {
    if (page !== own) return
    const got = split(text, done)
    if (!got.code.trim() && !got.steps.length) return
    if (got.code.trim()) page.code = fixes.reduce(patch, patch(base, got.code))
    page.boxes = [...(change ? page.boxes ?? [] : []).filter((x) => !got.boxes.some((y) => y.part === x.part && y.box === x.box)), ...got.boxes]
    if (!first && page.code) { first = true; note('First words on the page', { ms: Math.round(performance.now() - s) }) }
    const names = partsOf(page.code)
    page.title ||= page.code.match(/\bTitle\("((?:[^"\\]|\\.)*)"/)?.[1] ?? ''
    steps = [...got.steps.filter((x) => names.includes(x.part)), ...(done ? old.filter((x) => names.includes(x.part)) : [])]
    changed()
    // A part is complete once its lines are written and something else follows them, or everything has been written.
    const raw = text.slice(0, text.lastIndexOf('\n')).split('\n').filter((l) => l.trim())
    const tail = raw.slice(raw.findLastIndex((l) => !l.trim().startsWith('// SAY'))).join('\n')
    const over = /^\/\/\s*(BOX|NEXT)/m.test(text) // these come after all parts
    const whole = names.filter((n) => done || over || (got.steps.some((x) => x.part === n) && !tail.includes(`"part":"${n}"`) && !tail.includes(`"part": "${n}"`) && !missing(page.code, n)))
    for (const n of whole) if (!known.has(n) && (!change || bare(closure(base, n)) !== bare(closure(page.code, n)))) { known.add(n); looks.set(n, { state: 'looking' }); examine(n, mine, got.steps.filter((x) => x.part === n)) }
  }
  walk()
  const r = await fetch('/api/write', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: stop.signal, body: JSON.stringify({ question, view: change ? focus() : undefined, conversation: spoken(), page: base || null, depth: how.depth, sources: how.sources, notes: page.notes, topic: context || undefined, room: designs.summary() || undefined, picture: picture ?? undefined }) })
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
      if (e.reading) {
        note(`Reading: ${e.reading}`)
        status = `Reading ${e.reading}`
        if (!page.code) changed()
        if (!talking()) $('said').textContent = `I am reading up on it: ${e.reading}`
        else if (!told) { told = true; tell('Say now, in two or three sentences: you are looking it up first, what exactly you look for, and why that matters for their question. State no facts yet.', null, true) }
      }
      if (e.notes) { own.notes = e.notes; status = 'Writing the page'; changed(); note('The sources are read', { ms: e.ms, text: e.notes }) }
      if (e.sources) { own.sources = [...own.sources, ...e.sources.filter((x: { url: string }) => !own.sources.some((y) => y.url === x.url))].slice(0, 8); changed() }
      if (e.word) { text += e.word; if (e.word.includes('\n')) take(false) }
    }
  }
  own.writing = false
  take(true)
  if (page === own) own.lines = steps
  const end = split(text, true)
  if (!change) {
    own.next = end.next ?? undefined
    own.words = [...end.code.matchAll(/\bText\("((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).concat(end.steps.map((x) => x.say)).join(' ').slice(0, 3500)
    if (!part) Object.assign(own.topic, { title: own.title, plan: end.next?.plan ?? [] })
    else { const mine = own.topic.plan.find((p) => p === part); if (mine) mine.page = own.id }
    changed()
  }
  note(change ? 'The change is written' : 'The whole page is written', { ms: Math.round(performance.now() - s), text })
}

const bare = (s: string) => s.replace(/\s+/g, '')

/** Looks at one part, in every step it goes through, and repairs it once if something is wrong. */
async function examine(part: string, id: number, its: Step[]) {
  const s = performance.now()
  try {
    for (const round of [1, 2, 3]) {
      const errors = check(page.code, part)
      const text = closure(page.code, part)
      if (!errors.length && !/\b(Svg|Chart|SearchImage|Table|Map|HtmlView|Grid|Row)\(/.test(text)) break
      const sets = its.reduce<State[]>((all, x) => (Object.keys(x.set).length ? [...all, { ...all.at(-1), ...x.set }] : all), []).slice(0, 4)
      const { url, left } = await portrait(page, part, sets.length ? sets : [{}], Math.min(760, $('view').clientWidth - 56))
      if (page.id !== id) return
      shots.push(url)
      for (const q of left) errors.push(`no fitting picture was found for "${q}", so its place is left out; take the slot and its caption out, or say it another way`)
      const r = await post('/api/look', { part, statements: text, picture: url, errors, question: page.question })
      if (page.id !== id) return
      note(`Looked at ${part}: ${r.ok ? 'right' : r.problem}`, { ms: r.ms, seen: r.seen, fix: r.fix })
      if (r.ok) break
      const next = r.fix && round < 3 ? patch(page.code, split(r.fix, true).code) : null
      if (!next || !partsOf(next).includes(part) || check(next, part).length > errors.length) {
        looks.set(part, { state: 'faulty', problem: r.problem ?? r.seen })
        return
      }
      fixes.push(split(r.fix, true).code)
      page.code = next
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
// ---- what the person looks at
let leading = true // Sophia moves the page along with what she says, until the person scrolls: from then on it is theirs
let speaking: { part: string; boxes: string[] } | null = null // what she talks about right now
/** Where the person is. `since` is when they came; `told` means everything about it had already been said by then. */
let stay: { id: number; part: string; since: number; told: boolean } = { id: 0, part: '', since: 0, told: false }
let marked = '' // words the person has marked on a page
let pointed = '' // the thing in a drawing they pressed last
let sent = '' // the last quiet note about all this
let sentTitle = ''
const READS = 1000 // so long on a section means looking at it
const STAYS = 3000 // so long means wanting to be there
const toTell = (part?: string) => steps.some((x, i) => !done.has(i) && (!part || x.part === part))
const here = () => (performance.now() - stay.since > STAYS && !leading ? stay : null)
/** The person reads something that was already explained, or an older page. Nobody talks over that. */
const resting = () => { const h = here(); return Boolean(h && (h.id !== page.id || h.told)) }
function lead() {
  leading = true
  stay.told = false
  note('Sophia leads the page again')
}
function takeOver() {
  if (!leading) return
  leading = false
  stay.since = performance.now()
  note('The person leads the page now')
}
/** What is on their screen, in words. The voice sees the picture, but small text and earlier states only reach it this way. */
function focus(): string {
  const e = kept.find((x) => x.id === stay.id)
  if (place !== 'topic' || !e) return ''
  const controls = standing(e, stay.part)
  return [
    `On their screen now: the section “${titleOf(e, stay.part)}”${e !== page || kept.length > 1 ? ` of “${e.title}”` : ''}.`,
    `It says: ${wordsOf(e, stay.part).slice(0, 420)}`,
    controls && `Its controls: ${controls}.`,
    pointed && `Last pressed in a drawing: ${pointed}.`,
    marked && `Marked words, meant by “this”: “${marked}”.`,
  ].filter(Boolean).join(' ')
}
function inform() {
  const text = focus()
  if (!text || text === sent || !talking()) return
  const e = kept.find((x) => x.id === stay.id)!
  const title = titleOf(e, stay.part)
  tell(`${text}${sentTitle && sentTitle !== title ? ` Before it was “${sentTitle}”; that is no longer on screen.` : ''} This is only for you to know. Say nothing about it now.`)
  sent = text
  sentTitle = title
}
const ring = Object.assign(document.createElement('div'), { id: 'rings' })
$('stage').append(ring)
const back = Object.assign(document.createElement('button'), { id: 'back', type: 'button', hidden: true })
$('room').append(back)
back.onclick = () => { lead(); reveal(element(page, speaking?.part ?? steps[next()]?.part ?? partsOf(page.code)[0] ?? '')) }
let hover: Box | null = null
let press: Press | null = null
function mark(r: DOMRect, kind: string) {
  const s = $('stage').getBoundingClientRect()
  const n = document.createElement('i')
  n.className = kind
  Object.assign(n.style, { left: `${r.left - s.left}px`, top: `${r.top - s.top + $('stage').scrollTop}px`, width: `${r.width}px`, height: `${r.height}px` })
  return n
}
setInterval(() => {
  if (place !== 'topic' || !kept.length) { back.hidden = true; return }
  const at = kept.find((e) => e.id === inView && e.code)
  const r = at && reading($('stage'), at)
  if (r && (r.id !== stay.id || r.part !== stay.part)) {
    stay = { ...r, since: performance.now(), told: r.id === page.id && steps.some((x) => x.part === r.part) && !toTell(r.part) && speaking?.part !== r.part }
    pointed = ''
  }
  if (r && performance.now() - stay.since > READS) inform()
  // What she talks about is lit up, and one press leads back to it when it is out of sight.
  const waits = resting() && toTell()
  const now = !waits && speaking ? element(page, speaking.part) : null
  const s = $('stage').getBoundingClientRect()
  const b = now?.getBoundingClientRect()
  const away = !leading && (b ? b.bottom < s.top + 40 || b.top > s.bottom - 40 : waits)
  back.hidden = !away
  const label = speaking && !waits ? `Back to Sophia: ${titleOf(page, speaking.part)}` : 'Sophia waits while you read. Go on'
  if (away && back.textContent !== label) back.textContent = label
  ring.replaceChildren(...(now && b ? [mark(b, 'talk'), ...named(now, speaking!.boxes, steps[last]?.say ?? '').map((x) => mark(x.rect, 'named'))] : []), ...(hover ? [mark(hover.rect, 'hover')] : []))
}, 150)

// ---- what the person presses
type Press = { page: Explained; part: string; what: string; line: string | null; step: number; at: number }
let pressing: ReturnType<typeof setTimeout> | undefined
let settling = false // a press has just happened, and it is not clear yet whether another one follows
/** Several quick presses are one: only the last is acted on. */
function settle(ms: number, act: () => void) {
  clearTimeout(pressing)
  settling = true
  pressing = setTimeout(() => { settling = false; act() }, ms)
}
let touched = -1e9 // the last time a hand was on the page: without it a change of a control is the page's own
let before: { page: Explained; vars: State } | null = null // how the controls stood before a run of quick presses
/** Every change of a control comes by here, also those Sophia makes herself. */
function controls(e: Explained, vars: State) {
  const old = e.vars
  e.vars = vars
  if (performance.now() - touched > 1500 || !moved(e, old).length) return
  if (before?.page !== e) before = { page: e, vars: old }
  settle(800, () => {
    const [m] = moved(e, before!.vars)
    before = null
    if (!m) return
    const its = e === page ? steps : e.lines ?? []
    const step = its.findIndex((x) => Object.entries(x.set).some(([k, v]) => k === `$${m.name}` && String(v) === String(m.value)))
    pressed({ page: e, part: m.part, what: `moved the control “${m.name}”${m.from && m.from !== m.to ? ` from ${m.from}` : ''} to ${m.to}`, line: its[step]?.say ?? null, step: e === page ? step : -1, at: performance.now() })
  })
}
function pressed(p: Press) {
  if (p.step >= 0 && p.step === saying) return note(`Pressed: the person ${p.what}; she is just talking about it`)
  press = p
  note(`Pressed: the person ${p.what}`, { part: p.part, prepared: Boolean(p.line) })
  inform()
  if (!walkingNow) react()
}
/** One or two sentences about what was pressed. */
async function answer(on: () => boolean) {
  const p = press!
  press = null
  if (p.step >= 0) { done.add(p.step); last = p.step }
  const before = speaking
  saying = p.step
  speaking = p.page === page ? { part: p.part, boxes: boxNames(page, p.part) } : null
  note(`Answering the press after ${((performance.now() - p.at) / 1000).toFixed(1)} s`, { asked: p.what, line: p.line })
  if (p.line) {
    tell(`The person just ${p.what}. Your next line is the answer to that; say it at once.`)
    await speak(p.line, on)
  } else if (talking()) await speak('', on, `The person just ${p.what}, in the section “${titleOf(p.page, p.part)}”. Look at the page and say in one or two sentences what is seen there now, or what this thing does, and why. Then stop.`)
  saying = -1
  cut = false
  speaking = walkingNow ? before : null
}
/** Answers presses while no explanation is running. */
let reacting = false
async function react() {
  if (reacting) return
  reacting = true
  try {
    while (press && !walkingNow && paused !== 'quiet') {
      while (deciding || (talking() && performance.now() - lastSound < 700)) await wait(100)
      if (paused === 'interrupted') paused = false
      if (press && !walkingNow) await answer(() => !walkingNow)
    }
  } finally { reacting = false }
}
const boxNames = (e: Explained, part: string) => [...(e.boxes ?? []).filter((b) => b.part === part).map((b) => b.box)]
const hit = (e: MouseEvent) => boxAt(e.target as Element, e.clientX, e.clientY)
$('stage').addEventListener('pointermove', (e) => { hover = e.buttons ? null : hit(e); $('stage').toggleAttribute('data-press', Boolean(hover)) })
$('stage').addEventListener('pointerleave', () => { hover = null })
$('stage').addEventListener('click', (e) => {
  const b = hit(e)
  const entry = (e.target as Element).closest('.entry')
  const of = kept.find((x) => `e${x.id}` === entry?.id)
  if (!b || !of) return
  const part = partsOf(of.code).find((p) => element(of, p)?.contains(e.target as Node))
  if (!part) return
  const same = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const line = of.boxes?.find((x) => x.part === part && (same(x.box) === same(b.name) || [b.name, ...b.words].some((w) => same(w) === same(x.box))))
  pointed = b.name
  settle(350, () => pressed({ page: of, part, what: `pressed “${b.name}”${b.words.length ? ` (${b.words.join(', ').slice(0, 120)})` : ''} in the drawing`, line: line?.say ?? null, step: -1, at: performance.now() }))
})
for (const kind of ['pointerdown', 'pointerup', 'keydown', 'input']) $('stage').addEventListener(kind, () => { touched = performance.now() }, true)
// A hand on the page takes the lead: the wheel, a finger, the keys that scroll, or the scroll bar.
$('stage').addEventListener('wheel', takeOver, { passive: true })
$('stage').addEventListener('touchmove', takeOver, { passive: true })
$('stage').addEventListener('keydown', (e) => { if (['PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key) || (['ArrowUp', 'ArrowDown'].includes(e.key) && e.target === $('stage'))) takeOver() })
$('stage').addEventListener('pointerdown', (e) => { if (e.target === $('stage') && e.offsetX > $('stage').clientWidth) takeOver() })
let marking: ReturnType<typeof setTimeout> | undefined
document.addEventListener('selectionchange', () => {
  clearTimeout(marking)
  marking = setTimeout(() => {
    const s = getSelection()
    marked = s && !s.isCollapsed && $('view').contains(s.anchorNode) ? s.toString().replace(/\s+/g, ' ').trim().slice(0, 200) : ''
    inform()
  }, 600)
})

// ---- talking through it, one line at a time
const done = new Set<number>() // the lines that were said
let last = -1 // the line said last
let saying = -1 // the line that is being said
let paused: false | 'asked' | 'quiet' | 'interrupted' | 'away' = false
let offered = false // Sophia asked whether to go deeper and waits for the answer
let cut = false // the person spoke in the middle of a line
let lastSound = -1e9 // when anyone was last heard
let lastWord = -1e9 // when the person was last heard
let deciding = 0
let walking = 0
let walkingNow = false
/** The line that comes now: about the section they stay on, else on from the last one, and what was passed over at the end. */
function next(): number {
  const h = here()
  const open = steps.map((x, i) => ({ i, part: x.part })).filter((x) => !done.has(x.i))
  const part = steps[last]?.part
  return (open.find((x) => h && h.id === page.id && x.part === h.part) ?? open.find((x) => x.part === part && x.i > last) ?? open.find((x) => x.part === part) ?? open.find((x) => x.i > last) ?? open[0])?.i ?? -1
}
async function walk() {
  const me = ++walking
  const id = page.id
  const on = () => me === walking && id === page.id
  const until = async (ok: () => boolean) => { while (on() && !ok()) await wait(120); return on() }
  const quiet = (ms: number) => performance.now() - lastSound > ms
  const free = () => {
    if (paused === 'interrupted' && !deciding && quiet(3500)) { paused = false; note('Going on after the interruption') }
    return !paused && !deciding && (!talking() || quiet(900))
  }
  walkingNow = true
  try {
    while (on()) {
      let i = -1
      if (!(await until(() => {
        if (!free() || settling) return false
        if (press) return true
        i = next()
        if (i < 0) return !page.writing
        // They have just gone somewhere else: see first whether they stay there.
        if (!leading && stay.part !== steps[i]!.part && performance.now() - stay.since < STAYS) return false
        return !resting() && ['ready', 'faulty'].includes(looks.get(steps[i]!.part)?.state ?? (page.writing ? '' : 'ready'))
      }))) return
      if (press) { await answer(on); continue }
      if (i < 0) break
      const step = steps[i]!
      const look = looks.get(step.part)
      const skipped = i < last && !steps.some((x, j) => done.has(j) && x.part === step.part)
      const from = steps[last]?.part
      done.add(i)
      last = i
      speaking = { part: step.part, boxes: boxNames(page, step.part) }
      const to = element(page, step.part)
      if (leading) follow(to)
      move(step.set)
      await wait(500)
      note(`Line ${i + 1}: ${step.say}`, { set: step.set, part: step.part, leading })
      if (from !== step.part) {
        const title = titleOf(page, step.part)
        if (skipped) tell(`The next line is about “${title}”, which was passed over before. Begin with a few words that you come back to it.`)
        else if (!leading && stay.part !== step.part) tell(`The next line is about “${title}”. It is not on their screen. Begin with a few words on where it is: further ${partsOf(page.code).indexOf(step.part) > partsOf(page.code).indexOf(stay.part) ? 'down' : 'up'}.`)
        else if (here()?.part === step.part) tell(`They went to “${title}” by themselves, and your next line is about it. Go there with them, without remarking on it.`)
      }
      if (to?.querySelector('[data-looking]')) tell('A picture in this part is still being looked for. Do not speak as if it were there.')
      if (look?.state === 'faulty') tell(`Something in this part of the page is not right: ${look.problem} If you speak about it, say so.`)
      saying = i
      await speak(step.say, on)
      saying = -1
      if (!on()) return
      if (cut) { cut = false; done.delete(i); note('That line was interrupted, it comes again') }
    }
    if (!on()) return
    speaking = null
    note('The explanation is finished')
    // The offer comes once for each page, after the last line.
    const board = news.splice(0).join(' ') // what became ready meanwhile comes first, so that the offer stays the last thing they hear
    const say = [board && (talking() ? `From the board, in a few words: ${board} Then:` : board), page.next?.say ?? 'That is on the page now. Is it clear?'].filter(Boolean).join(' ')
    if (page.next && left(page.topic).length) offered = true
    page.next = undefined
    note(`Sophia offers: ${say}`)
    await speak(say, on)
  } finally {
    if (me === walking) { walkingNow = false; speaking = null; if (press) react() }
  }
}
/** Someone who stays elsewhere or presses something is not made to wait for a long line: she ends the sentence she is in. */
let breaking = false
function breakOff(at: number, text: string) {
  const heard = lines.filter((l) => l.who === 'Sophia' && l.at >= at - 50).map((l) => l.text).join(' ').split(/\s+/).length
  if (breaking || text.split(/\s+/).length - heard < 14) return
  breaking = true
  note('Asked her to end the sentence')
  steer('Finish the sentence you are in and stop there. The person has turned to something else; your next line is about that.')
}
async function speak(text: string, on: () => boolean, cue = `Say now: ${text}`) {
  cut = false
  breaking = false
  if (!talking()) {
    $('said').textContent = text
    lines.push({ who: 'Sophia', text, end: 0, at: now() })
    return wait(900 + text.length * 40)
  }
  const at = performance.now()
  const since = now()
  const about = speaking?.part
  tell(cue, null, true)
  // She has said it once she was heard after getting it and has been quiet for a moment.
  while (on() && performance.now() - at < 60000 && !paused) {
    if (lastSound > at + 200 && performance.now() - lastSound > 900) break
    if (lastSound < at && performance.now() - at > 9000) { note('The line was not spoken'); break }
    const h = here()
    if (lastSound > at && about && (press || (h && h.id === page.id && h.part !== about && toTell(h.part)))) breakOff(since, text)
    await wait(100)
  }
  cut = Boolean(paused)
}

// ---- acting on what was asked
const spoken = () => lines.slice(-14).map((l) => `${l.who}: ${l.text.trim()}`).join('\n')
const personal = () => lines.filter((l) => l.who === 'Person').map((l) => l.text).join('\n')
let decidedOn: string | null = null
let writing: Promise<unknown> = Promise.resolve()
let heardUpTo = 0 // the words before this were acted on
let turn: Promise<unknown> = Promise.resolve()
/** One request at a time, so each knows what the one before it started. */
function handle(id: string | null) {
  deciding++
  const mine = turn.then(() => act(id)).finally(() => { deciding-- })
  turn = mine.catch(() => {})
  return mine.catch((e) => { if ((e as Error).name === 'AbortError') return; note(`Something failed: ${(e as Error).message}`); $('said').textContent = `That did not work. ${(e as Error).message}`; tell(`That did not work: ${(e as Error).message}`, id, true) })
}
async function act(id: string | null) {
  // A request can arrive in the middle of a sentence. What comes after the pause for breath belongs to it.
  if (id) for (let i = 0; i < 50 && performance.now() - lastWord < 1000; i++) await wait(100)
  const from = lines.slice(heardUpTo).filter((l) => l.who === 'Person')
  const latest = from.map((l) => l.text.trim()).join(' ')
  const words = personal()
  if (id && (decidedOn === words || !latest)) { note('The same request came twice; the second was ignored'); return tell('Nothing new was asked. If you were given a line, say it; otherwise wait.', id) }
  decidedOn = words
  const upTo = lines.length
  const onTopic = place === 'topic'
  const d = await post('/api/decide', { conversation: spoken(), latest, stage: place, board: board.pictures.size ? designs.state() : null, page: page.code, title: page.title, explained: kept.filter((e) => !onTopic || e !== page).map((e) => ({ number: e.id, title: e.title || e.question })), view: onTopic ? focus() : '', controls: onTopic ? controlsOf(page.code, page.vars) : {}, handled: handled.slice(-4), status: doing(), left: page.writing ? [] : left(topic).map(({ title, about }) => ({ title, about })), offered: offered && onTopic })
  note(`Decided: ${d.name.replaceAll('_', ' ')}`, { ms: d.ms, args: { depth: d.depth, sources: d.sources, sure: d.sure, part: d.part } })
  // Words that ask for nothing yet stay, so the next request is read together with them.
  if (d.name === 'nothing') return tell('Nothing was asked yet. If the person broke off, wait. Otherwise answer in a few words.', id)
  heardUpTo = upTo
  handled.push(`${d.name.replaceAll('_', ' ')}: ${latest}`.slice(0, 200))
  if (d.name === 'draw_designs' || d.name === 'change_design') {
    // What was on the stage goes along, so a drawing can take up something from an explanation.
    await look()
    const view = eye.toDataURL('image/jpeg', 0.85)
    put('designs')
    if (!talking()) $('said').textContent = 'One moment, I am on it.'
    if (d.name === 'draw_designs' && d.sources) {
      // Reading takes a while, so it goes on by itself; the person can go on talking.
      readingUp = true
      note('Reading before drawing')
      tell('Say now, in one sentence: you first look up what is out there in this field, and the directions follow after that. Nothing is drawn yet.', id, true)
      const conversation = spoken()
      post('/api/read', { conversation, question: `Before design directions are drawn for this: ${latest} Find out what is typical in this field, which few examples stand out and what exactly they look like or how they are laid out, and what nobody does yet.`, depth: 'everyday' })
        .then((r) => { note('The reading is done', { ms: r.ms, text: r.notes }); if (talking()) tell(`This was found while reading, for you to know: ${r.notes.slice(0, 1200)}`); return r.notes as string })
        .catch((e) => { note(`Reading failed: ${e.message}`); report('Looking things up did not work, so the directions are drawn without it. Say so.'); return undefined })
        .then((notes) => { readingUp = false; return designs.act({ conversation, latest, view, notes }, null) })
        .catch((e) => { readingUp = false; report(`That did not work: ${e.message}`) })
    } else await designs.act({ conversation: spoken(), latest, view }, id)
  } else if (d.name === 'show_designs') {
    const back = !onTopic ? '' : 'The board is on the stage again. '
    put('designs')
    if (d.all) designs.show(null)
    else if (d.picture) designs.show(d.picture)
    if (!talking()) $('said').textContent = 'Here it is.'
    else tell(`${back}${board.large ? `Picture ${board.large} is large.` : 'All pictures are side by side.'} ${back ? 'Pick up in one short sentence where the two of you had left it, and wait.' : 'Say one short thing you notice, and wait.'}${doing() ? ` Still going on: ${doing()}.` : ''}`, id, true)
  } else if (d.name === 'choose_design') {
    if (d.picture) choose(d.picture, id)
    else { put('designs'); report(talking() ? 'It is not clear which picture they choose. Ask for the letter in a few words.' : 'Which one do you mean? Tell me the letter.', id) }
  } else if (d.name === 'ask_back') {
    if (talking()) tell('It is still open what they want to have in the end. Ask one short, natural question about their wish itself: what it is for, what they have so far, or what would help them most first. Do not list what you can do.', id, true)
    else report('Tell me a little more: what is it for, and what would help you most first?')
  } else if (d.name === 'explain' || d.name === 'change_page') {
    paused = false
    const change = d.name === 'change_page'
    tell(change ? 'The change has started, it is not on the page yet; it may first wait until the page is finished. Your lines follow; do not say the change is there before a line speaks of it.' : 'The page is being written. Wait for your lines, do not explain yet.', id)
    launch(latest, change, d)
  } else if (d.name === 'go_deeper') {
    tell('The next part is being written. Say in a few words that you go into it, then wait for your lines.', id)
    // Something they name that is not in the plan becomes a part of its own.
    deeper((d.part === null ? null : left(topic)[d.part]) ?? { title: latest.slice(0, 60), about: latest }, latest)
  } else if (d.name === 'no_more') {
    offered = false
    paused = 'asked'
    tell('They do not want to go deeper now. Say in a few warm words that this is fine and that the other parts stay in the list. Do not offer again.', id, true)
    if (!talking()) $('said').textContent = 'That is fine. The other parts stay in the list.'
  } else if (d.name === 'move_control') {
    move(d.set)
    note('Moved a control', { args: d.set })
    inform()
    if (talking()) tell('The control has moved. Look at the page and say in one or two sentences what is seen now and why.', id, true)
    else $('said').textContent = 'There, have a look.'
  } else if (d.name === 'go_back') {
    const e = kept.find((x) => x.id === d.back)
    const half = e === page && (toTell() || page.writing)
    const asking = e === page && offered
    put('topic')
    if (e) { paused = 'asked'; topic = e.topic; offered = asking; leading = true; changed(); show(e.id) }
    tell(!e ? 'That explanation does not exist.' : half ? `“${e.title || e.question}” is on the stage again. You had stopped in the middle, before this: “${steps[next()]?.say.slice(0, 200) ?? 'the rest'}”. Say in one short sentence where you were, and ask whether to go on.` : `“${e.title || e.question}” is on the stage again. ${asking ? `You had offered to go deeper: ${left(topic)[0]?.title}. Ask again in a few words.` : 'Answer what was asked about it.'}`, id, true)
    if (!talking()) $('said').textContent = half ? 'Here we stopped in the middle. Shall I go on?' : 'Here it is.'
  } else if (d.name === 'walk_through') {
    put('topic')
    paused = false
    tell('Your lines follow from the start.', id)
    lead()
    if (!page.writing) { done.clear(); last = -1; walk() }
  } else if (d.name === 'go_on') { put('topic'); paused = false; if (resting()) lead(); tell('Going on. Your next line follows.', id) }
  else if (d.name === 'pause') { paused = 'quiet'; tell('Paused. Say nothing more until the person speaks.', id) }
  else if (d.name === 'still_coming') tell(`That is still being made: ${doing()}. Say so in one sentence.`, id, true)
  else {
    if (onTopic && talking() && stay.id === page.id) toldBySelf(page.id, stay.part)
    tell(`Answer yourself, ${onTopic ? 'as fully as the question needs' : 'in one to three sentences, from what you see and know'}; nothing on the stage changes.${onTopic && focus() ? ` ${focus()} If they say “this” or “here”, they mean that.` : ''}${offered && onTopic ? ` Then come back to your offer in a few words: ${left(topic)[0]?.title}.` : ''}${onTopic && page.notes ? ` What was read for this page: ${page.notes.slice(0, 800)}` : ''}`, id, true)
  }
}
/** When she has explained a whole section in an answer of her own, its lines would only repeat it. */
async function toldBySelf(id: number, part: string) {
  const from = performance.now()
  const first = lines.length
  while (performance.now() - from < 120000 && !(lastSound > from + 300 && performance.now() - lastSound > 1300)) await wait(100)
  const own = lines.slice(first)
  if (page.id !== id || own.some((l) => l.who === 'Person') || own.map((l) => l.text).join(' ').split(/\s+/).length < 60) return
  const its = steps.flatMap((x, i) => (x.part === part && !done.has(i) ? [i] : []))
  for (const i of its) done.add(i)
  if (its.length) note(`She explained ${part} in her own words, so its ${its.length} lines are not said again`)
}
function launch(words: string, change: boolean, how: { depth: string; sources: boolean }, part?: Part) {
  if (!talking()) $('said').textContent = 'One moment, I am putting it on the page.'
  const job = write(words, change, how, part)
  const target = page
  writing = job.catch(() => {})
  job.catch((e) => { if (e.name === 'AbortError') return; target.writing = false; changed(); note(`Writing failed: ${e.message}`); $('said').textContent = `That did not work. ${e.message}`; tell(`The page could not be written: ${e.message}`, null, true) })
}
/** One part of the topic, with the depth of its overview; what was looked up for the overview is looked up for the part too. */
function deeper(part: Part, words: string) {
  if (page.writing) return
  paused = false
  launch(words, false, topic, part)
}
function heard(text: string) {
  lines.push({ who: 'Person', text, end: 0, at: now() })
  $('heard').textContent = `You: “${text}”`
  note(`You typed: ${text}`)
}
function ask(text: string) {
  heard(text)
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
/** The explanation in the middle of the screen. */
let at: HTMLElement | null = null
function watched() {
  const mid = $('stage').getBoundingClientRect().top + $('stage').clientHeight / 2
  return [...$('view').querySelectorAll<HTMLElement>('.entry')].findLast((e) => e.getBoundingClientRect().top < mid) ?? null
}
$('stage').addEventListener('scroll', () => {
  hover = null
  const e = watched()
  if (e !== at) dirty = true
  const id = Number(e?.id.slice(1) ?? 0)
  if (id !== inView) { inView = id; changed() }
})
async function look() {
  if (place === 'designs') {
    drawEye()
    const c = eye.getContext('2d')!
    c.fillStyle = '#f3f0f9'
    c.fillRect(0, 0, 1200, 800)
    return c.drawImage(boardEye, 0, 62, 1200, 675)
  }
  const open = $<HTMLDetailsElement>('sees').open
  if (dirty && (calling() || open)) { dirty = false; at = watched(); if (at) whole = await shot(at).catch(() => whole) }
  const g = eye.getContext('2d')!
  const st = $('stage')
  const k = Math.min(1200 / st.clientWidth, 800 / st.clientHeight)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 1200, 800)
  if (whole && at) g.drawImage(whole, (at.getBoundingClientRect().left - st.getBoundingClientRect().left) * k, (at.getBoundingClientRect().top - st.getBoundingClientRect().top) * k, whole.width * k, whole.height * k)
  if (pointer) { g.strokeStyle = '#ff7a00'; g.lineWidth = 6; g.beginPath(); g.arc(pointer.x * k, pointer.y * k, 20, 0, 7); g.stroke() }
}
;(async () => { for (;;) { await look(); await wait((place as Place) === 'designs' ? 250 : 700) } })()
$('mirror').append(eye)

// ---- the call
const on = {
  note,
  state: (text: string) => { $('said').textContent = text },
  joined: () => tell(place === 'empty' ? 'Say now: greet them in a few warm words and ask openly what they would like to work on. Name no examples and nothing you can do. Then wait.' : 'Say now: welcome them back in one short sentence, name what is on the stage, and wait.', null, true),
  task: (id: string) => { note('Sophia handed over a request'); handle(id) },
  words(who: 'Person' | 'Sophia', e: { delta: string; start_ms: number; end_ms: number }) {
    lastSound = performance.now()
    if (who === 'Person') lastWord = lastSound
    const last = lines.at(-1)
    // Words after a request that was already acted on are a line of their own, or they would never be read.
    if (last?.who === who && lines.length > heardUpTo && e.start_ms - last.end < 1500) Object.assign(last, { text: last.text + e.delta, end: e.end_ms })
    else lines.push({ who, text: e.delta, end: e.end_ms, at: now() })
    // “Mhm” and “okay” are listening, not interrupting.
    if (who === 'Person' && !paused && done.size > 0 && !/^\W*((m+h*m*|uh-?huh|a+h+|o+h+|yes|yeah|ok|okay|right|sure|wow|nice|cool|sì|ja|genau)\W*)+$/i.test(lines.at(-1)!.text)) { paused = 'interrupted'; note('Interrupted') }
    if (who === 'Sophia') $('said').textContent = lines.at(-1)!.text
    else $('heard').textContent = `You: “${lines.at(-1)!.text.trim()}”`
  },
  ended(why: string) {
    delete $('orb').dataset.live
    $('talk').textContent = 'Join the room'
    $('said').textContent = why
    walking++
    walkingNow = false
    speaking = null
    note('The call ended')
    post('/api/ended', {}).then(() => post('/api/notes', { notes, lines, pictures: keep(), pages: kept.map(({ question, title, code, sources }) => ({ question, title, code, sources })), shots })).catch(() => {})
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
  if (calling()) { $('talk').textContent = 'Leave the room'; $('orb').dataset.live = '' }
}
$('type').onsubmit = (e) => {
  e.preventDefault()
  const w = $<HTMLInputElement>('words')
  const text = w.value.trim()
  w.value = ''
  if (text) ask(text)
}
for (const b of document.querySelectorAll<HTMLButtonElement>('#welcome button')) b.onclick = () => ask(b.textContent!)
Object.assign(window, { explained: { get place() { return place }, board, news, get page() { return page }, kept, on, get steps() { return steps }, get said() { return done.size }, get done() { return [...done] }, get stay() { return stay }, get leading() { return leading }, focus, get looks() { return [...looks] }, get paused() { return paused }, get offered() { return offered }, notes, shots, lines } })
