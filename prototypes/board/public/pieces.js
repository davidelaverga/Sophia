// The pieces on the board and the work on them: a brief, three paintings, a page that works, its changes, and pages that explain.
// Everything runs beside each other. Nothing here speaks: what happened is told to `io`, and Sophia decides how to say it.
import { draft, icons } from '/kit.mjs'
import { ask, lines, set } from '/ui.js'
import { FACTS, LOOK, PRODUCT } from '/house.js'
import { given } from '/brought.js'

export const pieces = []
export const io = { changed() {}, news() {}, conversation: () => '', note() {} }
export const at = { focus: null, view: 'room' } // what is looked at, and from where
export const find = (id) => pieces.find((p) => p.id === id) ?? null
export const focused = () => find(at.focus)
export const shown = (p) => p.versions[p.now] ?? null
export const BUSY = { brief: 'being set up', painting: 'its three directions are being painted', clearing: 'being built', writing: 'being built', looking: 'being checked', explaining: 'being drawn' }
export const busy = (p) => p.state in BUSY || p.changing.length > 0
/** Where a piece is, in words that Sophia can use. */
export function stateOf(p) {
  if (p.state === 'stopped') return `stopped: ${p.why}`
  const s = p.state === 'pick' ? `three painted directions wait for a choice: ${p.directions.map((d, i) => `${i + 1} ${d.name}`).join(', ')}` : p.state === 'ready' ? (p.kind === 'explain' ? 'an explanation, on the board' : `built and working${p.versions.length > 1 ? `, version ${p.now + 1} of ${p.versions.length}` : ''}`) : BUSY[p.state]
  return [s, p.changing.length && `being changed: ${p.changing.map((c) => `“${c.words}”`).join(', ')}`, p.kept && 'kept'].filter(Boolean).join('; ')
}
let count = 0
const seconds = (from) => Math.round((performance.now() - from) / 1000)
export const since = (p) => seconds(p.from)

function piece(more) {
  const p = { id: `piece-${++count}`, key: `piece ${count}`, kind: 'page', title: '', words: '', state: 'brief', from: performance.now(), took: 0, lines: [], directions: [], picked: null, places: null, versions: [], now: -1, changing: [], waiting: [], next: [], belongs: null, mark: null, kept: false, seen: false, why: '', draft: null, stop: new AbortController(), ...more }
  pieces.push(p)
  at.focus = p.id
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
/** Sets it up and paints every direction as soon as it is known. Returns once the title is there, so that Sophia can name it. */
export function make(words, { belongs = null } = {}) {
  const p = piece({ words, belongs: belongs?.id ?? null })
  let named
  const title = new Promise((r) => { named = r })
  p.job = setUp(p, named).catch((e) => fail(p, e, 'while setting it up')).finally(() => named())
  return { p, title }
}
const likeOf = (p) => { const b = find(p.belongs); if (!b || b.kind !== 'page') return null; return b.picked !== null ? b.directions[b.picked].picture64 : null }
async function setUp(p, named) {
  const { signal } = p.stop
  const jobs = []
  const g = given()
  const like = likeOf(p)
  for await (const l of lines('begin', { words: p.words, conversation: io.conversation(), on: pieces.filter((x) => x !== p && x.title).map((x) => `“${x.title}”, ${stateOf(x)}`), belongs: find(p.belongs)?.title, like, pictures: g.pictures, facts: g.facts, house: g.house ? FACTS : null }, signal)) {
    if (l.error) throw new Error(l.error)
    if (l.title) { p.title = pieces.some((x) => x !== p && x.title === l.title) ? `${l.title} ${pieces.filter((x) => x.title.startsWith(l.title)).length + 1}` : l.title; named() }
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
    const r = await ask('paint', change ? { painting: { page: p.title }, like: d.picture64, change, product: PRODUCT } : { painting: { page: p.title, picture: d.picture, words: d.words }, product: g.house ? PRODUCT : p.title, pictures: g.pictures, like }, { signal: p.stop.signal })
    if (change) (d.before ??= []).push(d.picture64)
    d.picture64 = r.picture
  } catch (e) { d.error = e.message; if (change) throw e } finally { d.busy = false; io.changed() }
}
async function painted(p, jobs) {
  await Promise.all(jobs)
  if (p.stop.signal.aborted) return
  const there = p.directions.filter((d) => d.picture64)
  if (!there.length) throw new Error(p.directions.find((d) => d.error)?.error ?? 'No painting arrived.')
  if (p.state !== 'painting') return // one was picked before all were there
  become(p, 'pick')
  io.news(p, `The ${there.length === 3 ? 'three' : there.length} painted directions for “${p.title}” are on the board: ${p.directions.map((d, i) => d.picture64 && `${i + 1}, “${d.name}”: ${d.idea}`).filter(Boolean).join(' ')} Nothing is built yet. They choose one, and it is built.`, 'pick')
}
/** Three new directions for the same brief, or for what was said about it. */
export function repaint(p, words) {
  p.stop.abort()
  Object.assign(p, { stop: new AbortController(), words: words ? `${p.words}\nAbout the directions so far (${p.directions.map((d) => d.name).join(', ')}): ${words}. So make three new ones.` : p.words, lines: [], directions: [], next: [], picked: null, state: 'brief', from: performance.now() })
  p.job = setUp(p, () => {}).catch((e) => fail(p, e, 'while painting'))
  io.changed()
}

// ---------- building ----------
export function pick(p, n) {
  const d = p.directions[n]
  if (!d?.picture64) return false
  p.picked = n
  p.from = performance.now()
  p.places = { [p.title]: d.picture64 }
  p.draft = ''
  become(p, 'clearing')
  p.job = build(p, d).catch((e) => fail(p, e, 'while building it'))
  return true
}
async function build(p, d) {
  const g = given()
  const job = { model: 'astra', wish: p.words, asks: p.lines.map((l) => ({ text: l.text, from: [] })), pages: [p.title], product: g.house ? PRODUCT : p.title, device: 'computer', look: LOOK, facts: g.facts.map((text) => ({ text })), names: [], pictures: [], paintings: [{ page: p.title, painting: d.picture64 }], direction: { name: d.name, idea: d.idea, build: [d.picture], scene: d.picture, state: 'as in the painting', detail: 'as in the painting' } }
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
    paintOne(p, n, { change: words }).then(() => io.news(p, `Direction ${n + 1} of “${p.title}”, “${p.directions[n].name}”, is painted again with their change: ${words}. Look at it before you say what is different.`, 'painted'), (e) => { if (!p.stop.signal.aborted) io.news(p, `The change to direction ${n + 1} did not work: ${e.message}`) }).finally(() => { p.changing.splice(p.changing.indexOf(c), 1); io.changed() })
    return 'painting'
  }
  p.waiting.push({ words, part })
  if (p.state !== 'ready') return 'waits'
  if (!p.running) waiting(p)
  return 'started'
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
export function explain(words, { about = null, deeper = null } = {}) {
  const p = piece({ kind: 'explain', words, title: deeper?.title ?? '', state: 'explaining', belongs: about?.id ?? deeper?.from ?? null, draft: '' })
  p.job = drawn(p, about, deeper).catch((e) => fail(p, e, 'while drawing it'))
  return p
}
async function drawn(p, about, deeper) {
  const g = given()
  for await (const l of lines('explain', { words: p.words, conversation: io.conversation(), about: about?.title, shot: about && shown(about)?.shot, deeper, facts: g.facts, look: LOOK }, p.stop.signal)) {
    if (l.error) throw new Error(l.error)
    if (l.word) { p.draft += l.word; const t = p.draft.match(/<!--\s*\{"title":"([^"]+)"/)?.[1]; if (t && !p.title) p.title = t; p.dirty = true }
    if (l.done) {
      const v = l.done
      p.title = p.title || v.title || 'An explanation'
      p.versions.push({ body: v.body, code: v.code, shot: v.shot, parts: v.found.parts.map((x) => x.name ?? x), faults: v.found.faults.length, said: 'The explanation' })
      Object.assign(p, { now: 0, draft: null, says: v.says, told: 0, deeper: v.deeper })
    }
  }
  if (!p.versions.length) throw new Error('The connection broke off.')
  become(p, 'ready')
  io.news(p, `The page “${p.title}” that explains it is on the board.`, 'explained')
}

// ---------- everything else ----------
export function stop(p) {
  p.stop.abort()
  p.stop = new AbortController()
  p.waiting = []
  if (p.versions.length) { become(p, 'ready'); return }
  if (p.directions.filter((d) => d?.picture64).length && p.picked !== null) { p.picked = null; p.places = p.draft = null; become(p, 'pick'); return }
  p.failed = 'because you stopped it'
  p.why = 'You stopped it. The brief is kept.'
  become(p, 'stopped')
}
export function again(p) {
  Object.assign(p, { why: '', from: performance.now(), stop: new AbortController() })
  if (p.kind === 'explain') { p.state = 'explaining'; p.draft = ''; p.job = drawn(p, find(p.belongs), null).catch((e) => fail(p, e, 'while drawing it')) } else if (p.picked !== null && p.directions[p.picked]?.picture64) pick(p, p.picked)
  else repaint(p, '')
  io.changed()
}
/** What a page looks like while it is being written. */
export const drafted = (p) => icons(draft((p.draft ?? '').replace(/<!--[\s\S]*?-->/, '')), set)
export const keepable = () => ({
  look: LOOK,
  screens: pieces.flatMap((p) => p.versions.map((v, i) => ({ id: `${p.id}-${i + 1}`, title: p.title, body: v.body, places: p.kind === 'page' ? p.places : null }))),
  paintings: pieces.flatMap((p) => p.directions.flatMap((d, i) => (d?.picture64 ? [{ id: `${p.id}-painting-${i + 1}`, picture: d.picture64 }] : []))),
  pieces: pieces.map(({ id, kind, title, words, lines, directions, picked, versions, now, state, why, kept, belongs }) => ({ id, kind, title, words, lines, directions: directions.map(({ picture64: _, before: __, ...d }) => d), picked, state, why, kept, belongs, now, versions: versions.map(({ said, asked, kept, faults, seen }) => ({ said, asked, kept, faults, seen })) })),
})
