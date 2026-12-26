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
import { callId, calling, end, post, start, steer, talking, tell } from './call'
import { closure, controlsOf, altered, missing, partsOf, patch, reader, split, type BoxLine, type Next, type Part, type Step } from './tale'
import { Page, about, library, portrait, shot, type State } from './view'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const check = reader(library.toJSONSchema())

// ---- what is known
type Look = { state: 'looking' | 'ready' | 'faulty'; problem?: string }
type Explained = { id: number; question: string; title: string; code: string; writing: boolean; vars: State; start?: State; sources: { url: string; title: string }[]; notes?: string; topic: Topic; part?: Part; next?: Next; words?: string; boxes?: BoxLine[]
  lines: Line[]; done: Set<number>; last: number // what there is to say, which of it was said, and the line said last
  looks: Map<string, Look>; base: string; fixes: string[]; round: number; failed: boolean; offered: boolean; job: Promise<unknown> } // `base` is the code before what is being written, `fixes` are repairs laid over that, `round` counts the writings, `job` is the latest of them, `offered` that what comes `next` was offered
/** A line of a page. `nr` is its place in the order of writing. */
type Line = Step & { nr: number }
/** A topic: its overview, the parts it falls into, and which of them were explained. */
type Topic = { title: string; plan: (Part & { page?: number })[]; depth: string; sources: boolean; }
const fresh = (): Topic => ({ title: '', plan: [], depth: 'everyday', sources: false })
let topic = fresh() // the one that is talked about
let count = 0
const left = (t: Topic) => t.plan.filter((p) => !p.page)
const blank = (x: Partial<Explained> = {}): Explained => ({ id: 0, question: '', title: '', code: '', writing: false, vars: {}, sources: [], topic, lines: [], done: new Set(), last: -1, looks: new Map(), base: '', fixes: [], round: 0, failed: false, offered: false, job: Promise.resolve(), ...x })
let page = blank() // the explanation Sophia is at; what is left to say on the others waits there
const kept: Explained[] = [] // everything explained so far, topic by topic
/** The page that is being written for the first time. Changes to other pages can go on beside it. */
const making = () => kept.find((e) => e.writing && e.round === 1)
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
      {e.code ? <div className="shown"><Page question={e.question} code={e.code} writing={e.writing} start={e.start} onState={(s) => controls(e, s)} ask={(t) => ask(t)} /></div> : <p className="empty">{e.failed ? 'This page could not be written.' : status}</p>}
      {e.sources.length > 0 && <p className="sources">Read for this: {e.sources.map((s, i) => <span key={s.url}>{i > 0 && ' · '}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></span>)}</p>}
      {!making() && e.code && e === kept.findLast((x) => x.topic === e.topic) && <Offer topic={e.topic} />}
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
  if (making()) return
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
    <li key={e.id} className={e.part && 'part'}><button onClick={() => open(e)} aria-current={(place === 'topic' && e.id === inView) || undefined}>{e.part?.title ?? (e.title || e.question)}</button></li>,
    ...(!making() && e.topic === topic && kept[i + 1]?.topic !== topic ? left(topic).map((p) => <li key={p.title} className="part later"><button onClick={() => goInto(p, topic)} title={`Not explained yet: ${p.about}`}>{p.title}</button></li>) : []),
  ])}</ol>
}
/** Someone goes to an explanation in the list. Back at the one they had left for the board, Sophia goes on there. */
function open(e: Explained) {
  put('topic')
  if (e === page && paused === 'away') {
    goOn()
    lead()
    return reveal(element(page, page.lines[next()]?.part ?? '') ?? document.getElementById(`e${e.id}`))
  }
  takeOver()
  show(e.id)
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
function move(e: Explained, set: State) {
  const ok = Object.fromEntries(Object.entries(set).filter(([k]) => k.startsWith('$') && e.code.includes(k)))
  if (!Object.keys(ok).length) return
  e.vars = { ...e.vars, ...ok }
  e.start = e.vars
  changed()
}
/** New code for a page. A new control makes the page set its start values again, so those have to be where things stand now. */
function setCode(e: Explained, code: string) {
  e.code = code
  if (e.start) e.start = Object.fromEntries(Object.keys(e.start).map((k) => [k, e.vars[k]]))
}
// ---- what stands on the stage
type Place = 'empty' | 'designs' | 'topic'
let place: Place = 'empty'
const { board } = designs
/** Puts the board or the explanations on the stage. An explanation that is left half told waits where it was. */
function put(to: Place) {
  if (place === to) return
  if (place === 'topic' && walkingNow && paused !== 'quiet' && paused !== 'asked') paused = 'away'
  place = to
  $('room').dataset.on = to
  dirty = true
  note(to === 'designs' ? 'The board is on the stage' : 'The explanation is on the stage')
  if (to === 'designs') flush()
  changed()
}
/** Everything in the room that is still being made, in words. */
function doing() {
  const busy = designs.state().pictures.filter((p) => p.busy).map((p) => `picture ${p.letter} is ${p.busy}`)
  for (const e of kept) if (e.writing) busy.push(`“${e.title || e.question}” is being ${e === making() ? 'written, and parts of it are not on the page yet' : 'changed, and the change is not on the page yet'}`)
  if (!page.writing && toTell()) busy.push(place === 'topic' ? 'the explanation is on the page and Sophia is talking through it' : 'the last explanation was left in the middle')
  if (readingUp) busy.push('Sophia is reading up before she draws; nothing is drawn yet')
  return busy.join('; ')
}
const news: string[] = [] // results from the board that wait until Sophia has finished explaining
/** A result from the board. It never cuts into an explanation. */
async function report(text: string, id: string | null = null) {
  note(`From the board: ${text}`)
  if (talking() && paused === 'quiet') { news.push(text); return tell(`${text} Do not mention it now, they asked you to wait. It comes later.`, id) }
  if (place === 'topic' && !paused && walkingNow) { news.push(text); return tell(`${text} Do not mention it now, you are explaining something. It comes later.`, id) }
  if (!talking()) { lines.push({ who: 'Sophia', text, end: 0, at: now() }); $('said').textContent = text; return }
  for (let i = 0; i < 100 && performance.now() - lastSound < 1300; i++) await wait(100)
  tell(text, id, true)
}
function flush() { if (news.length) report(news.splice(0).join(' ')) }
/** Something for who types: without a call nobody says it. */
function print(text: string) { if (!talking()) $('said').textContent = text }
function choose(letter: string, id: string | null = null) {
  const p = board.pictures.get(letter)
  if (!p) return
  if (!p.base) return report(talking() ? `Picture ${letter} is not finished, so nothing was chosen. Say so in a few words.` : `${letter} is not finished yet.`, id)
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
async function write(question: string, change: boolean, how: { depth: string; sources: boolean }, part?: Part, of = page) {
  const picture = place === 'designs' ? designs.large() : null // the design they were looking at when they asked
  const view = change ? focus() : undefined
  put('topic')
  // A change waits for what is being written on its own page. A new subject stops the page that is being written, and what is there stays.
  const stop = new AbortController()
  if (change) {
    await of.job
    if (!kept.includes(of)) throw new Error('that page is gone')
  } else {
    const half = making()
    stopWriting?.abort()
    stopWriting = stop
    if (half) {
      half.writing = false
      tell(`“${half.title || half.question}” was still being written. That stops here, and ${half.code ? 'it stays unfinished in the list' : 'nothing of it is kept'}. Mention it in a few words when it fits.`)
    }
    for (const e of kept.filter((e) => !e.code)) kept.splice(kept.indexOf(e), 1)
  }
  const s = performance.now()
  if (!change) {
    if (!part) topic = { ...fresh(), depth: how.depth, sources: how.sources }
    const before = kept.findLastIndex((e) => e.topic === topic)
    page = blank({ id: ++count, question: part?.about ?? question, topic, part, notes: part && kept.find((e) => e.topic === topic)?.notes })
    offered = false
    kept.splice(before < 0 ? kept.length : before + 1, 0, page)
    status = 'Writing the page'
    changed()
    inView = page.id
    setTimeout(() => show(page.id), 60)
  }
  const own = change ? of : page
  const was = { lines: own.lines, done: own.done, last: own.last, boxes: own.boxes ?? [] } // comes back if the change does not work
  const from = Math.max(-1, ...was.lines.map((x) => x.nr)) + 1
  Object.assign(own, { writing: true, failed: false, base: own.code, fixes: [], round: own.round + 1, lines: [], done: new Set(), last: -1 })
  if (page === own) {
    press = null
    lead() // they asked for something here, so it is shown and talked about
  }
  let text = ''
  let first = false
  let told = false
  const known = new Set<string>()
  // A part is explained on its own page, on top of what was said before.
  const context = !change && part && { title: own.topic.title, plan: own.topic.plan.map((p) => ({ ...p, done: Boolean(p.page) })), told: kept.filter((e) => e !== own && e.topic === own.topic).map((e) => `“${e.title}”\n${e.words ?? ''}`).join('\n\n'), part, after: left(own.topic).find((p) => p !== part) ?? null }
  const take = (done: boolean) => {
    const got = split(text, done)
    if (!got.code.trim() && !got.steps.length) return
    if (got.code.trim()) setCode(own, own.fixes.reduce(patch, patch(own.base, got.code)))
    own.boxes = [...was.boxes.filter((x) => !got.boxes.some((y) => y.part === x.part && y.box === x.box)), ...got.boxes]
    if (!first && own.code) { first = true; note('First words on the page', { ms: Math.round(performance.now() - s) }) }
    const names = partsOf(own.code)
    own.title ||= own.code.match(/\bTitle\("((?:[^"\\]|\\.)*)"/)?.[1] ?? ''
    own.lines = got.steps.map((x, i) => ({ ...x, nr: from + i })).filter((x) => names.includes(x.part))
    // What was there before a change comes after it: what was still to be said, and what was said, for whoever wants it once more.
    if (done) for (const [i, x] of was.lines.entries()) {
      if (!names.includes(x.part) || Object.keys(x.set).some((k) => k.startsWith('$') && !own.code.includes(k))) continue
      if (was.done.has(i)) own.done.add(own.lines.length)
      own.lines.push(x)
    }
    changed()
    // A part is complete once its lines are written and something else follows them, or everything has been written.
    const raw = text.slice(0, text.lastIndexOf('\n')).split('\n').filter((l) => l.trim())
    const tail = raw.slice(raw.findLastIndex((l) => !l.trim().startsWith('// SAY'))).join('\n')
    const over = /^\/\/\s*(BOX|NEXT)/m.test(text) // these come after all parts
    // A change starts from statements that are all there, so only its end shows that a part is complete.
    const whole = names.filter((n) => done || (!change && (over || (got.steps.some((x) => x.part === n) && !tail.includes(`"part":"${n}"`) && !tail.includes(`"part": "${n}"`) && !missing(own.code, n)))))
    for (const n of whole) if (!known.has(n) && (!change || bare(closure(own.base, n)) !== bare(closure(own.code, n)))) { known.add(n); examine(n, own, got.steps.filter((x) => x.part === n)) }
  }
  if (page === own) walk()
  try {
    const r = await fetch('/api/write', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: stop.signal, body: JSON.stringify({ question, view, conversation: spoken(), page: own.base || null, depth: how.depth, sources: how.sources, notes: own.notes, topic: context || undefined, room: designs.summary() || undefined, picture: picture ?? undefined }) })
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
          if (!own.code) changed()
          if (!talking()) $('said').textContent = `I am reading up on it: ${e.reading}`
          else if (!told) { told = true; tell('Say now, in two or three sentences: you are looking it up first, what exactly you look for, and why that matters for their question. State no facts yet.', null, true) }
        }
        if (e.notes) { own.notes = e.notes; status = 'Writing the page'; changed(); note('The sources are read', { ms: e.ms, text: e.notes }) }
        if (e.sources) { own.sources = [...own.sources, ...e.sources.filter((x: { url: string }) => !own.sources.some((y) => y.url === x.url))].slice(0, 8); changed() }
        if (e.word) { text += e.word; if (e.word.includes('\n')) take(false) }
      }
    }
    if (!text.trim()) throw new Error('Nothing was written.')
    take(true)
  } catch (e) {
    // Half a change is no change: the page and what was still to be said go back to how they were.
    if (change) { setCode(own, own.base); Object.assign(own, was) }
    // What is still being looked at was part of what went wrong.
    Object.assign(own, { writing: false, failed: true, round: own.round + (change ? 1 : 0) })
    changed()
    throw e
  }
  own.writing = false
  changed()
  const end = split(text, true)
  if (!change) {
    own.next = end.next ?? undefined
    own.words = [...end.code.matchAll(/\bText\("((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).concat(end.steps.map((x) => x.say)).join(' ').slice(0, 3500)
    if (!part) Object.assign(own.topic, { title: own.title, plan: end.next?.plan ?? [] })
    else { const mine = own.topic.plan.find((p) => p === part); if (mine) mine.page = own.id }
    changed()
  }
  note(change ? 'The change is written' : 'The whole page is written', { ms: Math.round(performance.now() - s), text })
  if (page !== own) report(`“${own.title || own.question}” is ${change ? 'changed' : 'written'} and can be opened in the list.`)
}

const bare = (s: string) => s.replace(/\s+/g, '')

/** Looks at one part, in every step it goes through, and repairs it if something is wrong. */
async function examine(part: string, own: Explained, its: Step[]): Promise<void> {
  const s = performance.now()
  const round = own.round
  const mine: Look = { state: 'looking' }
  own.looks.set(part, mine)
  const found = (l: Look) => { if (own.looks.get(part) === mine) own.looks.set(part, l) }
  // A change may have rewritten the part while it was looked at. Then what was seen, and any repair of it, is about the old one.
  const old = (text: string) => own.round !== round && bare(closure(own.code, part)) !== bare(text)
  const again = async () => {
    note(`${part} was changed while it was looked at`)
    while (own.writing) await wait(200)
    if (own.looks.get(part) === mine && partsOf(own.code).includes(part)) return examine(part, own, its)
  }
  try {
    for (const time of [1, 2, 3]) {
      const errors = check(own.code, part)
      const text = closure(own.code, part)
      if (!errors.length && !/\b(Svg|Chart|SearchImage|Table|Map|HtmlView|Grid|Row)\(/.test(text)) break
      const sets = its.reduce<State[]>((all, x) => (Object.keys(x.set).length ? [...all, { ...all.at(-1), ...x.set }] : all), []).slice(0, 4)
      const { url, left } = await portrait(own, part, sets.length ? sets : [{}], Math.min(760, $('view').clientWidth - 56))
      if (old(text)) return again()
      shots.push(url)
      for (const q of left) errors.push(`no fitting picture was found for "${q}", so its place is left out; take the slot and its caption out, or say it another way`)
      const r = await post('/api/look', { part, statements: text, picture: url, errors, question: own.question })
      if (old(text)) return again()
      note(`Looked at ${part}: ${r.ok ? 'right' : r.problem}`, { ms: r.ms, seen: r.seen, fix: r.fix })
      if (r.ok) break
      const fix = altered(text, split(r.fix ?? '', true).code) // other parts may use, and have repaired, the rest
      const next = fix && time < 3 ? patch(own.code, fix) : null
      if (!next || !partsOf(next).includes(part) || check(next, part).length > errors.length) return found({ state: 'faulty', problem: r.problem ?? r.seen })
      // A repair of what was there before a change goes under the change, not over it.
      if (own.round === round) own.fixes.push(fix)
      else own.base = patch(own.base, fix)
      setCode(own, next)
      changed()
      note(`Repaired ${part}`)
    }
    found({ state: 'ready' })
    note(`${part} is ready to be talked about`, { ms: Math.round(performance.now() - s) })
  } catch (e) {
    note(`Could not look at ${part}: ${(e as Error).message}`)
    found({ state: 'faulty', problem: 'nobody could check it' })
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
const toTell = (part?: string, e = page) => e.lines.some((x, i) => !e.done.has(i) && (!part || x.part === part))
/** Something is left to say on a page, or to offer. */
const pending = (e = page) => toTell(undefined, e) || e.writing || Boolean(e.next && !e.offered)
/** The explanation that is meant by what they say: the one they went to by themselves, else the one Sophia is at. */
const viewed = () => (!leading && kept.find((e) => e.id === stay.id && e.code)) || page
const here = () => (performance.now() - stay.since > STAYS && !leading ? stay : null)
/** The person reads something that was already explained, or an older page. Nobody talks over that. */
const resting = () => { const h = here(); return Boolean(h && (h.id !== page.id || h.told)) }
function lead() {
  stay.told = false
  if (leading) return
  leading = true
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
back.onclick = () => { goOn(); lead(); reveal(element(page, speaking?.part ?? page.lines[next()]?.part ?? partsOf(page.code)[0] ?? '')) }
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
    stay = { ...r, since: performance.now(), told: r.id === page.id && page.lines.some((x) => x.part === r.part) && !toTell(r.part) && speaking?.part !== r.part }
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
  ring.replaceChildren(...(now && b ? [mark(b, 'talk'), ...named(now, speaking!.boxes, page.lines[page.last]?.say ?? '').map((x) => mark(x.rect, 'named'))] : []), ...(hover ? [mark(hover.rect, 'hover')] : []))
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
let turned = '' // the control of that run that was pressed last
/** Every change of a control comes by here, also those Sophia makes herself. */
function controls(e: Explained, vars: State) {
  const old = e.vars
  e.vars = vars
  const latest = moved(e, old)[0]
  if (performance.now() - touched > 1500 || !latest) return
  turned = latest.name
  if (before?.page !== e) before = { page: e, vars: old }
  settle(800, () => {
    const m = moved(e, before!.vars).find((x) => x.name === turned)
    before = null
    if (!m) return
    const step = e.lines.findIndex((x) => Object.entries(x.set).some(([k, v]) => k === `$${m.name}` && String(v) === String(m.value)))
    pressed({ page: e, part: m.part, what: `moved the control “${m.name}”${m.from && m.from !== m.to ? ` from ${m.from}` : ''} to ${m.to}`, line: e.lines[step]?.say ?? null, step: e === page ? step : -1, at: performance.now() })
  })
}
function pressed(p: Press) {
  if (p.page === page && p.step >= 0 && p.step === saying) return note(`Pressed: the person ${p.what}; she is just talking about it`)
  press = p
  note(`Pressed: the person ${p.what}`, { part: p.part, prepared: Boolean(p.line) })
  inform()
  if (!walkingNow) react()
}
/** One or two sentences about what was pressed. */
async function answer(on: () => boolean) {
  const p = press!
  press = null
  if (paused === 'interrupted') paused = false
  if (p.step >= 0) { p.page.done.add(p.step); p.page.last = p.step }
  const before = speaking
  saying = p.page === page ? p.step : -1
  speaking = p.page === page ? { part: p.part, boxes: boxNames(page, p.part) } : null
  note(`Answering the press after ${((performance.now() - p.at) / 1000).toFixed(1)} s`, { asked: p.what, line: p.line })
  if (p.line) {
    tell(`The person just ${p.what}. Your next line is the answer to that; say it at once.`)
    await speak(p.line, on)
  } else if (talking()) await speak('', on, `The person just ${p.what}, in the section “${titleOf(p.page, p.part)}”. Look at the page and say in one or two sentences what is seen there now, or what this thing does, and why. Then stop.`)
  saying = -1
  speaking = walkingNow ? before : null
}
/** Answers presses while no explanation is running. */
let reacting = false
async function react() {
  if (reacting) return
  reacting = true
  try {
    while (press && !walkingNow) {
      while (deciding || (talking() && performance.now() - lastSound < 700)) await wait(100)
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
  before = null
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
let saying = -1 // the line that is being said
let paused: false | 'asked' | 'quiet' | 'interrupted' | 'away' = false
let offered = false // Sophia asked whether to go deeper and waits for the answer
let lastSound = -1e9 // when anyone was last heard
let lastWord = -1e9 // when the person was last heard
let deciding = 0
let walking = 0
let walkingNow = false
/** The line that comes now: about the section they stay on, else on from the last one, and what was passed over at the end. */
function next(): number {
  const h = here()
  const { lines, done, last } = page
  const open = lines.map((x, i) => ({ i, part: x.part })).filter((x) => !done.has(x.i))
  const part = lines[last]?.part
  return (open.find((x) => h && h.id === page.id && x.part === h.part) ?? open.find((x) => x.part === part && x.i > last) ?? open.find((x) => x.part === part) ?? open.find((x) => x.i > last) ?? open[0])?.i ?? -1
}
/** Stops the explanation that is running. The line it was at comes again when it goes on. */
function stopWalk() {
  walking++
  walkingNow = false
  speaking = null
  saying = -1
}
/** From here on Sophia is at this explanation. The one she leaves waits where it was. */
function turnTo(e: Explained) {
  if (e === page) return
  stopWalk()
  press = null
  offered = false
  page = e
  topic = e.topic
  flush()
  changed()
}
/** Goes on where the explanation stopped, also after a call has ended or a visit to the board. */
function goOn() {
  paused = false
  if (resting()) lead()
  if (!walkingNow && pending()) walk()
}
async function walk() {
  const me = ++walking
  saying = -1
  const own = page
  const on = () => me === walking && own === page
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
        // A press is answered also while the explanation waits.
        if (settling || (press && (deciding || (talking() && !quiet(900))))) return false
        if (press) return true
        if (!free()) return false
        i = next()
        if (own.writing && (i < 0 || own.round > 1)) return false // a change is talked about once it is there
        if (i < 0) return true
        // They have just gone somewhere else: see first whether they stay there.
        if (!leading && stay.part !== own.lines[i]!.part && performance.now() - stay.since < STAYS) return false
        return !resting() && ['ready', 'faulty'].includes(own.looks.get(own.lines[i]!.part)?.state ?? (own.writing ? '' : 'ready'))
      }))) return
      if (press) { await answer(on); continue }
      if (i < 0) break
      const step = own.lines[i]!
      const look = own.looks.get(step.part)
      const skipped = i < own.last && !own.lines.some((x, j) => own.done.has(j) && x.part === step.part)
      const from = own.lines[own.last]?.part
      const prior = own.last
      own.done.add(i)
      own.last = i
      // Left in the middle, it was not said. Not so when these lines were replaced or begun anew.
      const undo = () => {
        if (own.lines[i]?.nr !== step.nr || (!on() && own === page && walkingNow)) return
        own.done.delete(i)
        own.last = prior
        note('That line was not said to the end, it comes again')
      }
      speaking = { part: step.part, boxes: boxNames(own, step.part) }
      const to = element(own, step.part)
      if (leading) follow(to)
      move(own, step.set)
      await wait(500)
      if (!on() || paused) { undo(); continue } // they began to speak, or went elsewhere, just now
      note(`Line ${i + 1}: ${step.say}`, { set: step.set, part: step.part, leading })
      if (from !== step.part) {
        const title = titleOf(own, step.part)
        if (skipped) tell(`The next line is about “${title}”, which was passed over before. Begin with a few words that you come back to it.`)
        else if (!leading && stay.part !== step.part) tell(`The next line is about “${title}”. It is not on their screen. Begin with a few words on where it is: further ${partsOf(own.code).indexOf(step.part) > partsOf(own.code).indexOf(stay.part) ? 'down' : 'up'}.`)
        else if (here()?.part === step.part) tell(`They went to “${title}” by themselves, and your next line is about it. Go there with them, without remarking on it.`)
      }
      if (to?.querySelector('[data-looking]')) tell('A picture in this part is still being looked for. Do not speak as if it were there.')
      if (look?.state === 'faulty') tell(`Something in this part of the page is not right: ${look.problem} If you speak about it, say so.`)
      saying = i
      const how = await speak(step.say, on)
      if (how !== 'said') undo()
      if (!on()) return
      saying = -1
      mute = how === 'silent' ? mute + 1 : 0
      if (mute > 1) {
        mute = 0
        paused = 'asked'
        note('She does not speak, so the explanation waits')
        $('said').textContent = 'Sophia is not answering. Say “go on”, or leave the room and join again.'
      }
    }
    if (!on()) return
    speaking = null
    if (own.failed && (!own.next || own.offered)) return // the person hears that it did not work, not that it is there
    note('The explanation is finished')
    // What became ready meanwhile comes first, so that the offer stays the last thing they hear.
    const board = news.splice(0).join(' ')
    if (board) await speak(board, on, `Say now, in a few words: ${board}`)
    for (;;) {
      if (!(await until(() => (press ? !deciding : free()) && !settling))) return
      if (press) { await answer(on); continue }
      // The offer comes once for each page, after the last line.
      const offer = own.offered ? null : own.next
      const say = offer?.say ?? 'That is on the page now. Is it clear?'
      own.offered = true
      if (offer && left(own.topic).length) offered = true
      note(`Sophia offers: ${say}`)
      if ((await speak(say, on)) !== 'cut' || (on() && paused !== 'away')) return
      // They left while she asked. It comes again when they are back.
      if (offer) own.offered = offered = false
      if (!on()) return
    }
  } finally {
    if (me === walking) { walkingNow = false; speaking = null; flush(); if (press) react() }
  }
}
/** Someone who stays elsewhere or presses something is not made to wait for a long line: she ends the sentence she is in. */
let breaking = false
function breakOff(at: number, text: string) {
  if (breaking || wordsIn(text) - wordsIn(voiced.slice(at)) < 14) return
  breaking = true
  note('Asked her to end the sentence')
  steer('Finish the sentence you are in and stop there. The person has turned to something else; your next line is about that.')
}
let voiced = '' // everything Sophia has said, as it was heard
let mute = 0 // lines in a row that were not spoken at all
const wordsIn = (text: string) => text.split(/\s+/).filter(Boolean).length
/** Says one line, and tells whether it was said, cut short, or not spoken at all. */
async function speak(text: string, on: () => boolean, cue = `Say now: ${text}`): Promise<'said' | 'cut' | 'silent'> {
  breaking = false
  if (!talking()) {
    $('said').textContent = text
    lines.push({ who: 'Sophia', text, end: 0, at: now() })
    await wait(900 + text.length * 40)
    return on() ? 'said' : 'cut'
  }
  const at = performance.now()
  const from = voiced.length
  const about = speaking?.part
  const was = paused // an answer to a press is also given while the explanation waits
  const stopped = () => !on() || (Boolean(paused) && paused !== was)
  let silent = false
  tell(cue, null, true)
  // She has said it once she was heard after getting it and has been quiet for a moment.
  while (!stopped() && performance.now() - at < 60000) {
    if (lastSound > at + 200 && performance.now() - lastSound > 900) break
    if (lastSound < at && performance.now() - at > 9000) { note('The line was not spoken'); silent = true; break }
    const h = here()
    if (lastSound > at && about && (press || (h && h.id === page.id && h.part !== about && toTell(h.part)))) breakOff(from, text)
    await wait(100)
  }
  // Someone who speaks just after the end of a line has heard it.
  if (text && wordsIn(voiced.slice(from)) >= 0.8 * wordsIn(text)) return 'said'
  return stopped() ? 'cut' : silent ? 'silent' : 'said'
}

// ---- acting on what was asked
const spoken = () => lines.slice(-14).map((l) => `${l.who}: ${l.text.trim()}`).join('\n')
const personal = () => lines.filter((l) => l.who === 'Person').map((l) => l.text).join('\n')
let decidedOn: string | null = null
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
  if (!latest || (id && decidedOn === words)) { note('The same request came twice; the second was ignored'); return tell('Nothing new was asked. If you were given a line, say it; otherwise wait.', id) }
  decidedOn = words
  const upTo = lines.length
  const before = heardUpTo
  // What they say while this is worked out is a line of its own, for the next request.
  heardUpTo = upTo
  const unheard = () => { if (heardUpTo === upTo) heardUpTo = before }
  const onTopic = place === 'topic'
  const of = onTopic ? viewed() : page
  const d = await post('/api/decide', { conversation: spoken(), latest, stage: place, board: board.pictures.size ? designs.state() : null, page: of.code, title: of.title, explained: kept.filter((e) => !onTopic || e !== of).map((e) => ({ number: e.id, title: e.title || e.question })), view: onTopic ? focus() : '', controls: onTopic ? controlsOf(of.code, of.vars) : {}, handled: handled.slice(-4), status: doing(), left: making() ? [] : left(of.topic).map(({ title, about }) => ({ title, about })), offered: offered && onTopic && of === page && !making() && !toTell() }).catch((e) => { unheard(); decidedOn = null; throw e })
  note(`Decided: ${d.name.replaceAll('_', ' ')}`, { ms: d.ms, args: { depth: d.depth, sources: d.sources, sure: d.sure, part: d.part } })
  // Words that ask for nothing yet stay, so the next request is read together with them.
  if (d.name === 'nothing') unheard()
  if (d.name === 'nothing') print('I am not sure what you would like. Tell me a little more.')
  if (d.name === 'nothing') return tell('Nothing was asked yet. If the person broke off, wait. Otherwise answer in a few words.', id)
  handled.push(`${d.name.replaceAll('_', ' ')}: ${latest}`.slice(0, 200))
  // Whoever asks for something is no longer to be left in peace, but what waits still waits for a “go on”.
  if (paused === 'quiet' && d.name !== 'pause') { paused = pending() ? 'asked' : false; flush() }
  if (d.name === 'draw_designs' || d.name === 'change_design') {
    // What was on the stage goes along, so a drawing can take up something from an explanation.
    await look(true)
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
    const change = d.name === 'change_page'
    if (change) { turnTo(of); offered = false }
    paused = false
    tell(change ? 'The change has started, it is not on the page yet; it may first wait until the page is finished. Your lines follow; do not say the change is there before a line speaks of it.' : 'The page is being written. Wait for your lines, do not explain yet.', id)
    launch(latest, change, d, undefined, of)
  } else if (d.name === 'go_deeper' && making()) {
    tell(`That is still being made: ${doing()}. Say so in one sentence, and that the next part can follow after it.`, id, true)
    print('This page is still being written. The next part can follow after it.')
  } else if (d.name === 'go_deeper') {
    topic = of.topic
    tell('The next part is being written. Say in a few words that you go into it, then wait for your lines.', id)
    // Something they name that is not in the plan becomes a part of its own.
    deeper((d.part === null ? null : left(topic)[d.part]) ?? { title: latest.slice(0, 60), about: latest }, latest)
  } else if (d.name === 'no_more') {
    offered = false
    paused = 'asked'
    tell('They do not want to go deeper now. Say in a few warm words that this is fine and that the other parts stay in the list. Do not offer again.', id, true)
    if (!talking()) $('said').textContent = 'That is fine. The other parts stay in the list.'
  } else if (d.name === 'move_control') {
    move(of, d.set)
    note('Moved a control', { args: d.set })
    inform()
    if (talking()) tell('The control has moved. Look at the page and say in one or two sentences what is seen now and why.', id, true)
    else $('said').textContent = 'There, have a look.'
  } else if (d.name === 'go_back') {
    const e = kept.find((x) => x.id === d.back)
    const asking = e === page && offered
    put('topic')
    if (e) { turnTo(e); paused = 'asked'; offered = asking; lead(); changed(); show(e.id) }
    const half = e && (toTell() || e.writing)
    tell(!e ? 'That explanation does not exist.' : half ? `“${e.title || e.question}” is on the stage again. You had stopped in the middle, before this: “${page.lines[next()]?.say.slice(0, 200) ?? 'the rest'}”. Say in one short sentence where you were, and ask whether to go on.` : `“${e.title || e.question}” is on the stage again. ${asking ? `You had offered to go deeper: ${left(topic)[0]?.title}. Ask again in a few words.` : 'Answer what was asked about it.'}${e.failed && !e.next ? ' It was never finished; say so, and that you can write it again.' : ''}`, id, true)
    if (!talking()) $('said').textContent = half ? 'Here we stopped in the middle. Shall I go on?' : 'Here it is.'
  } else if (d.name === 'walk_through') {
    put('topic')
    turnTo(of)
    paused = false
    tell('Your lines follow from the start.', id)
    lead()
    if (!page.writing) {
      offered = page.offered = false // it is offered again at the end
      const order = partsOf(page.code)
      page.lines.sort((a, b) => order.indexOf(a.part) - order.indexOf(b.part) || a.nr - b.nr)
      page.done.clear()
      page.last = -1
      walk()
    } else if (!walkingNow) walk()
  } else if (d.name === 'go_on') {
    put('topic')
    if (toTell(undefined, of)) turnTo(of)
    const more = pending()
    goOn()
    lead()
    if (more) tell('Going on. Your next line follows.', id)
    else tell(`Everything on this page has been said. Say so in a few words${offered ? `, and come back to your offer: ${left(topic)[0]?.title}` : ' and ask what they would like next'}.`, id, true)
    if (!more) print('That was everything on this page.')
  }
  else if (d.name === 'pause') { paused = 'quiet'; tell('Paused. Say nothing more until the person speaks.', id); print('I wait. Type “go on” when you are ready.') }
  else if (d.name === 'still_coming') { tell(`That is still being made: ${doing()}. Say so in one sentence.`, id, true); print(`Still going on: ${doing() || 'nothing'}.`) }
  else {
    print('I answer questions by voice: join the room for that. Or ask me to explain it, and I write a page.')
    if (onTopic && talking() && stay.id === page.id) toldBySelf(page.id, stay.part)
    tell(`Answer yourself, ${onTopic ? 'as fully as the question needs' : 'in one to three sentences, from what you see and know'}; nothing on the stage changes.${onTopic && focus() ? ` ${focus()} If they say “this” or “here”, they mean that.` : ''}${offered && onTopic ? ` Then come back to your offer in a few words: ${left(topic)[0]?.title}.` : ''}${onTopic && of.notes ? ` What was read for this page: ${of.notes.slice(0, 800)}` : ''}`, id, true)
  }
}
/** When she has explained a whole section in an answer of her own, its lines would only repeat it. */
async function toldBySelf(id: number, part: string) {
  const start = performance.now()
  const from = voiced.length
  const first = lines.length
  // “One moment” is not the answer yet, so a short word is given longer to be followed by it.
  const over = () => lastSound > start + 300 && performance.now() - lastSound > (wordsIn(voiced.slice(from)) > 12 ? 1300 : 3200)
  while (performance.now() - start < 120000 && !over()) await wait(100)
  const answer = voiced.slice(from)
  if (page.id !== id || lines.slice(first).some((l) => l.who === 'Person') || wordsIn(answer) < 60) return
  // The answer may have been about something else: only when it uses enough of the words that only this section has was it about that.
  const long = (text: string) => new Set(text.toLowerCase().match(/\p{L}{5,}/gu))
  const its = page.lines.flatMap((x, i) => (x.part === part && !page.done.has(i) ? [i] : []))
  const others = long(page.lines.filter((x) => x.part !== part).map((x) => x.say).join(' '))
  const own = [...long(page.lines.filter((x) => x.part === part).map((x) => x.say).join(' '))].filter((w) => !others.has(w))
  const used = long(answer)
  if (!its.length || own.filter((w) => used.has(w)).length < own.length * 0.2) return
  for (const i of its) page.done.add(i)
  note(`She explained ${part} in her own words, so its ${its.length} lines are not said again`)
}
function launch(words: string, change: boolean, how: { depth: string; sources: boolean }, part?: Part, of = page) {
  if (!talking()) $('said').textContent = 'One moment, I am putting it on the page.'
  const job = write(words, change, how, part, of)
  ;(change ? of : page).job = job.catch(() => {})
  job.catch((e) => { if (e.name === 'AbortError') return; note(`Writing failed: ${e.message}`); $('said').textContent = `That did not work. ${e.message}`; tell(`${change ? 'The change could not be made, and the page is as it was' : 'The page could not be written'}: ${e.message}`, null, true) })
}
/** One part of the topic, with the depth of its overview; what was looked up for the overview is looked up for the part too. */
function deeper(part: Part, words: string) {
  if (making()) return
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
async function look(now = false) {
  if (place === 'designs') {
    drawEye()
    const c = eye.getContext('2d')!
    c.fillStyle = '#f3f0f9'
    c.fillRect(0, 0, 1200, 800)
    return c.drawImage(boardEye, 0, 62, 1200, 675)
  }
  const open = $<HTMLDetailsElement>('sees').open
  if (dirty && (now || calling() || open)) { dirty = false; at = watched(); if (at) whole = await shot(at).catch(() => whole) }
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
  joined: () => {
    const last = lines.at(-1)
    if (last) last.end = -1e9 // the clock of a new call starts again, so its first words are a line of their own
    if (news.length) tell(`While they were away: ${news.splice(0).join(' ')}`)
    if (place === 'topic' && pending()) {
      paused = 'asked'
      const part = page.lines[next()]?.part
      return tell(`Say now: welcome them back in one short sentence, say that the two of you had stopped ${part ? `at “${titleOf(page, part)}”` : 'in the middle'} of “${page.title || page.question}”, and ask whether to go on. Then wait.`, null, true)
    }
    tell(place === 'empty' ? 'Say now: greet them in a few warm words and ask openly what they would like to work on. Name no examples and nothing you can do. Then wait.' : 'Say now: welcome them back in one short sentence, name what is on the stage, and wait.', null, true)
  },
  task: (id: string) => { note('Sophia handed over a request'); handle(id) },
  words(who: 'Person' | 'Sophia', e: { delta: string; start_ms: number; end_ms: number }) {
    lastSound = performance.now()
    if (who === 'Person') lastWord = lastSound
    else voiced += e.delta
    const last = lines.at(-1)
    // Words after a request that was already acted on are a line of their own, or they would never be read.
    if (last?.who === who && lines.length > heardUpTo && e.start_ms - last.end < 1500) Object.assign(last, { text: last.text + e.delta, end: e.end_ms })
    else lines.push({ who, text: e.delta, end: e.end_ms, at: now() })
    // “Mhm” and “okay” are listening, not interrupting.
    if (who === 'Person' && !paused && page.done.size > 0 && !/^\W*((m+h*m*|uh-?huh|a+h+|o+h+|yes|yeah|ok|okay|right|sure|wow|nice|cool|sì|ja|genau)\W*)+$/i.test(lines.at(-1)!.text)) { paused = 'interrupted'; note('Interrupted') }
    if (who === 'Sophia') $('said').textContent = lines.at(-1)!.text
    else $('heard').textContent = `You: “${lines.at(-1)!.text.trim()}”`
  },
  ended(why: string) {
    delete $('orb').dataset.live
    $('talk').textContent = 'Join the room'
    $('said').textContent = why
    stopWalk()
    note('The call ended')
    post('/api/ended', { call: callId() }).then(() => post('/api/notes', { notes, lines, pictures: keep(), pages: kept.map(({ question, title, code, sources }) => ({ question, title, code, sources })), shots })).catch((e) => { note(`The notes of the call could not be saved: ${e.message}`); $('said').textContent = 'The call has ended. What was said could not be saved.' })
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
  // An explanation that is running for someone who types waits until they have been greeted.
  const [was, running] = [paused, walkingNow]
  if (running && !paused) paused = 'asked'
  await start(on, eye)
  $<HTMLButtonElement>('talk').disabled = false
  if (!calling() && running) { paused = was; if (!paused) goOn() }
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
Object.assign(window, { explained: { talking, report, get place() { return place }, board, news, get page() { return page }, kept, on, get steps() { return page.lines }, get said() { return page.done.size }, get done() { return [...page.done] }, get stay() { return stay }, get leading() { return leading }, focus, get looks() { return [...page.looks] }, get paused() { return paused }, get offered() { return offered }, notes, shots, lines } })
