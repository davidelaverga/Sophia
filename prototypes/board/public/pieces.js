// The pieces on the board and the work on them: a brief, three paintings, a page that works, its changes, and pages that explain.
// Everything runs beside each other. Nothing here speaks: what happened is told to `io`, and Sophia decides how to say it.
import { draft, icons } from '/kit.mjs'
import { ask, lines, set } from '/ui.js'
import { FACTS, LOOK, PRODUCT } from '/house.js'
import { given, readable } from '/brought.js'
import { changeParts } from '/parts.js'
import * as T from '/tell.js'

export const pieces = []
export const io = { changed() {}, news() {}, conversation: () => '', note() {}, known() {} }
export const recent = {} // of each kind, the piece they had in front of them last
let front = null
export const at = { view: 'room', get focus() { return front }, set focus(id) { front = id; const p = find(id); if (p) recent[p.kind] = p.key } } // what is looked at, and from where
export const find = (id) => pieces.find((p) => p.id === id) ?? null
export const focused = () => find(at.focus)
export const shown = (p) => p.versions[p.now] ?? null
export const BUSY = { reading: 'its sources are being read first', brief: 'being set up', painting: 'its three directions are being painted', clearing: 'being built', writing: 'being built', looking: 'being checked', explaining: 'being drawn' }
export const busy = (p) => p.state in BUSY || p.changing.length > 0
/** Where a piece is, in words that Sophia can use. */
export function stateOf(p) {
  if (p.state === 'stopped') return `stopped: ${p.why}`
  const s = p.state === 'pick' ? `three painted directions wait for a choice: ${p.directions.map((d, i) => `${i + 1} ${d.name}`).join(', ')}` : p.state === 'ready' ? (p.kind === 'explain' ? 'an explanation, on the board' : p.kind === 'picture' ? `the picture they chose${p.versions.length > 1 ? `, version ${p.now + 1} of ${p.versions.length}` : ''}` : `built and working${p.versions.length > 1 ? `, version ${p.now + 1} of ${p.versions.length}` : ''}`) : BUSY[p.state]
  return [s, p.changing.length && `being changed: ${p.changing.map((c) => `“${c.words}”`).join(', ')}`, p.kept && 'kept'].filter(Boolean).join('; ')
}
let count = 0
const seconds = (from) => Math.round((performance.now() - from) / 1000)
export const since = (p) => seconds(p.from)

function piece(more) {
  const p = { id: `piece-${++count}`, key: `piece ${count}`, kind: 'page', title: '', words: '', state: 'brief', from: performance.now(), took: 0, lines: [], directions: [], picked: null, places: null, versions: [], now: -1, changing: [], waiting: [], next: [], belongs: null, mark: null, kept: false, seen: false, why: '', draft: null, stop: new AbortController(), ...more }
  pieces.push(p)
  at.focus = p.id // it was just asked for; what is finished later never takes the front by itself
  io.changed()
  return p
}
function become(p, state) { p.state = state; if (state === 'ready' || state === 'pick') p.took = since(p); io.changed() }
function fail(p, e, where) {
  if (p.stop.signal.aborted) return
  p.why = `${where}. ${e.message}`
  p.failed = where
  p.state = 'stopped'
  io.changed()
  io.news(p, `“${p.title || p.words}” stopped ${where}: ${e.message} The brief${p.directions.some((d) => d.picture64) ? ' and the paintings are' : ' is'} kept, and it can be tried again.`)
}

// ---------- a new piece ----------
/** Reads what bears on a question: what was brought, and the web when that was asked for. Says what was really opened. */
export async function study(question, { uses = false, web = false, depth, short = false, before = '', signal, tell = () => {} }) {
  const ids = uses ? (await readable()).map((r) => r.id) : []
  if (!ids.length && !web) return null
  const r = await ask('study', { ids, question, conversation: io.conversation(), web, depth, short, before }, { signal, tell })
  io.note(`Read for “${question.slice(0, 80)}”: ${r.read.map((x) => x.title).join(', ') || 'nothing that helped'} (${Math.round(r.ms / 1000)} s)`)
  return r
}
/** Sets it up and paints every direction as soon as it is known. Returns once the title is there, so that Sophia can name it.
 * `from` is a painting to go on from, `reads` says what has to be read first. */
export function make(words, { belongs = null, from = null, reads = null } = {}) {
  const p = piece({ words, belongs: belongs?.id ?? null, base: from !== null && belongs ? { name: belongs.directions[from].name, picture64: belongs.directions[from].picture64 } : null, reads, ...(reads && { state: 'reading', reading: 'Opening what is needed' }) })
  let named
  const title = new Promise((r) => { named = r })
  p.job = setUp(p, named).catch((e) => fail(p, e, 'while setting it up')).finally(() => named())
  return { p, title }
}
const likeOf = (p) => { if (p.base) return p.base.picture64; const b = find(p.belongs); if (!b || b.kind !== 'page') return null; return b.picked !== null ? b.directions[b.picked].picture64 : null }
async function setUp(p, named) {
  const { signal } = p.stop
  const jobs = []
  if (p.reads && !p.notes) {
    const r = await study(p.words, { ...p.reads, signal, tell: (t) => { p.reading = t; io.changed() } })
    if (r) { Object.assign(p, { notes: r.notes, read: r.read }); io.known(p, r) }
    become(p, 'brief')
  }
  const g = given()
  const like = likeOf(p)
  for await (const l of lines('begin', { words: p.words, conversation: io.conversation(), on: pieces.filter((x) => x !== p && x.title).map((x) => `“${x.title}”, ${stateOf(x)}`), belongs: find(p.belongs)?.title, from: p.base?.name, notes: p.notes, like, pictures: g.pictures, facts: g.facts, house: g.house ? FACTS : null }, signal)) {
    if (l.error) throw new Error(l.error)
    if (l.title) { p.title = pieces.some((x) => x !== p && x.title === l.title) ? `${l.title} ${pieces.filter((x) => x.title.startsWith(l.title)).length + 1}` : l.title; named() }
    if (l.makes) { p.kind = l.makes; if (at.focus === p.id) at.focus = p.id }
    if (l.line) p.lines.push(l.line)
    if (l.direction) { p.directions[l.n] = { ...l.direction, picture64: null, error: null }; if (p.state === 'brief') p.state = 'painting'; jobs.push(paintOne(p, l.n, { like })) }
    if (l.next) p.next = l.next
    io.changed()
  }
  await painted(p, jobs)
}
async function paintOne(p, n, { like = null, change = null } = {}) {
  const d = p.directions[n]
  d.error = null
  d.busy = change ?? true
  io.changed()
  try {
    const g = given()
    if (change) { // only the part that is meant is painted again
      const before = d.picture64
      const r = await changeParts(d, change, { mark: d.mark, plain: p.kind === 'picture', product: PRODUCT, page: p.title, conversation: io.conversation(), signal: p.stop.signal, at: (spots) => { d.spots = spots; io.changed() } })
      ;(d.before ??= []).push(before)
      d.mark = null
      return r
    }
    const r = await ask('paint', { painting: { page: p.title, picture: d.picture, words: d.words }, product: g.house ? PRODUCT : p.title, plain: p.kind === 'picture', pictures: p.kind === 'picture' ? g.pictures.filter((x) => !x.house) : g.pictures, like }, { signal: p.stop.signal })
    d.picture64 = r.picture
  } catch (e) { if (change) throw e; d.error = e.message } finally { d.busy = false; d.spots = null; io.changed() }
}
async function painted(p, jobs) {
  await Promise.all(jobs)
  if (p.stop.signal.aborted) return
  const there = p.directions.filter((d) => d.picture64)
  if (!there.length) throw new Error(p.directions.find((d) => d.error)?.error ?? 'No painting arrived.')
  if (p.state !== 'painting') return // one was picked before all were there
  become(p, 'pick')
  io.news(p, `The ${there.length === 3 ? 'three' : there.length} painted directions for “${p.title}” are on the board: ${p.directions.map((d, i) => d.picture64 && `${i + 1}, “${d.name}”: ${d.idea}`).filter(Boolean).join(' ')} ${p.kind === 'picture' ? 'They can take one, or have something in it changed.' : 'Nothing is built yet. They choose one, and it is built.'}${p.read?.length ? ` Really read for them: ${p.read.map((x) => x.title).join(', ')}.` : ''}`, 'pick')
}
/** Three new directions for the same brief, or for what was said about it. */
export function repaint(p, words, { reads = null } = {}) {
  p.stop.abort()
  Object.assign(p, { stop: new AbortController(), words: words ? `${p.words}\nAbout the directions so far (${p.directions.map((d) => d.name).join(', ')}): ${words}. So make three new ones.` : p.words, lines: [], directions: [], next: [], picked: null, settled: false, last: null, ...(reads && { reads, notes: null, reading: 'Opening what is needed' }), state: reads ? 'reading' : 'brief', from: performance.now() })
  p.job = setUp(p, () => {}).catch((e) => fail(p, e, 'while painting'))
  io.changed()
}

// ---------- building ----------
export function pick(p, n) {
  const d = p.directions[n]
  if (!d?.picture64) return false
  p.picked = n
  p.settled = true
  if (p.kind === 'picture') { // a picture is finished once it is chosen
    p.versions = [{ picture64: d.picture64, shot: d.picture64, body: '', parts: [], said: 'The picture', faults: 0, kept: null }]
    p.now = 0
    become(p, 'ready')
    return true
  }
  p.from = performance.now()
  p.places = { [p.title]: d.picture64 }
  p.draft = ''
  become(p, 'clearing')
  p.job = build(p, d).catch((e) => fail(p, e, 'while building it'))
  return true
}
async function build(p, d) {
  const g = given()
  const job = { model: 'astra', wish: [p.words, p.notes && `What was read for it, to be used unchanged:\n${p.notes}`].filter(Boolean).join('\n\n'), asks: p.lines.map((l) => ({ text: l.text, from: [] })), pages: [p.title], product: g.house ? PRODUCT : p.title, device: 'computer', look: LOOK, facts: g.facts.map((text) => ({ text })), names: [], pictures: [], paintings: [{ page: p.title, painting: d.picture64 }], direction: { name: d.name, idea: d.idea, build: [d.picture], scene: d.picture, state: 'as in the painting', detail: 'as in the painting' } }
  let kept = false
  for await (const l of lines('build', job, p.stop.signal)) {
    if (l.error) throw new Error(l.error)
    if (l.places) { p.places = l.places; io.changed() }
    if (l.word) { p.draft += l.word; if (p.state !== 'writing') become(p, 'writing') }
    if (l.stage === 'looking') { p.early = l.body; become(p, 'looking') }
    if (l.done) {
      const v = l.done
      p.versions.push({ body: v.body, code: v.code, shot: v.shot, parts: v.found.parts.map((x) => x.name ?? x), pressed: v.found.pressed, faults: v.found.faults.length, seen: v.seen, said: 'The first version', kept: null })
      p.now = p.versions.length - 1
      p.draft = p.early = null
      kept = true
    }
    if ('kept' in l && kept) p.versions.at(-1).kept = l.kept
  }
  if (!kept) throw new Error('The connection broke off.')
  const v = shown(p)
  const missed = (v.kept ?? []).filter((k) => k.kept === 'no' || k.kept === 'partly')
  become(p, 'ready')
  io.news(p, `“${p.title}” is built after “${d.name}” and on the board. It works: they can open it and press things. ${v.seen?.seen && !v.seen.repaired ? `What is there: ${v.seen.seen}` : ''} ${missed.length ? `The check says that this is not fully there yet: ${missed.map((k) => `“${k.text}” (${k.where})`).join('; ')}. Say so.` : 'The check found every line of the brief kept.'}`, 'ready')
  waiting(p)
}

// ---------- changes ----------
/** A change in the person's words. On a painting it is painted, on a page it is made in the code. What cannot begin yet waits. */
export function change(p, words, { painting = null, part = p.mark?.name ?? null } = {}) {
  if (p.state === 'pick' || (p.state === 'stopped' && !p.versions.length && p.directions.some((d) => d.picture64))) {
    const n = painting ?? p.last ?? null
    if (n === null) return 'which'
    const c = { words, painting: n }
    p.changing.push(c)
    p.last = n
    paintOne(p, n, { change: words }).then((r) => io.news(p, `Direction ${n + 1} of “${p.title}”, “${p.directions[n].name}”: ${looked(r, words)}`, 'painted'), (e) => { if (!p.stop.signal.aborted) io.news(p, `The change to direction ${n + 1} did not work: ${e.message}`) }).finally(() => { p.changing.splice(p.changing.indexOf(c), 1); io.changed() })
    return 'painting'
  }
  if (p.kind === 'picture' && p.versions.length) {
    const c = { words }
    p.changing.push(c)
    const v = shown(p)
    const d = { picture64: v.picture64, mark: v.mark }
    v.mark = null
    p.changedAt = performance.now()
    changeParts(d, words, { mark: d.mark, plain: true, page: p.title, conversation: io.conversation(), signal: p.stop.signal, at: (spots) => { p.spots = spots; io.changed() } }).then((r) => {
      p.versions.splice(p.now + 1)
      p.versions.push({ ...v, picture64: d.picture64, shot: d.picture64, said: r.parts.join(', '), asked: words })
      p.now = p.versions.length - 1
      io.news(p, `“${p.title}”: ${looked(r, words)}`, 'painted')
    }, (e) => { if (!p.stop.signal.aborted) io.news(p, `The change to “${p.title}” did not work: ${e.message}`) }).finally(() => { p.spots = null; p.changing.splice(p.changing.indexOf(c), 1); io.changed() })
    return 'started'
  }
  p.waiting.push({ words, part })
  if (p.state !== 'ready') return 'waits'
  if (!p.running) waiting(p)
  return 'started'
}
const looked = (r, words) => `the change they asked for is painted: ${words}. Only this was painted again: ${r.parts.join(', ')}. ${r.ok === false ? `But a check says it is not right: ${r.problem} Say so honestly and offer another try.` : r.seen ? `Really there now: ${r.seen}` : 'Look at it before you say what is different.'}`
/** Takes the last change to a painting back. */
export function unpaint(p) {
  const n = p.last ?? p.directions.findIndex((d) => d?.before?.length)
  const d = p.directions[n]
  if (!d?.before?.length) return null
  d.picture64 = d.before.pop()
  io.changed()
  return n
}
async function waiting(p) {
  if (p.running || p.state !== 'ready' || !p.waiting.length) return
  p.running = true
  // Several wishes that came together are made together.
  const all = p.waiting.splice(0)
  p.changing = all
  const words = all.map((w) => (w.part ? `${w.words} (the part “${w.part}”)` : w.words)).join('\n')
  const from = performance.now()
  p.changedAt = from
  io.changed()
  try {
    const old = shown(p)
    let done = null
    for await (const l of lines('change', { words, asks: p.lines.map((x) => ({ text: x.text, from: [] })), code: old.code, look: LOOK, device: 'computer', facts: [], names: [], pages: [p.title], ...(p.places && { paintings: Object.entries(p.places).map(([page, place]) => ({ page, place })) }) }, p.stop.signal)) {
      if (l.error) throw new Error(l.error)
      if (l.stage) { p.versions.splice(p.now + 1); p.versions.push({ ...old, body: l.body, said: l.did, asked: all.map((w) => w.words).join(' '), fresh: true }); p.now = p.versions.length - 1; p.mark = null; io.changed() }
      if (l.done) done = l.done
    }
    if (!done) throw new Error('The connection broke off.')
    if (!done.body) io.news(p, `The change to “${p.title}” was not made. ${done.did}`)
    else {
      const v = p.versions.at(-1)
      Object.assign(v, { body: done.body, code: done.code, shot: done.shot, parts: done.found.parts.map((x) => x.name ?? x), faults: done.found.faults.length, kept: done.kept, fresh: false })
      const k = done.kept?.[0]
      io.news(p, `The change to “${p.title}” is on the board, after ${seconds(from)} seconds. What was changed: ${done.did} They asked: “${v.asked}”. ${!k ? '' : k.kept === 'yes' ? 'The check confirms it.' : `The check says ${k.kept === 'no' ? 'it is not there' : 'it is only partly there'}: ${k.where} Say so honestly.`}`, 'changed')
    }
  } catch (e) {
    const last = p.versions.at(-1)
    if (last?.fresh) { p.versions.pop(); p.now = p.versions.length - 1 }
    if (!p.stop.signal.aborted) io.news(p, `The change to “${p.title}” did not work, and the page is as it was: ${e.message}`)
  } finally {
    p.running = false
    p.changing = []
    io.changed()
    waiting(p)
  }
}
export function goTo(p, n) { if (!p.versions[n] || n === p.now) return false; p.now = n; p.mark = null; io.changed(); return true }

// ---------- explanations ----------
/** A topic on the board. Its sources are read first when it needs them; then the overview is written, and each part when it is asked for. */
export function explain(words, { about = null, depth = 'everyday', reads = null } = {}) {
  const p = piece({ kind: 'explain', words, state: 'explaining', belongs: about?.id ?? null, depth, reads, read: [] })
  p.about = about?.id ?? null
  written(p, T.open(p, words, depth), words)
  return p
}
/** One part of a topic, on the same piece. */
export function deeper(p, part, { reads = null } = {}) {
  const id = T.deeper(p, part)
  if (!id) return false
  become(p, 'explaining')
  p.from = performance.now()
  written(p, id, `${part.title}. ${part.about}`, reads ?? p.reads)
  return true
}
function written(p, id, words, reads = p.reads) {
  p.job = (async () => {
    const { signal } = p.stop
    const tell = (t) => { p.reading = t; T.status(id, t); io.changed() }
    if (reads) {
      const r = await study(words, { ...reads, depth: p.depth, before: T.know(p)?.notes, signal, tell })
      if (r) { p.read = [...p.read, ...r.read.filter((x) => !p.read.some((y) => y.title === x.title))]; T.readFor(id, r.notes, r.read) } else if (reads.uses) p.unread = true
      p.notes = r?.notes
      if (r) io.known(p, r)
    }
    p.reading = null
    T.status(id, 'Writing the page')
    const b = find(p.about)
    const seen = b && (shown(b)?.shot ?? b.directions[b.picked ?? b.last ?? 0]?.picture64)
    await T.fill(id, words, { depth: p.depth, notes: p.notes, signal, room: b ? `“${b.title}” (${stateOf(b)})${b.lines.length ? `, its brief: ${b.lines.map((l) => l.text).join('; ')}` : ''}` : undefined, picture: seen ? `data:image/jpeg;base64,${seen}` : undefined })
    p.title ||= 'An explanation'
    become(p, 'ready')
    if (at.focus !== p.id) io.news(p, `The explanation “${p.title}” is written and waits on the board.`, 'explained')
  })().catch((e) => { p.reading = null; T.drop(id); if (T.know(p)?.pages.some((x) => x.code)) { become(p, 'ready'); if (!p.stop.signal.aborted) io.news(p, `This part of “${p.title}” could not be written: ${e.message}`) } else fail(p, e, 'while explaining it') })
}
/** A wish about an explanation: the page that is meant is changed in place. */
export function rewrite(p, words) {
  const c = { words }
  p.changing.push(c)
  p.changedAt = performance.now()
  io.changed()
  T.change(p, words, p.stop.signal).catch((e) => { if (!p.stop.signal.aborted) io.news(p, `The change to “${p.title}” did not work, and the page is as it was: ${e.message}`) }).finally(() => { p.changing.splice(p.changing.indexOf(c), 1); io.changed() })
}

// ---------- everything else ----------
export function stop(p) {
  p.stop.abort()
  p.stop = new AbortController()
  p.waiting = []
  if (p.kind === 'explain' && T.know(p)?.pages.some((x) => x.code)) { T.leave(); become(p, 'ready'); return }
  if (p.versions.length) { become(p, 'ready'); return }
  if (p.directions.filter((d) => d?.picture64).length && p.picked !== null) { p.picked = null; p.places = p.draft = null; become(p, 'pick'); return }
  p.failed = 'because you stopped it'
  p.why = 'You stopped it. The brief is kept.'
  become(p, 'stopped')
}
export function again(p) {
  Object.assign(p, { why: '', from: performance.now(), stop: new AbortController() })
  if (p.kind === 'explain') { p.state = 'explaining'; written(p, T.open(p, p.words, p.depth), p.words) } else if (p.picked !== null && p.directions[p.picked]?.picture64) pick(p, p.picked)
  else repaint(p, '')
  io.changed()
}
/** What a page looks like while it is being written. */
export const drafted = (p) => icons(draft((p.draft ?? '').replace(/<!--[\s\S]*?-->/, '')), set)
export const keepable = () => ({
  look: LOOK,
  screens: pieces.flatMap((p) => p.versions.filter((v) => v.body).map((v, i) => ({ id: `${p.id}-${i + 1}`, title: p.title, body: v.body, places: p.kind === 'page' ? p.places : null }))),
  paintings: pieces.flatMap((p) => p.directions.flatMap((d, i) => (d?.picture64 ? [{ id: `${p.id}-painting-${i + 1}`, picture: d.picture64 }] : [])).concat(p.versions.flatMap((v, i) => (v.picture64 ? [{ id: `${p.id}-picture-${i + 1}`, picture: v.picture64 }] : [])))),
  pieces: pieces.map(({ id, kind, title, words, lines, directions, picked, versions, now, state, why, kept, belongs, notes, read }) => ({ id, kind, notes, read, ...(kind === 'explain' && { pages: T.know({ id })?.pages }), title, words, lines, directions: directions.map(({ picture64: _, before: __, laying: ___, ...d }) => d), picked, state, why, kept, belongs, now, versions: versions.map(({ said, asked, kept, faults, seen }) => ({ said, asked, kept, faults, seen })) })),
})
