// The test page: one explanation at a time. The page is written part by part, each part is looked at, and only then does Sophia talk about it.
import { useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import '@/lib/components/theme.css'
import '@/lib/components/components.css'
import { calling, end, post, start, talking, tell } from './call'
import { closure, controlsOf, missing, partsOf, patch, reader, split, type Next, type Part, type Step } from './tale'
import { Page, about, library, portrait, shot, type State } from './view'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const check = reader(library.toJSONSchema())

// ---- what is known
type Look = { state: 'looking' | 'ready' | 'faulty'; problem?: string }
type Explained = { id: number; question: string; title: string; code: string; writing: boolean; vars: State; start?: State; sources: { url: string; title: string }[]; notes?: string; topic: Topic; part?: Part; next?: Next; words?: string }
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
  if (!kept.length) return <p className="empty">Ask about anything. For example: “Why does the moon change shape?”</p>
  return kept.map((e) => (
    <section key={e.id} id={`e${e.id}`} className="entry">
      <p className="asked">{e.question}</p>
      {e.code ? <div className="shown"><Page question={e.question} code={e.code} writing={e.writing} start={e.start} onState={(s) => { e.vars = s }} ask={(t) => ask(t)} /></div> : <p className="empty">{status}</p>}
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
      <button className="deeper" onClick={() => press(first, topic)}><b>Go deeper: {first.title}</b><span>{first.about}</span></button>
      {rest.length > 0 && <p>Or first: {rest.map((p) => <button key={p.title} title={p.about} onClick={() => press(p, topic)}>{p.title}</button>)}</p>}
    </div>
  )
}
function press(part: Part, of: Topic) {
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
  return <ol>{kept.flatMap((e, i) => [
    <li key={e.id} className={e.part && 'part'}><button onClick={() => show(e.id)} aria-current={e.id === inView || undefined}>{e.part?.title ?? (e.title || e.question)}</button></li>,
    ...(!page.writing && e.topic === topic && kept[i + 1]?.topic !== topic ? left(topic).map((p) => <li key={p.title} className="part later"><button onClick={() => press(p, topic)} title={`Not explained yet: ${p.about}`}>{p.title}</button></li>) : []),
  ])}</ol>
}
/** Moves only the explanations, never the window around them. */
function reveal(e: HTMLElement | null) {
  const st = $('stage')
  if (e) st.scrollTo({ top: st.scrollTop + e.getBoundingClientRect().top - st.getBoundingClientRect().top - 4, behavior: 'smooth' })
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
/** The element of a part. The parts on screen follow the order of root. */
function element(part: string): HTMLElement | null {
  const col = document.querySelector(`#e${page.id} .shown [data-theme] > *, #e${page.id} .shown > * > *`)
  let list: Element | null | undefined = col
  while (list && list.children.length === 1) list = list.children[0]
  const names = partsOf(page.code).filter((n) => closure(page.code, n))
  return (list?.children[names.indexOf(part)] as HTMLElement) ?? null
}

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
  const old = change ? steps.slice(said) : [] // what was still to be said comes after the change
  const s = performance.now()
  if (!change) {
    page.writing = false
    if (!part) topic = { ...fresh(), depth: how.depth, sources: how.sources }
    const before = kept.findLastIndex((e) => e.topic === topic)
    page = { id: ++count, question: part?.about ?? question, title: '', code: '', writing: true, vars: {}, sources: [], topic, part, notes: part && kept.find((e) => e.topic === topic)?.notes }
    offered = false
    kept.splice(before < 0 ? kept.length : before + 1, 0, page)
    looks = new Map()
    status = 'Writing the page'
    changed()
    inView = page.id
    setTimeout(() => show(page.id), 60)
  }
  page.writing = true
  steps = []
  said = 0
  fixes = []
  const here = page
  const mine = page.id
  let text = ''
  let first = false
  let told = false
  const known = new Set<string>()
  // A part is explained on its own page, on top of what was said before.
  const context = !change && part && { title: here.topic.title, plan: here.topic.plan.map((p) => ({ ...p, done: Boolean(p.page) })), told: kept.filter((e) => e !== here && e.topic === here.topic).map((e) => `“${e.title}”\n${e.words ?? ''}`).join('\n\n'), part, after: left(here.topic).find((p) => p !== part) ?? null }
  const take = (done: boolean) => {
    if (page !== here) return
    const got = split(text, done)
    if (!got.code.trim() && !got.steps.length) return
    if (got.code.trim()) page.code = fixes.reduce(patch, patch(base, got.code))
    if (!first && page.code) { first = true; note('First words on the page', { ms: Math.round(performance.now() - s) }) }
    const names = partsOf(page.code)
    page.title ||= page.code.match(/\bTitle\("((?:[^"\\]|\\.)*)"/)?.[1] ?? ''
    steps = [...got.steps.filter((x) => names.includes(x.part)), ...(done ? old.filter((x) => names.includes(x.part)) : [])]
    changed()
    // A part is complete once its lines are written and something else follows them, or everything has been written.
    const raw = text.slice(0, text.lastIndexOf('\n')).split('\n').filter((l) => l.trim())
    const tail = raw.slice(raw.findLastIndex((l) => !l.trim().startsWith('// SAY'))).join('\n')
    const whole = names.filter((n) => done || (got.steps.some((x) => x.part === n) && !tail.includes(`"part":"${n}"`) && !tail.includes(`"part": "${n}"`) && !missing(page.code, n)))
    for (const n of whole) if (!known.has(n) && (!change || bare(closure(base, n)) !== bare(closure(page.code, n)))) { known.add(n); looks.set(n, { state: 'looking' }); examine(n, mine, got.steps.filter((x) => x.part === n)) }
  }
  walk()
  const r = await fetch('/api/write', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: stop.signal, body: JSON.stringify({ question, conversation: spoken(), page: base || null, depth: how.depth, sources: how.sources, notes: page.notes, topic: context || undefined }) })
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
      if (e.notes) { here.notes = e.notes; status = 'Writing the page'; changed(); note('The sources are read', { ms: e.ms, text: e.notes }) }
      if (e.sources) { here.sources = [...here.sources, ...e.sources.filter((x: { url: string }) => !here.sources.some((y) => y.url === x.url))].slice(0, 8); changed() }
      if (e.word) { text += e.word; if (e.word.includes('\n')) take(false) }
    }
  }
  here.writing = false
  take(true)
  const end = split(text, true)
  if (!change) {
    here.next = end.next ?? undefined
    here.words = [...end.code.matchAll(/\bText\("((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).concat(end.steps.map((x) => x.say)).join(' ').slice(0, 3500)
    if (!part) Object.assign(here.topic, { title: here.title, plan: end.next?.plan ?? [] })
    else { const mine = here.topic.plan.find((p) => p === part); if (mine) mine.page = here.id }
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
// ---- talking through it, one line at a time
let said = 0
let paused: false | 'asked' | 'interrupted' = false
let offered = false // Sophia asked whether to go deeper and waits for the answer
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
    reveal(element(step.part))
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
  if (!on()) return
  note('The explanation is finished')
  // The offer comes once for each page, after the last line.
  const say = page.next?.say ?? 'That is on the page now. Is it clear?'
  if (page.next && left(page.topic).length) offered = true
  page.next = undefined
  note(`Sophia offers: ${say}`)
  await speak(say, on)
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
  while (on() && performance.now() - at < 60000 && !paused) {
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
  const from = lines.slice(heardUpTo).filter((l) => l.who === 'Person')
  const latest = from.map((l) => l.text.trim()).join(' ')
  const words = personal()
  if (id && (decidedOn === words || !latest)) { note('The same request came twice; the second was ignored'); return tell('This is already being worked on.', id) }
  decidedOn = words
  const upTo = lines.length
  const busy = page.writing ? `“${page.title || page.question}” is being written, and parts of it are not on screen yet` : said < steps.length ? 'the explanation is on screen and Sophia is talking through it' : 'nothing is being written; the explanation was talked through'
  const d = await post('/api/decide', { conversation: spoken(), latest, page: page.code, title: page.title, earlier: kept.filter((e) => e !== page).map((e) => ({ number: e.id, title: e.title || e.question })), controls: controlsOf(page.code, page.vars), handled: handled.slice(-4), status: page.id ? busy : '', left: page.writing ? [] : left(topic).map(({ title, about }) => ({ title, about })), offered })
  note(`Decided: ${d.name.replaceAll('_', ' ')}`, { ms: d.ms, args: { depth: d.depth, sources: d.sources, sure: d.sure, part: d.part } })
  // Words that ask for nothing yet stay, so the next request is read together with them.
  if (d.name === 'nothing') return tell('Nothing was asked yet. If the person broke off, wait. Otherwise answer in a few words.', id)
  heardUpTo = upTo
  handled.push(`${d.name.replaceAll('_', ' ')}: ${latest}`.slice(0, 200))
  if (d.name === 'explain' || d.name === 'change_page') {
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
    if (talking()) tell('The control has moved. Look at the page and say in one or two sentences what is seen now and why.', id, true)
    else $('said').textContent = 'There, have a look.'
  } else if (d.name === 'go_back') {
    const e = kept.find((x) => x.id === d.back)
    if (e) { paused = 'asked'; topic = e.topic; offered = false; changed(); show(e.id) }
    tell(e ? `“${e.title || e.question}” is on screen again. Answer what was asked about it.` : 'That explanation does not exist.', id, true)
  } else if (d.name === 'walk_through') {
    paused = false
    tell('Your lines follow from the start.', id)
    if (!page.writing) { said = 0; walk() }
  } else if (d.name === 'go_on') { paused = false; tell('Going on. Your next line follows.', id) }
  else if (d.name === 'pause') { paused = 'asked'; tell('Paused. Say nothing more until the person speaks.', id) }
  else if (d.name === 'still_coming') tell('That is still being written and not on the page yet. Say so in one sentence.', id, true)
  else tell(`Answer yourself, as fully as the question needs; nothing on the page changes.${offered ? ` Then come back to your offer in a few words: ${left(topic)[0]?.title}.` : ''}${page.notes ? ` What was read for this page: ${page.notes.slice(0, 1400)}` : ''}`, id, true)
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
  const e = watched()
  if (e !== at) dirty = true
  const id = Number(e?.id.slice(1) ?? 0)
  if (id !== inView) { inView = id; changed() }
})
async function look() {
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
    // Words after a request that was already acted on are a line of their own, or they would never be read.
    if (last?.who === who && lines.length > heardUpTo && e.start_ms - last.end < 1500) Object.assign(last, { text: last.text + e.delta, end: e.end_ms })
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
    post('/api/ended', {}).then(() => post('/api/notes', { notes, lines, pages: kept.map(({ question, title, code, sources }) => ({ question, title, code, sources })), shots })).catch(() => {})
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
Object.assign(window, { explained: { get page() { return page }, kept, on, get steps() { return steps }, get said() { return said }, get looks() { return [...looks] }, get paused() { return paused }, get offered() { return offered }, notes, shots, lines } })
