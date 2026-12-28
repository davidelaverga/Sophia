// Explanations on the board. One piece holds one topic: its overview, and under it each part that was gone into.
// A page is written part by part, each part is looked at, and only then does Sophia talk about it. She follows what the
// person looks at and presses, stops when they turn to something else, and goes on where she was when they come back.
import { useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import '@/lib/components/theme.css'
import '@/lib/components/components.css'
// @ts-expect-error served beside the page
import { lines as server } from '/ui.js'
import { boxAt, element, moved, named, reading, standing, titleOf, wordsOf, type Box } from './attention'
import { closure, controlsOf, altered, missing, partsOf, patch, reader, split, type BoxLine, type Next, type Part, type Step } from './tale'
import { Page, about, library, portrait, post, shot, type State } from './view'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const check = reader(library.toJSONSchema())

/** Filled in by the page. `on(piece)` says whether a piece is what they look at; `sound()` when anyone was last heard. */
export const io = {
  note: (_: string) => {}, changed: () => {}, talking: () => false, deciding: () => false, on: (_: Piece) => true, print: (_: string) => {},
  tell: (_text: string, _id?: string | null, _aloud?: boolean) => {}, sound: () => ({ last: -1e9, word: -1e9 }), voiced: () => '', steer: (_: string) => {},
  conversation: () => '', want: (_p: Piece, _part: Part) => {}, open: (_id: string) => {}, asked: (_: string) => {}, ended: (_p: Piece, _offer: string) => {}, due: () => '', lesson: () => false, spoke: (_: string) => {},
}
about.note = (what) => io.note(what)

export type Piece = { id: string; title: string; words: string; state: string }
type Look = { state: 'looking' | 'ready' | 'faulty'; problem?: string }
type Line = Step & { nr: number } // `nr` is its place in the order of writing
export type Source = { title: string; url?: string | null }
type Explained = { id: number; question: string; title: string; code: string; writing: boolean; vars: State; start?: State; read: Source[]; notes?: string; topic: Topic; part?: Part; next?: Next; words?: string; boxes?: BoxLine[]
  heard?: Map<number, string> // of lines that were cut off: what was heard of them
  lines: Line[]; done: Set<number>; last: number // what there is to say, which of it was said, and the line said last
  looks: Map<string, Look>; base: string; fixes: string[]; round: number; failed: boolean; offered: boolean; status: string; job: Promise<unknown> } // `base` is the code before what is being written, `fixes` are repairs laid over that, `round` counts the writings
/** A topic is one piece on the board: its pages, the parts it falls into, and which of them were explained. */
type Topic = { piece: Piece; title: string; plan: (Part & { page?: number; lesson?: string; is?: string })[]; news?: string; depth: string; pages: Explained[]; desk: Desk }
type Desk = { host: HTMLElement; stage: HTMLElement; view: HTMLElement; ring: HTMLElement; back: HTMLButtonElement }
export type How = { depth?: string; notes?: string; read?: Source[]; picture?: string; room?: string; signal?: AbortSignal; kind?: string; elsewhere?: string }

const topics = new Map<string, Topic>()
const none: Topic = { piece: { id: '', title: '', words: '', state: '' }, title: '', plan: [], depth: 'everyday', pages: [], desk: null as unknown as Desk }
let count = 0
const left = (t: Topic) => t.plan.filter((p) => !p.page && !p.lesson)
const blank = (x: Partial<Explained> = {}): Explained => ({ id: 0, question: '', title: '', code: '', writing: false, vars: {}, read: [], topic: none, lines: [], done: new Set(), last: -1, looks: new Map(), base: '', fixes: [], round: 0, failed: false, offered: false, status: '', job: Promise.resolve(), ...x })
let page = blank() // the explanation Sophia is at; what is left to say on the others waits there
const all = () => [...topics.values()].flatMap((t) => t.pages)
const making = (t: Topic) => t.pages.find((e) => e.writing && e.round === 1)
const onStage = () => Boolean(page.id) && io.on(page.topic.piece)
/** The topic they look at. */
const watched = () => [...topics.values()].find((t) => io.on(t.piece)) ?? null

const seen = new Set<() => void>()
let version = 0
const changed = () => { version++; seen.forEach((f) => f()); io.changed() }
const again = (f: () => void) => { seen.add(f); return () => seen.delete(f) }

// ---------- what is seen
function Stage({ topic }: { topic: Topic }) {
  useSyncExternalStore(again, () => version)
  return topic.pages.map((e) => (
    <section key={e.id} id={`e${e.id}`} className="entry">
      {e.part && <p className="asked">{e.part.title}</p>}
      {e.code ? <div className="shown"><Page question={e.question} code={e.code} writing={e.writing} start={e.start} onState={(s) => controls(e, s)} ask={(t) => io.asked(t)} /></div> : <p className="empty">{e.failed ? 'This page could not be written.' : e.status}</p>}
      {e.read.length > 0 && <p className="read">Read for this: {e.read.map((s, i) => <span key={s.title}>{i > 0 && ' · '}{s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a> : s.title}</span>)}</p>}
      {!making(topic) && e.code && e === topic.pages.at(-1) && <Program topic={topic} />}
    </section>
  ))
}
/** The program of this topic: what was explained, what comes next, and what the person brought into it. Every part can be pressed. */
function Program({ topic }: { topic: Topic }) {
  const next = left(topic)[0]
  if (!topic.plan.length) return null
  const go = (p: Topic['plan'][number]) => (p.lesson ? io.open(p.lesson) : p.page ? document.getElementById(`e${p.page}`)?.scrollIntoView({ behavior: 'smooth' }) : io.want(topic.piece, p))
  return (
    <div className="offer">
      <h4>{topic.title}: what belongs to it</h4>
      {topic.news && <p className="news">{topic.news}</p>}
      <ol>{topic.plan.map((p) => (
        <li key={p.title} data-is={p.page || p.lesson ? 'done' : p === next ? 'next' : 'open'}>
          <button type="button" onClick={() => go(p)}><b>{p.title}</b><span>{p.about}</span></button>
          <small>{p.lesson ? 'to try' : p.page ? 'explained' : [p.is === 'new' ? 'new' : p.is === 'changed' ? 'changed' : '', p.try ? 'to try in 3D' : p === next ? 'next' : ''].filter(Boolean).join(', ')}</small>
        </li>
      ))}</ol>
    </div>
  )
}
const div = (cls: string) => Object.assign(document.createElement('div'), { className: cls })
function begin(piece: Piece, depth: string): Topic {
  const [host, stage, view, ring] = [div('deep'), div('pages'), div('view-all'), div('rings')]
  const back = Object.assign(document.createElement('button'), { className: 'back', type: 'button', hidden: true })
  stage.tabIndex = 0
  stage.setAttribute('aria-label', 'The explanation')
  stage.append(view, ring)
  host.append(stage, back)
  const t: Topic = { piece, title: '', plan: [], depth, pages: [], desk: { host, stage, view, ring, back } }
  topics.set(piece.id, t)
  back.onclick = () => { goOn(piece); reveal(element(page, speaking?.part ?? page.lines[next()]?.part ?? partsOf(page.code)[0] ?? '')) }
  follow(t)
  createRoot(view).render(<Stage topic={t} />)
  return t
}
/** The element of a piece. The page puts it where the piece stands: on the board, side by side with others, or large. */
export const hostOf = (p: Piece) => topics.get(p.id)?.desk.host ?? null
/** The room makes the board larger or smaller, so what is measured on screen is brought back to the page's own measure. */
const scale = (st: HTMLElement) => st.getBoundingClientRect().width / (st.offsetWidth || 1) || 1
function reveal(e: HTMLElement | null) {
  const st = page.topic.desk?.stage
  if (e && st) st.scrollTo({ top: st.scrollTop + (e.getBoundingClientRect().top - st.getBoundingClientRect().top) / scale(st) - 14, behavior: 'smooth' })
}
/** Goes to where Sophia speaks, unless it can already be seen well. */
function lookAt(e: HTMLElement | null) {
  const st = page.topic.desk?.stage
  if (!e || !st) return
  const [s, r] = [st.getBoundingClientRect(), e.getBoundingClientRect()]
  if (!(r.top > s.top - 8 && (r.bottom < s.bottom || r.top < s.top + s.height * 0.2))) reveal(e)
}

// ---------- writing a page, or changing one
/** New code for a page. A new control makes the page set its start values again, so those have to be where things stand now. */
function setCode(e: Explained, code: string) {
  e.code = code
  if (e.start) e.start = Object.fromEntries(Object.keys(e.start).map((k) => [k, e.vars[k]]))
}
const bare = (s: string) => s.replace(/\s+/g, '')
async function write(own: Explained, words: string, change: boolean, how: How) {
  const { topic, part } = own
  const view = change ? focus() : undefined
  const s = performance.now()
  const was = { lines: own.lines, done: own.done, last: own.last, boxes: own.boxes ?? [] } // comes back if the change does not work
  const from = Math.max(-1, ...was.lines.map((x) => x.nr)) + 1
  Object.assign(own, { writing: true, failed: false, base: own.code, fixes: [], round: own.round + 1, lines: [], done: new Set(), heard: new Map(), last: -1, status: 'Writing the page' })
  if (page === own) { press = null; lead() } // they asked for something here, so it is shown and talked about
  let text = ''
  let first = false
  const known = new Set<string>()
  // A part is explained on its own page, on top of what was said before.
  const context = !change && part && { title: topic.title, plan: topic.plan.map((p) => ({ ...p, done: Boolean(p.page) })), told: topic.pages.filter((e) => e !== own).map((e) => `“${e.title}”\n${e.words ?? ''}`).join('\n\n'), part, after: left(topic).find((p) => p !== part) ?? null }
  const take = (done: boolean) => {
    const got = split(text, done)
    if (!got.code.trim() && !got.steps.length) return
    if (got.code.trim()) setCode(own, own.fixes.reduce(patch, patch(own.base, got.code)))
    own.boxes = [...was.boxes.filter((x) => !got.boxes.some((y) => y.part === x.part && y.box === x.box)), ...got.boxes]
    if (!first && own.code) { first = true; io.note(`First words of the explanation after ${((performance.now() - s) / 1000).toFixed(1)} s`) }
    const names = partsOf(own.code)
    own.title ||= own.code.match(/\bTitle\("((?:[^"\\]|\\.)*)"/)?.[1] ?? ''
    if (!part && own.title && !topic.title) { topic.title = own.title; topic.piece.title ||= own.title }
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
    for await (const e of server('tell', { question: words, view, conversation: io.conversation(), page: own.base || null, depth: how.depth ?? topic.depth, kind: how.kind, elsewhere: how.elsewhere, notes: how.notes ?? own.notes, topic: context || undefined, room: how.room, picture: how.picture }, how.signal)) {
      if (e.error) throw new Error(e.error)
      if (e.word) { text += e.word; if (e.word.includes('\n')) take(false) }
    }
    if (!text.trim()) throw new Error('Nothing was written.')
    take(true)
  } catch (e) {
    // Half a change is no change: the page and what was still to be said go back to how they were.
    if (change) { setCode(own, own.base); Object.assign(own, was) }
    Object.assign(own, { writing: false, failed: true, round: own.round + (change ? 1 : 0) })
    changed()
    throw e
  }
  own.writing = false
  const end = split(text, true)
  if (!change) {
    own.next = end.next ?? undefined
    own.words = [...end.code.matchAll(/\bText\("((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).concat(end.steps.map((x) => x.say)).join(' ').slice(0, 3500)
    if (!part) Object.assign(topic, { title: own.title, plan: end.next?.plan ?? [], news: undefined })
  }
  changed()
  io.note(`${change ? 'The change' : 'The page'} is written after ${((performance.now() - s) / 1000).toFixed(1)} s`)
}

/** Looks at one part, in every step it goes through, and repairs it if something is wrong. */
async function examine(part: string, own: Explained, its: Step[]): Promise<void> {
  const round = own.round
  const mine: Look = { state: 'looking' }
  own.looks.set(part, mine)
  const found = (l: Look) => { if (own.looks.get(part) === mine) own.looks.set(part, l) }
  // A change may have rewritten the part while it was looked at. Then what was seen, and any repair of it, is about the old one.
  const old = (text: string) => own.round !== round && bare(closure(own.code, part)) !== bare(text)
  const anew = async () => {
    while (own.writing) await wait(200)
    if (own.looks.get(part) === mine && partsOf(own.code).includes(part)) return examine(part, own, its)
  }
  try {
    for (const time of [1, 2, 3]) {
      const errors = check(own.code, part)
      const text = closure(own.code, part)
      if (!errors.length && !/\b(Svg|Chart|SearchImage|Table|Map|HtmlView|Grid|Row)\(/.test(text)) break
      const sets = its.reduce<State[]>((l, x) => (Object.keys(x.set).length ? [...l, { ...l.at(-1), ...x.set }] : l), []).slice(0, 4)
      const { url, left } = await portrait(own, part, sets.length ? sets : [{}], 760)
      if (old(text)) return anew()
      for (const q of left) errors.push(`no fitting picture was found for "${q}", so its place is left out; take the slot and its caption out, or say it another way`)
      const r = await post('examine', { part, statements: text, picture: url, errors, question: own.question })
      if (old(text)) return anew()
      io.note(`Looked at ${part}: ${r.ok ? 'right' : r.problem}`)
      if (r.ok) break
      const fix = altered(text, split(r.fix ?? '', true).code) // other parts may use, and have repaired, the rest
      const after = fix && time < 3 ? patch(own.code, fix) : null
      if (!after || !partsOf(after).includes(part) || check(after, part).length > errors.length) return found({ state: 'faulty', problem: r.problem ?? r.seen })
      // A repair of what was there before a change goes under the change, not over it.
      if (own.round === round) own.fixes.push(fix)
      else own.base = patch(own.base, fix)
      setCode(own, after)
      changed()
    }
    found({ state: 'ready' })
  } catch (e) {
    io.note(`Could not look at ${part}: ${(e as Error).message}`)
    found({ state: 'faulty', problem: 'nobody could check it' })
  }
}

// ---------- what the page can ask for
/** Opens the place for a new topic, so that something can be seen while its sources are read. */
export function open(piece: Piece, words: string, depth = 'everyday') {
  const t = topics.get(piece.id) ?? begin(piece, depth)
  t.depth = depth
  t.pages.splice(0, t.pages.length, ...t.pages.filter((x) => x.code)) // a page that could not be written makes room
  const e = blank({ id: ++count, question: words, topic: t, status: 'Getting ready' })
  t.pages.push(e)
  if (!walkingNow || !onStage()) turnTo(e)
  changed()
  return e.id
}
const find = (id: number) => all().find((e) => e.id === id)
export function status(id: number, text: string) { const e = find(id); if (e && e.status !== text) { e.status = text; changed() } }
export function readFor(id: number, notes: string, read: Source[]) { const e = find(id); if (e) { Object.assign(e, { notes, read }); changed() } }
/** Writes the overview, or one part, on a page that `open` or `deeper` has begun. */
export async function fill(id: number, words: string, how: How = {}) {
  const e = find(id)
  if (!e) return
  const job = write(e, words, false, how)
  e.job = job.catch(() => {})
  await job
}
/** Everything that was read for a topic, for the pages that come after. The newest comes first. */
const notesOf = (t: Topic) => [...new Set(t.pages.map((x) => x.notes).filter(Boolean))].reverse().join('\n\n').slice(0, 14000) || undefined
/** The program takes in what the person brought: what is still to come is replaced, what was explained stays. */
export function program(piece: Piece, parts: (Part & { is?: string })[], said: string) {
  const t = topics.get(piece.id)
  if (!t) return
  t.plan = [...t.plan.filter((p) => p.page || p.lesson), ...parts.filter((p) => !t.plan.some((x) => (x.page || x.lesson) && x.title === p.title))]
  if (said) t.news = said
  const first = left(t)[0]
  // What was going to be offered may not come next any more.
  for (const e of t.pages) if (e.next && !e.offered) e.next = first ? { ...e.next, say: first.try ? tries(first) : `That was this part. Shall we go on with ${first.title}? ${first.about}` } : undefined
  changed()
  // What changed is brought into view, unless she is speaking about something else on the page right now.
  if (!speaking) setTimeout(() => t.desk?.host.querySelector('.offer')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 150)
}
/** A part that is tried in a model of its own. Without an id it is open again. */
export function lesson(piece: Piece, title: string, id?: string) { const p = topics.get(piece.id)?.plan.find((x) => x.title === title); if (p) { p.lesson = id; changed() } }
/** Begins the page of one part. `part` is one of the plan, or something of the topic that the plan does not name. */
export function deeper(piece: Piece, part: Part) {
  const t = topics.get(piece.id)
  if (!t || making(t)) return null
  const mine = t.plan.find((p) => p.title === part.title) ?? (t.plan.push({ ...part }), t.plan.at(-1)!)
  const e = blank({ id: ++count, question: part.about, topic: t, part: mine, notes: notesOf(t), read: [], status: 'Getting ready' })
  mine.page = e.id
  for (const x of t.pages) x.offered = true
  t.pages.push(e)
  turnTo(e)
  changed()
  lead()
  setTimeout(() => reveal(document.getElementById(`e${e.id}`)), 80)
  return e.id
}
export function drop(id: number) { const e = find(id); if (!e) return; if (e.part) e.part = undefined; const p = e.topic.plan.find((x) => x.page === id); if (p) p.page = undefined; if (e.topic.pages.length > 1) { e.topic.pages.splice(e.topic.pages.indexOf(e), 1); if (page === e) turnTo(e.topic.pages.at(-1)!) } changed() }
/** The page of a topic that is meant: the one they look at, else the one Sophia is at, else the last. */
const meant = (t: Topic) => (stay.id && t.pages.find((e) => e.id === stay.id && e.code)) || (page.topic === t && page.code ? page : t.pages.findLast((e) => e.code) ?? t.pages.at(-1)!)
export async function change(piece: Piece, words: string, signal?: AbortSignal) {
  const t = topics.get(piece.id)!
  const e = meant(t)
  await e.job
  turnTo(e)
  paused = false
  const job = write(e, words, true, { signal })
  e.job = job.catch(() => {})
  await job
}
export const know = (piece: Piece) => {
  const t = topics.get(piece.id)
  if (!t) return null
  const e = meant(t)
  return { title: t.title, at: e.part?.title ?? null, left: making(t) ? [] : left(t).map((p) => ({ title: p.title, about: p.about, try: p.try })), parts: t.plan.map((p) => ({ title: p.title, about: p.about, try: p.try, done: Boolean(p.page || p.lesson) })), allNotes: notesOf(t) ?? '', controls: io.on(piece) && e.code ? controlsOf(e.code, e.vars) : {}, view: io.on(piece) ? focus() : '', notes: t.pages.map((x) => x.notes).filter(Boolean).join('\n').slice(0, 1200), read: t.pages.flatMap((x) => x.read), words: t.pages.map((x) => x.words ?? '').join(' ').slice(0, 1600), writing: Boolean(t.pages.some((x) => x.writing)), half: t.pages.some((x) => toTell(undefined, x) && x.done.size > 0), untold: t.pages.some((x) => toTell(undefined, x)) && !t.pages.some((x) => x.done.size > 0), pages: t.pages.map((x) => ({ question: x.question, title: x.title, code: x.code, read: x.read })) }
}
/** Everything of a topic, to have it there again after the page was loaded anew. */
export const save = (piece: Piece) => {
  const t = topics.get(piece.id)
  return t && { title: t.title, depth: t.depth, plan: t.plan.map((p) => ({ ...p })), news: t.news, pages: t.pages.filter((x) => x.code && !x.writing).map((x) => ({ id: x.id, question: x.question, title: x.title, code: x.code, read: x.read, notes: x.notes, words: x.words, boxes: x.boxes, next: x.next, vars: x.vars, lines: x.lines, done: [...x.done], part: x.part?.title })) }
}
export function restore(piece: Piece, saved: NonNullable<ReturnType<typeof save>>) {
  const t = begin(piece, saved.depth)
  const ids = new Map<number, number>()
  t.title = saved.title
  t.news = saved.news
  for (const x of saved.pages) { const id = ++count; ids.set(x.id, id); t.pages.push(blank({ ...x, id, topic: t, part: undefined, done: new Set(x.done), start: x.vars, base: x.code, offered: true, round: 2, looks: new Map(partsOf(x.code).map((n) => [n, { state: 'ready' as const }])) })) }
  t.plan = saved.plan.map((p) => ({ ...p, page: p.page && ids.get(p.page) }))
  saved.pages.forEach((x, i) => { t.pages[i].part = t.plan.find((p) => p.title === x.part) })
  changed()
}
/** Moves controls as a person would: what the person set before stays. */
export function move(piece: Piece, set: State) { const t = topics.get(piece.id); if (t) moveOn(meant(t), set) }
function moveOn(e: Explained, set: State) {
  const ok = Object.fromEntries(Object.entries(set).filter(([k]) => k.startsWith('$') && e.code.includes(k)))
  if (!Object.keys(ok).length) return
  e.vars = { ...e.vars, ...ok }
  e.start = e.vars
  changed()
}

// ---------- what the person looks at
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
const pending = (e = page) => toTell(undefined, e) || e.writing || Boolean(e.next && !e.offered)
const here = () => (performance.now() - stay.since > STAYS && !leading ? stay : null)
/** The person reads something that was already explained, or an older page. Nobody talks over that. */
const resting = () => { const h = here(); return Boolean(h && (h.id !== page.id || h.told)) }
function lead() { stay.told = false; leading = true }
function takeOver() { if (!leading) return; leading = false; stay.since = performance.now() }
/** What is on their screen, in words. The voice sees the picture, but small text and earlier states only reach it this way. */
function focus(): string {
  const e = find(stay.id)
  if (!e || !io.on(e.topic.piece)) return ''
  const at = standing(e, stay.part)
  return [`On their screen now: the section “${titleOf(e, stay.part)}”${all().length > 1 ? ` of “${e.title}”` : ''}.`, `It says: ${wordsOf(e, stay.part).slice(0, 420)}`, at && `Its controls: ${at}.`, pointed && `Last pressed in a drawing: ${pointed}.`, marked && `Marked words, meant by “this”: “${marked}”.`].filter(Boolean).join(' ')
}
function inform() {
  const text = focus()
  if (!text || text === sent || !io.talking()) return
  const title = titleOf(find(stay.id)!, stay.part)
  io.tell(`${text}${sentTitle && sentTitle !== title ? ` Before it was “${sentTitle}”; that is no longer on screen.` : ''} This is only for you to know. Say nothing about it now.`)
  sent = text
  sentTitle = title
}
let hover: Box | null = null
function mark(st: HTMLElement, r: DOMRect, kind: string) {
  const s = st.getBoundingClientRect()
  const k = scale(st)
  const n = document.createElement('i')
  n.className = kind
  Object.assign(n.style, { left: `${(r.left - s.left) / k}px`, top: `${(r.top - s.top) / k + st.scrollTop}px`, width: `${r.width / k}px`, height: `${r.height / k}px` })
  return n
}
/** The page in the middle of the screen. */
const middle = (t: Topic) => { const s = t.desk.stage.getBoundingClientRect(); return t.pages.findLast((e) => (document.getElementById(`e${e.id}`)?.getBoundingClientRect().top ?? 1e9) < s.top + s.height / 2) ?? null }
setInterval(() => {
  const t = watched()
  if (!t || !t.desk.stage.isConnected) return
  const { stage: st, ring, back } = t.desk
  const at = middle(t)
  const r = at?.code ? reading(st, at) : null
  if (r && (r.id !== stay.id || r.part !== stay.part)) {
    stay = { ...r, since: performance.now(), told: r.id === page.id && page.lines.some((x) => x.part === r.part) && !toTell(r.part) && speaking?.part !== r.part }
    pointed = ''
  }
  if (r && performance.now() - stay.since > READS) inform()
  // What she talks about is lit up, and one press leads back to it when it is out of sight.
  const mine = page.topic === t
  const waits = mine && resting() && toTell()
  const now = mine && !waits && speaking ? element(page, speaking.part) : null
  const s = st.getBoundingClientRect()
  const b = now?.getBoundingClientRect()
  const away = mine && !leading && (b ? b.bottom < s.top + 40 || b.top > s.bottom - 40 : waits)
  back.hidden = !away
  const label = speaking && !waits ? `Back to Sophia: ${titleOf(page, speaking.part)}` : 'Sophia waits while you read. Go on'
  if (away && back.textContent !== label) back.textContent = label
  ring.replaceChildren(...(now && b ? [mark(st, b, 'talk'), ...named(now, speaking!.boxes, page.lines[page.last]?.say ?? '').map((x) => mark(st, x.rect, 'named'))] : []), ...(hover ? [mark(st, hover.rect, 'hover')] : []))
}, 150)

// ---------- what the person presses
type Press = { page: Explained; part: string; what: string; line: string | null; step: number; at: number; moved?: { name: string; value: unknown } }
let press: Press | null = null
let pressing: ReturnType<typeof setTimeout> | undefined
let settling = false // a press has just happened, and it is not clear yet whether another one follows
/** Several quick presses are one: only the last is acted on. */
function settle(ms: number, act: () => void) { clearTimeout(pressing); settling = true; pressing = setTimeout(() => { settling = false; act() }, ms) }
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
    pressed({ page: e, part: m.part, what: `moved the control “${m.name}”${m.from && m.from !== m.to ? ` from ${m.from}` : ''} to ${m.to}`, line: e.lines[step]?.say ?? null, step: e === page ? step : -1, at: performance.now(), moved: { name: `$${m.name}`, value: m.value } })
  })
}
function pressed(p: Press) {
  if (p.page === page && p.step >= 0 && p.step === saying) return
  press = p
  io.note(`Pressed: the person ${p.what}`)
  inform()
  if (!walkingNow) react()
}
/** One or two sentences about what was pressed. */
async function answer(on: () => boolean) {
  const p = press!
  press = null
  if (paused === 'interrupted') paused = false
  const told = p.step >= 0 && p.page.done.has(p.step)
  if (p.step >= 0) {
    const { lines, done } = p.page
    done.add(p.step)
    p.page.last = p.step
    // They are further on already: a line that would turn this control back to an earlier state is not told any more.
    if (p.moved) lines.forEach((x, i) => { const v = x.set[p.moved!.name]; if (i < p.step && x.part === p.part && v !== undefined && String(v) !== String(p.moved!.value)) done.add(i) })
  }
  const was = speaking
  saying = p.page === page ? p.step : -1
  speaking = p.page === page ? { part: p.part, boxes: boxNames(page, p.part) } : null
  if (told) {
    if (io.talking()) await speak('', on, `The person just ${p.what} again. You explained this already: “${p.line}” In one short sentence, say one thing about what is seen now that you have not said yet. Repeat nothing. Then stop.`)
  } else if (p.line) {
    io.tell(`The person just ${p.what}. Your next line is the answer to that; say it at once.`)
    await speak(p.line, on)
  } else if (io.talking()) await speak('', on, `The person just ${p.what}, in the section “${titleOf(p.page, p.part)}”. Look at the page and say in one or two sentences what is seen there now, or what this thing does, and why. Then stop.`)
  saying = -1
  speaking = walkingNow ? was : null
}
let reacting = false
/** Answers presses while no explanation is running. */
async function react() {
  if (reacting) return
  reacting = true
  try {
    while (press && !walkingNow) {
      while (io.deciding() || (io.talking() && !quietFor(700))) await wait(100)
      if (press && !walkingNow) await answer(() => !walkingNow)
    }
  } finally { reacting = false }
}
const boxNames = (e: Explained, part: string) => [...(e.boxes ?? []).filter((b) => b.part === part).map((b) => b.box)]
const same = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
function follow(t: Topic) {
  const st = t.desk.stage
  const hit = (e: MouseEvent) => boxAt(e.target as Element, e.clientX, e.clientY)
  st.addEventListener('pointermove', (e) => { hover = e.buttons ? null : hit(e); st.toggleAttribute('data-press', Boolean(hover)); pointer = e })
  st.addEventListener('pointerleave', () => { hover = null; pointer = null })
  st.addEventListener('scroll', () => { hover = null; dirty = true })
  st.addEventListener('click', (e) => {
    const b = hit(e)
    const entry = (e.target as Element).closest('.entry')
    const of = t.pages.find((x) => `e${x.id}` === entry?.id)
    if (!b || !of) return
    const part = partsOf(of.code).find((p) => element(of, p)?.contains(e.target as Node))
    if (!part) return
    const line = of.boxes?.find((x) => x.part === part && (same(x.box) === same(b.name) || [b.name, ...b.words].some((w) => same(w) === same(x.box))))
    pointed = b.name
    before = null
    settle(350, () => pressed({ page: of, part, what: `pressed “${b.name}”${b.words.length ? ` (${b.words.join(', ').slice(0, 120)})` : ''} in the drawing`, line: line?.say ?? null, step: -1, at: performance.now() }))
  })
  for (const kind of ['pointerdown', 'pointerup', 'keydown', 'input']) st.addEventListener(kind, () => { touched = performance.now() }, true)
  // A hand on the page takes the lead: the wheel, a finger, the keys that scroll, or the scroll bar.
  st.addEventListener('wheel', (e) => { e.stopPropagation(); takeOver() }, { passive: true })
  st.addEventListener('touchmove', takeOver, { passive: true })
  st.addEventListener('keydown', (e) => { if (['PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key) || (['ArrowUp', 'ArrowDown'].includes(e.key) && e.target === st)) takeOver() })
  st.addEventListener('pointerdown', (e) => { if (e.target === st && e.offsetX > st.clientWidth) takeOver() })
  new MutationObserver(() => { dirty = true }).observe(t.desk.view, { subtree: true, childList: true, attributes: true, characterData: true })
}
let marking: ReturnType<typeof setTimeout> | undefined
document.addEventListener('selectionchange', () => {
  clearTimeout(marking)
  marking = setTimeout(() => {
    const s = getSelection()
    marked = s && !s.isCollapsed && watched()?.desk.view.contains(s.anchorNode) ? s.toString().replace(/\s+/g, ' ').trim().slice(0, 200) : ''
    inform()
  }, 600)
})

// ---------- talking through it, one line at a time
let saying = -1 // the line that is being said
let paused: false | 'asked' | 'quiet' | 'interrupted' = false
let walking = 0
let walkingNow = false
let aside = '' // something that must not wait until the explanation is over
/** Says something between two lines of a running explanation. Returns false when none is running. */
export function between(cue: string) { if (!telling()) return false; aside = cue; return true }
const quietFor = (ms: number) => performance.now() - io.sound().last > ms
/** She is explaining right now, so nothing else is told meanwhile. */
export const telling = () => walkingNow && !paused && onStage() && (saying >= 0 || page.lines.length > 0)
export const stopped = () => Boolean(paused && pending())
/** The line that comes now: about the section they stay on, else on from the last one, and what was passed over at the end. */
function next(): number {
  const h = here()
  const { lines, done, last } = page
  const open = lines.map((x, i) => ({ i, part: x.part })).filter((x) => !done.has(x.i))
  const part = lines[last]?.part
  return (open.find((x) => h && h.id === page.id && x.part === h.part) ?? open.find((x) => x.part === part && x.i > last) ?? open.find((x) => x.part === part) ?? open.find((x) => x.i > last) ?? open[0])?.i ?? -1
}
function stopWalk() { walking++; walkingNow = false; speaking = null; saying = -1 }
/** From here on Sophia is at this page. The one she leaves waits where it was. */
function turnTo(e: Explained) {
  if (e === page) return
  stopWalk()
  press = null
  page = e
}
/** They spoke, so she stops. “Mhm” and “okay” are listening, not interrupting. */
export function interrupt() { if (walkingNow && !paused && page.done.size > 0 && onStage()) { paused = 'interrupted'; io.note('Interrupted') } }
export function hush() { if (walkingNow || pending()) paused = 'quiet' }
export function hold() { paused = 'asked'; if (!walkingNow) speaking = null }
/** Whoever asks for something is no longer to be left in peace, but what waits still waits for a “go on”. */
export function wake() { if (paused === 'quiet') paused = pending() ? 'asked' : false }
export function leave() { stopWalk() }
/** Goes on where the explanation stopped, also after a visit to something else. Says whether there was anything left. */
export function goOn(piece?: Piece) {
  const t = piece && topics.get(piece.id)
  if (t && page.topic !== t) turnTo([t.pages.at(-1)!, ...t.pages].find((e) => toTell(undefined, e) || e.writing) ?? t.pages.at(-1)!)
  paused = false
  lead()
  const more = pending()
  if (!walkingNow && more) walk()
  return more
}
/** Whether the page they are at still has something to say, or is only being written. */
export function unfinished(piece: Piece) {
  const t = topics.get(piece.id)
  const e = page.topic === t ? page : t?.pages.at(-1)
  return Boolean(e && !e.failed && (e.writing || !e.code || toTell(undefined, e)))
}
/** From the start, or once more. */
export function retell(piece: Piece) {
  const t = topics.get(piece.id)!
  const e = meant(t)
  turnTo(e)
  paused = false
  lead()
  if (!page.writing) {
    page.offered = false
    const order = partsOf(page.code)
    page.lines.sort((a, b) => order.indexOf(a.part) - order.indexOf(b.part) || a.nr - b.nr)
    page.done.clear()
    page.heard = new Map()
    page.last = -1
    stopWalk()
  }
  if (!walkingNow) walk()
}
/** Where the two of them had stopped, in words. */
export function where(piece: Piece) {
  const t = topics.get(piece.id)
  const e = t?.pages.find((x) => toTell(undefined, x) && x.done.size > 0)
  if (!e) return null
  const i = e.lines.findIndex((_, k) => !e.done.has(k))
  return { title: e.title || e.question, line: e.lines[i]?.say.slice(0, 200) ?? '' }
}
/** Writing a page and checking a drawing takes up to half a minute. She does not leave that time silent, and never fills it twice in the same way. */
const bridged = new WeakMap<Explained, number>()
let bridging = -1e9 // when she was last asked to fill such a time
function bridge(e: Explained) {
  const n = bridged.get(e) ?? 0
  if (n > 2 || !io.talking() || performance.now() - bridging < 9000 || !quietFor(n ? 8000 : e.done.size ? 5000 : 3500)) return
  bridged.set(e, n + 1)
  bridging = performance.now()
  const before = e.topic.pages[e.topic.pages.indexOf(e) - 1]
  const after = ' You do not know yet what stands on the page, so tell nothing from it. Your lines follow by themselves.'
  io.note(`Fills the time (${n + 1})`)
  io.tell((e.done.size
    ? ['The drawing for your next line is still being finished. Say one sentence that ties what you have just explained to an everyday example. Do not mention waiting.',
      'The drawing needs a little longer. Ask one short question about what matters most to them in this.',
      'Say in at most six words that the drawing is nearly there.']
    : [e.part && before ? `While the page about “${e.part.title}” is being written, lead over to it in one or two natural sentences: how it follows from “${before.part?.title ?? before.title}”, only from what you have explained already. Do not mention waiting.` : 'While the page is being written, ask in one short sentence what they know about this already, or where they have come across it. Do not mention waiting.',
      e.part ? `Give them this to wonder about, in your own words and in one sentence: “${e.part.about}” Do not answer it.` : 'Say in one sentence why this is worth knowing, only from general knowledge.',
      'Say in at most six words that the page is nearly there.'])[n] + after, null, true)
}
/** The page in front is being prepared or written and there is nothing to say on it yet. */
export const coming = () => Boolean(page.id) && onStage() && !paused && !page.failed && page.round <= 1 && (page.writing || !page.code) && next() < 0
setInterval(() => { if (coming() && !walkingNow && !io.deciding()) bridge(page) }, 400)
async function walk() {
  const me = ++walking
  saying = -1
  const own = page
  const on = () => me === walking && own === page && io.on(own.topic.piece)
  const until = async (ok: () => boolean) => { while (on() && !ok()) await wait(120); return on() }
  const free = () => {
    if (paused === 'interrupted' && !io.deciding() && quietFor(3500)) paused = false
    if (performance.now() - bridging < 2500 && io.sound().last < bridging) return false // she is just about to say something
    return !paused && !io.deciding() && (!io.talking() || quietFor(900))
  }
  walkingNow = true
  try {
    while (on()) {
      let i = -1
      if (!(await until(() => {
        // A press is answered also while the explanation waits.
        if (settling || (press && (io.deciding() || (io.talking() && !quietFor(900))))) return false
        if (press) return true
        if (!free()) return false
        if (aside) return true
        i = next()
        if (own.writing && i < 0 && own.round <= 1) bridge(own)
        if (own.writing && (i < 0 || own.round > 1)) return false // a change is talked about once it is there
        if (i < 0) return true
        // They have just gone somewhere else: see first whether they stay there.
        if (!leading && stay.part !== own.lines[i]!.part && performance.now() - stay.since < STAYS) return false
        if (resting()) return false
        const ready = ['ready', 'faulty'].includes(own.looks.get(own.lines[i]!.part)?.state ?? (own.writing ? '' : 'ready'))
        if (!ready) bridge(own)
        return ready
      }))) return
      if (press) { await answer(on); continue }
      if (aside) { const cue = aside; aside = ''; speaking = null; await speak('', on, cue); continue }
      if (i < 0) break
      const step = own.lines[i]!
      // What has finished meanwhile is told where one part ends and the next begins, never inside one.
      if (own.done.size && own.lines[own.last]?.part !== step.part) { const cue = io.due(); if (cue) { speaking = null; await speak('', on, `${cue} The explanation goes on right after.`); continue } }
      const look = own.looks.get(step.part)
      const skipped = i < own.last && !own.lines.some((x, j) => own.done.has(j) && x.part === step.part)
      const from = own.lines[own.last]?.part
      const prior = own.last
      const begins = own.done.size === 0
      own.done.add(i)
      own.last = i
      // Left in the middle, it was not said. Not so when these lines were replaced or begun anew.
      const undo = () => {
        if (own.lines[i]?.nr !== step.nr || (me !== walking && own === page && walkingNow)) return
        own.done.delete(i)
        own.last = prior
      }
      speaking = { part: step.part, boxes: boxNames(own, step.part) }
      const to = element(own, step.part)
      if (leading) lookAt(to)
      moveOn(own, step.set)
      await wait(500)
      if (!on() || paused) { undo(); continue } // they began to speak, or went elsewhere, just now
      io.note(`Line ${i + 1}: ${step.say}`)
      if (begins && io.talking()) io.tell('The page is on the board now and your lines begin. Lead into the first one with two or three words, such as “So, here it is”.')
      else if (from !== step.part) {
        const title = titleOf(own, step.part)
        if (skipped) io.tell(`The next line is about “${title}”, which was passed over before. Begin with a few words that you come back to it.`)
        else if (!leading && stay.part !== step.part) io.tell(`The next line is about “${title}”. It is not on their screen. Begin with a few words on where it is: further ${partsOf(own.code).indexOf(step.part) > partsOf(own.code).indexOf(stay.part) ? 'down' : 'up'}.`)
        else if (here()?.part === step.part) io.tell(`They went to “${title}” by themselves, and your next line is about it. Go there with them, without remarking on it.`)
      }
      if (to?.querySelector('[data-looking]')) io.tell('A picture in this part is still being looked for. Do not speak as if it were there.')
      if (look?.state === 'faulty') io.tell(`Something in this part of the page is not right: ${look.problem} If you speak about it, say so.`)
      saying = i
      const was = own.heard?.get(i)
      const at = io.voiced().length
      const how = await (was ? speak(step.say, on, `You were cut off in the middle of a line. They heard this much: “${was}” The whole line is: “${step.say}” Say now only what is missing, as one natural sentence that goes on from there. Do not begin with the same words and repeat nothing.`, wordsIn(step.say) - wordsIn(was)) : speak(step.say, on))
      if (how === 'cut' && wordsIn(io.voiced().slice(at)) > 3) (own.heard ??= new Map()).set(i, `${was ? `${was} ` : ''}${io.voiced().slice(at).trim()}`)
      if (how !== 'said') undo()
      if (!on()) return
      saying = -1
      mute = how === 'silent' ? mute + 1 : 0
      if (mute > 1) { mute = 0; paused = 'asked'; io.print('Sophia is not answering. Say “go on”, or leave the call and join again.') }
    }
    if (!on()) return
    speaking = null
    if (own.failed && (!own.next || own.offered)) return // the person hears that it did not work, not that it is there
    for (;;) {
      if (!(await until(() => (press ? !io.deciding() : free()) && !settling))) return
      if (press) { await answer(on); continue }
      // The offer comes once for each page, after the last line.
      if (io.lesson()) return // a lesson they asked for is ready: that comes now, and no other offer
      const news = own.offered ? '' : io.due()
      if (news) { await speak('', on, `${news} Your next line follows.`); continue }
      const after = left(own.topic)[0]
      const offer = own.offered ? null : after?.try ? { say: tries(after) } : own.next ?? (after ? { say: `So much for ${own.part ? `“${own.part.title}”` : 'the overview'}. Shall we go on with “${after.title}”? ${after.about}` } : { say: 'That was all of it. Is anything still open for you?' })
      const say = offer?.say ?? 'That is on the page now. Is it clear?'
      own.offered = true
      if ((await speak(say, on)) === 'cut' && !on() && offer) { own.offered = false; return } // they left while she asked; it comes again when they are back
      io.ended(own.topic.piece, offer && after ? (after.try ? `to go on with “${after.title}”, either by building a small 3D model of it to try, or by just explaining it` : `to go deeper, next with “${after.title}”`) : '')
      return
    }
  } finally {
    if (me === walking) { walkingNow = false; speaking = null; changed(); if (press) react() }
  }
}
/** The offer of a part that is better tried than told: yes or no. */
const tries = (p: Part) => `Next comes “${p.title}”: ${p.about} Shall I build a small 3D model of it for you to try, or just explain it?`
/** Someone who stays elsewhere or presses something is not made to wait for a long line: she ends the sentence she is in. */
let breaking = false
let mute = 0 // lines in a row that were not spoken at all
const wordsIn = (text: string) => text.split(/\s+/).filter(Boolean).length
function breakOff(at: number, text: string) {
  if (breaking || wordsIn(text) - wordsIn(io.voiced().slice(at)) < 14) return
  breaking = true
  io.steer('Finish the sentence you are in and stop there. The person has turned to something else; your next line is about that.')
}
/** Says one line, and tells whether it was said, cut short, or not spoken at all. */
async function speak(text: string, on: () => boolean, cue = `Say now: ${text}`, words = wordsIn(text)): Promise<'said' | 'cut' | 'silent'> {
  breaking = false
  if (!io.talking()) {
    io.print(text)
    io.spoke(text)
    for (let t = 0; t < 900 + text.length * 40 && on() && !paused; t += 100) await wait(100)
    return on() && !paused ? 'said' : 'cut'
  }
  const at = performance.now()
  const from = io.voiced().length
  const part = speaking?.part
  const was = paused // an answer to a press is also given while the explanation waits
  const over = () => !on() || (Boolean(paused) && paused !== was)
  let silent = false
  io.tell(cue, null, true)
  // She has said it once she was heard after getting it and has been quiet for a moment.
  while (!over() && performance.now() - at < 60000) {
    const { last } = io.sound()
    if (last > at + 200 && performance.now() - last > 900) break
    if (last < at && performance.now() - at > 9000) { silent = true; break }
    const h = here()
    if (last > at && part && (press || (h && h.id === page.id && h.part !== part && toTell(h.part)))) breakOff(from, text)
    await wait(100)
  }
  // Someone who speaks just after the end of a line has heard it.
  if (text && wordsIn(io.voiced().slice(from)) >= 0.8 * words) return 'said'
  return over() ? 'cut' : silent ? 'silent' : 'said'
}

// ---------- what Sophia sees: exactly the part of the page that is on screen, a little behind
let pointer: MouseEvent | null = null
let dirty = true
let whole: HTMLCanvasElement | null = null
let shotOf: HTMLElement | null = null
let shooting = false
/** Draws what is on screen into a box of her view. The picture of the page is made again only when the page has changed. */
export function see(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const t = watched()
  if (!t || !t.desk.stage.isConnected) return
  const st = t.desk.stage
  const e = middle(t)
  const el = e ? document.getElementById(`e${e.id}`) : null
  if (el && (dirty || shotOf !== el) && !shooting) { shooting = true; dirty = false; shot(el).then((c) => { whole = c; shotOf = el }, () => {}).finally(() => { shooting = false }) }
  const s = st.getBoundingClientRect()
  const k = Math.min(w / st.clientWidth, h / st.clientHeight)
  g.save()
  g.beginPath(); g.rect(x, y, w, h); g.clip()
  g.fillStyle = '#ffffff'
  g.fillRect(x, y, w, h)
  if (whole && el && shotOf === el) { const r = el.getBoundingClientRect(); const z = scale(st); g.drawImage(whole, x + ((r.left - s.left) / z) * k, y + ((r.top - s.top) / z) * k, whole.width * k, whole.height * k) }
  if (pointer) { const z = scale(st); g.strokeStyle = '#ff7a00'; g.lineWidth = 6; g.beginPath(); g.arc(x + ((pointer.clientX - s.left) / z) * k, y + ((pointer.clientY - s.top) / z) * k, 20, 0, 7); g.stroke() }
  g.restore()
}
export const inside = { topics, get page() { return page }, get paused() { return paused }, get walking() { return walkingNow }, get leading() { return leading } }
