// The pieces on the board and the work on them: a brief, three paintings, a page that works, its changes, and pages that explain.
// Everything runs beside each other. Nothing here speaks: what happened is told to `io`, and Sophia decides how to say it.
import { ask, lines } from '/ui.js'
import { FACTS, LOOK, PRODUCT } from '/house.js'
import { given, readable } from '/brought.js'
import { changeParts } from '/parts.js'
import * as T from '/tell.js'

export const pieces = []
export const io = { changed() {}, news() {}, conversation: () => '', note() {}, known() {}, remembered: async () => {} }
export const recent = {} // of each kind, the piece they had in front of them last
let front = null
export const at = { view: 'room', get focus() { return front }, set focus(id) { front = id; const p = find(id); if (p) recent[p.kind] = p.key } } // what is looked at, and from where
export const find = (id) => pieces.find((p) => p.id === id) ?? null
export const focused = () => find(at.focus)
export const shown = (p) => p.versions[p.now] ?? null
export const NUMBER = ['no', 'one', 'two', 'three', 'four']
export const BUSY = { reading: 'its sources are being read first', brief: 'being set up', painting: 'being painted', explaining: 'being drawn', planning: 'its flow is being worked out', building: 'being built', testing: 'there already, and every way through it is being tried', working: 'being worked on by the specialist', packing: 'being put together' }
export const busy = (p) => p.state in BUSY || p.changing.length > 0
/** Where a piece is, in words that Sophia can use. */
export function stateOf(p) {
  if (p.state === 'stopped') return `stopped: ${p.why}`
  const names = p.directions.map((d, i) => `${i + 1} ${d.name}`).join(', ')
  const s = p.state === 'pick' ? (p.picked !== null ? `${p.directions.length === 1 ? 'one painted direction' : `${NUMBER[p.directions.length]} painted directions`}: ${names}; a prototype was made from ${p.picked + 1}` : p.directions.length === 1 ? `one painted direction: ${names}` : `${NUMBER[p.directions.length]} painted directions wait for a choice: ${names}`) : p.kind === 'proto' && p.versions.length ? `${p.lesson ? 'a lesson in 3D to try, beginning with a guess' : 'a prototype'}${wellOf(shown(p))}, version ${p.now + 1} of ${p.versions.length}${p.state === 'ready' ? '' : `; version ${p.versions.length + (p.versions.at(-1).fresh ? 0 : 1)} is ${BUSY[p.state]}`}${p.lost ? `; version ${p.versions.length + 1} could not be built (${p.lost.why}) and can be tried again` : ''}` : p.state === 'ready' ? (p.kind === 'explain' ? 'an explanation, on the board' : p.kind === 'report' ? 'a finished report' : p.kind === 'package' ? 'a package for a coding tool, ready to download; nothing was sent' : p.kind === 'picture' ? `the picture they chose${p.versions.length > 1 ? `, version ${p.now + 1} of ${p.versions.length}` : ''}` : `built and working${p.versions.length > 1 ? `, version ${p.now + 1} of ${p.versions.length}` : ''}`) : BUSY[p.state]
  return [s, p.changing.length && `being changed: ${p.changing.map((c) => `“${c.words}”`).join(', ')}`, p.kept && 'kept'].filter(Boolean).join('; ')
}
/** What is known about how well a version works. */
export const brokenIn = (v) => [...(v?.ways ?? []).filter((w) => !w.ok).map((w) => w.steps.find((s) => !s.ok)?.why ?? `“${w.name}” stops early`), v?.seen?.problem && !v.seen.ok && v.seen.hurts !== false && v.seen.problem].filter(Boolean)
const wellOf = (v) => (v.fresh ? '' : v.unchecked ? ', there to try but not checked' : brokenIn(v).length ? ', in which something does not work yet' : ' that works')
let count = 0
/** Every piece has a name of its own, whatever its letters look like. */
export function unique(title, p, more = '') {
  const taken = (t) => pieces.some((x) => x !== p && x.title.trim().toLowerCase() === t.trim().toLowerCase())
  let t = title.trim()
  if (taken(t) && more) t = `${t}, ${more}`
  for (let n = 2; taken(t); n++) t = `${title.trim()}${more ? `, ${more}` : ''} ${n}`
  return t
}
// ---------- what the project knows ----------
/** Decisions, plans and open questions come from the conversation, sources from what was read. Every step gets them. */
export const project = { goal: '', decisions: [], planned: [], open: [] }
export const known = [] // everything that was read: for what, the notes, and where
const learn = (p, r, question) => { known.push({ for: question ?? p?.title ?? '', p: p?.id ?? null, notes: r.notes, read: r.read }); io.known(p, r) }
/** The memory in words, for whoever makes the next thing. The newest notes come first, because they are what “these learnings” means. */
export function memo(most = 9000) {
  const explained = pieces.filter((p) => p.kind === 'explain' && T.know(p)?.words).slice(-4).reverse().map((p) => `“${p.title}” explained: ${T.know(p).words.slice(0, 1100)}`)
  const reports = pieces.filter((p) => p.kind === 'report' && p.text).slice(-2).map((p) => `The report “${p.title}” says: ${p.text.slice(0, 1200)}`)
  const chosen = pieces.filter((p) => p.picked !== null && p.directions[p.picked]).map((p) => `For “${p.title}” they chose “${p.directions[p.picked].name}”: ${p.directions[p.picked].idea}`)
  return [project.goal && `The goal: ${project.goal}`, project.decisions.length && `Decided by the person:\n${project.decisions.map((d) => `- ${d}`).join('\n')}`, chosen.join('\n'), project.planned.length && `Still to be looked at: ${project.planned.map((x) => x.title).join(', ')}`, project.open.length && `Open: ${project.open.join('; ')}`,
    ...known.slice(-5).reverse().map((k) => `Read in ${k.read.map((x) => x.title).slice(0, 6).join(', ') || 'nothing'}${k.for ? ` for “${String(k.for).slice(0, 80)}”` : ''}:\n${k.notes.slice(0, 1800)}`), ...reports, ...explained].filter(Boolean).join('\n\n').slice(0, most)
}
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
  if (p.lesson && p.of && find(p.belongs)) T.lesson(find(p.belongs), p.of) // the part is open again
  p.why = `${where}. ${e.message}`
  p.failed = where
  p.state = 'stopped'
  io.changed()
  io.news(p, `“${p.title || p.words}” stopped ${where}: ${e.message} It can be tried again; what was there is kept. Ask whether you should.`, 'failed')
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
export function make(words, { belongs = null, from = null, reads = null, count = 3 } = {}) {
  const p = piece({ words, count, belongs: belongs?.id ?? null, base: from !== null && belongs ? { name: belongs.directions[from].name, picture64: belongs.directions[from].picture64 } : null, reads, ...(reads && { state: 'reading', reading: 'Opening what is needed' }) })
  let named
  const title = new Promise((r) => { named = r })
  p.job = setUp(p, named).catch((e) => fail(p, e, 'while setting it up')).finally(() => named())
  return { p, title }
}
const likeOf = (p) => { if (p.base) return p.base.picture64; const b = find(p.belongs); if (!b) return null; if (b.kind === 'proto') return shown(b)?.shot ?? null; return b.kind === 'page' && b.picked !== null ? b.directions[b.picked].picture64 : null }
async function setUp(p, named) {
  const { signal } = p.stop
  const jobs = []
  if (p.reads && !p.notes) {
    const r = await study(p.words, { ...p.reads, signal, tell: (t) => { p.reading = t; io.changed() } })
    if (r) { Object.assign(p, { notes: r.notes, read: r.read }); learn(p, r, p.words.slice(0, 80)) }
    become(p, 'brief')
  }
  const g = given()
  const like = likeOf(p)
  for await (const l of lines('begin', { words: p.words, count: p.count, project: memo(5000), conversation: io.conversation(), on: pieces.filter((x) => x !== p && x.title).map((x) => `“${x.title}”, ${stateOf(x)}`), belongs: find(p.belongs)?.title, from: p.base?.name, notes: p.notes, like, pictures: g.pictures, facts: g.facts, house: g.house ? FACTS : null }, signal)) {
    if (l.error) throw new Error(l.error)
    if (l.title) { p.title = unique(l.title, p); named() }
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
  io.news(p, `${there.length === 1 ? 'The painted direction' : `The ${NUMBER[there.length]} painted directions`} for “${p.title}” ${there.length === 1 ? 'is' : 'are'} on the board: ${p.directions.map((d, i) => d.picture64 && `${i + 1}, “${d.name}”: ${d.idea}`).filter(Boolean).join(' ')} ${p.kind === 'picture' ? 'They can take it, or have something in it changed.' : 'Nothing is built yet. They can say what should be different, ask for more directions, or have a prototype built from one.'}${p.read?.length ? ` Really read for them: ${p.read.map((x) => x.title).join(', ')}.` : ''}`, 'pick')
}
/** New directions for the same brief, or for what was said about it. */
export function repaint(p, words, { reads = null, count = null } = {}) {
  p.stop.abort()
  if (count) p.count = count
  Object.assign(p, { stop: new AbortController(), words: words ? `${p.words}\nAbout the directions so far (${p.directions.map((d) => d.name).join(', ')}): ${words}. So make new ones.` : p.words, kept: false, lines: [], directions: [], next: [], picked: null, settled: false, last: null, ...(reads && { reads, notes: null, reading: 'Opening what is needed' }), state: reads ? 'reading' : 'brief', from: performance.now() })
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
  return prototype(p.words, { design: { p, n } })
}
/** Builds a prototype, or the next version of one. `before` is the prototype that is carried further, `design` the painting whose look it takes. */
export function prototype(words, { before = null, design = null, reads = null } = {}) {
  const p = before ?? piece({ kind: 'proto', words, state: 'planning' })
  if (before) { if (p.words !== words) p.words = `${p.words}\n${words}`.slice(-3000); at.focus = p.id }
  if (p.lesson && p.of && find(p.belongs)) T.lesson(find(p.belongs), p.of, p.id)
  const d = design && design.p.directions[design.n]
  Object.assign(p, { asked: words, from: performance.now(), stop: new AbortController(), flow: { states: [], learnings: [], controls: [] }, why: '', unread: false, ...(d && { design: { p: design.p.id, n: design.n, name: d.name }, belongs: design.p.id }) })
  p.reads = reads
  let named
  const title = new Promise((r) => { named = r })
  if (p.title) named()
  p.lost = null
  become(p, reads ? 'reading' : 'planning')
  const { signal } = p.stop
  p.job = building(p, words, named).catch((e) => {
    if (signal.aborted) return // it was stopped, and what was there is taken care of
    // A page that is written is never thrown away: it stays as a version that nobody has checked.
    if (keepLast(p, e.message)) return
    if (!p.versions.length) return fail(p, e, 'while building it')
    p.lost = { words, why: e.message, reads }
    become(p, 'ready')
    io.news(p, `Version ${p.versions.length + 1} of “${p.title}” could not be built: ${e.message} The version before stands there as it was. You can try it again at once; ask whether you should.`, 'failed')
    waiting(p)
  }).finally(() => named())
  return { p, title }
}
/** What was written stays, also when the check of it broke off. Says whether there was something to keep. */
function keepLast(p, why, quiet = false) {
  const v = p.versions.at(-1)
  if (!v?.fresh || !v.code) { if (v?.fresh) { p.versions.pop(); p.now = p.versions.length - 1 } return false }
  Object.assign(v, { fresh: false, unchecked: why, ways: v.ways ?? null, states: v.states ?? [] })
  p.now = p.versions.length - 1
  become(p, 'ready')
  if (!quiet) io.news(p, `“${p.title}”${p.versions.length > 1 ? `, version ${p.versions.length},` : ''} is there and can be tried, but the check of it did not finish: ${why} So nobody knows yet whether everything in it works. Offer to check it again.`, 'failed')
  waiting(p)
  return true
}
/** Takes over what the check has found. */
function checked(v, { ways, states, parts, seen, times, looks, unchecked = null, ...x }) {
  Object.assign(v, { body: x.body, code: x.code, shot: x.shot ?? v.shot ?? null, ways, states, parts, seen, looks, unchecked, faults: x.faults?.length ?? 0, times: times ?? v.times, fresh: false })
}
/** Checks a version again that was written but never checked to the end. Nothing is written anew unless something does not work. */
export function recheck(p) {
  const v = shown(p)
  if (!v?.code || p.state !== 'ready') return false
  Object.assign(p, { stop: new AbortController(), from: performance.now() })
  v.fresh = true
  become(p, 'testing')
  const { signal } = p.stop
  p.job = (async () => {
    for await (const l of lines('recheck', { wish: v.asked ?? p.words, plan: v.plan, code: v.code, places: v.places ?? null, cuts: v.cuts ?? null, look: LOOK }, signal)) {
      if (l.error) throw new Error(l.error)
      if (l.done) checked(v, l.done)
      if (l.learned) v.learned = l.learned
      if (l.seen) v.seen = l.seen
    }
    if (v.fresh) throw new Error('The connection broke off.')
    become(p, 'ready')
    io.news(p, `“${p.title}” was checked again, after ${since(p)} seconds. ${facts(p)}`, v.unchecked ? 'failed' : 'ready')
    waiting(p)
  })().catch((e) => { if (!signal.aborted) keepLast(p, e.message) })
  return true
}
/** Repairs what is known not to work, together with what the person says about it. */
export function repair(p, words) {
  const all = brokenIn(shown(p))
  return change(p, `Something does not work and has to be repaired at its cause.${all.length ? ` Known: ${all.join('; ')}.` : ''} The person said: “${words}”. Afterwards everything that looks as if it could be pressed does something, and from the last screen there is a way back to the start.`, { part: null, repair: true })
}
async function building(p, words, named) {
  const { signal } = p.stop
  if (p.reads) {
    const r = await study(words, { ...p.reads, signal, tell: (t) => { p.reading = t; io.changed() } })
    if (r) { learn(p, r, words.slice(0, 80)); p.read = [...(p.read ?? []), ...r.read] }
    p.reading = null
    become(p, 'planning')
  }
  await io.remembered()
  const g = given()
  const old = shown(p)
  const d = p.design && find(p.design.p)?.directions[p.design.n]
  const project = memo()
  const made = { design: p.design?.name ?? null, explained: pieces.filter((x) => x.kind === 'explain' && x.title).map((x) => x.title), read: [...new Set(known.flatMap((k) => k.read.map((x) => x.title)))] }
  // Which picture it was made from. As long as this is the same, its place and its things are kept.
  const from = d ? `${p.design.p} ${p.design.n} ${d.before?.length ?? 0}` : null
  let v = null
  for await (const l of lines('prototype', { wish: words, conversation: io.conversation(40), project, before: old && { ...old.plan, title: p.title, code: old.code, shot: old.shot, was: old.states ?? [], places: old.places ?? null, cuts: old.cuts ?? null, sameDesign: Boolean(from) && old.from === from }, painting: d?.picture64 ?? null, pictures: g.house ? g.pictures.filter((x) => x.house) : g.pictures, look: LOOK, house: g.house && !d && !p.lesson ? FACTS : null, product: PRODUCT, ...(p.lesson && { pictures: [], painting: null, lesson: p.teaches }) }, signal)) {
    if (l.error) throw new Error(l.error)
    if (l.title && !p.title) { p.title = unique(l.title, p, 'prototype'); named() }
    if (l.goal) p.flow.goal = l.goal
    if (l.state) p.flow.states[l.n] = l.state
    if (l.learning) p.flow.learnings[l.n] = l.learning
    if (l.works) p.flow.works = l.works
    if (l.control) p.flow.controls[l.n] = l.control
    if (l.plan) {
      p.flow = l.plan
      if (l.plan.round && !p.asked1) { p.asked1 = true; io.news(p, `The lesson “${p.title}” is being built. Its question can be asked already: “${l.plan.round.question}” The answers to choose from: ${l.plan.round.answers.map((a) => a.text).join(' / ')}.`, 'question') }
      if (p.versions.length && l.plan.changed.length) io.news(p, `The plan of the next version of “${p.title}” is settled. What will be new in it: ${l.plan.changed.join(' ')} It is being built now and cannot be seen yet; until then the version before stands there.`, 'planned')
    }
    if (l.places) Object.assign(p, { places: l.places, cuts: l.cuts ?? null })
    if (l.stage === 'writing') become(p, 'building')
    if (l.grown) p.grown = l.grown
    if (l.stage === 'looking') {
      v = { body: l.body, code: l.code, plan: p.flow, places: p.places, cuts: p.cuts, from, said: p.versions.length ? 'A new version' : 'The first version', asked: words, fresh: true, made, at: Date.now() }
      p.versions.push(v)
      p.now = p.versions.length - 1
      Object.assign(p, { model: null, operated: null, stage: null }) // what stood on the controls belongs to the version before
      become(p, 'testing')
      if (at.focus === p.id) io.news(p, `“${p.title}” can already be tried on the board. It is still being checked at this moment, so call it “there to try” and not finished.`, 'early')
    }
    if (l.done) {
      checked(v, l.done)
      v.said = p.versions.length > 1 ? (p.flow.changed?.[0] ?? 'A new version') : 'The first version'
      io.changed()
    }
    if (l.learned) v.learned = l.learned
    if (l.seen) v.seen = l.seen
  }
  if (!v || v.fresh) throw new Error('The connection broke off.')
  p.mark = null
  become(p, 'ready')
  // Who is in the middle of a lesson already is not told that it is there, unless something in it does not work.
  if (!(p.lesson && p.stage && p.stage !== 'ask' && !v.unchecked && !brokenIn(v).length)) io.news(p, `“${p.title}”${p.versions.length > 1 ? `, version ${p.versions.length},` : ''} is built and on the board, after ${since(p)} seconds. ${facts(p)}`, v.unchecked ? 'failed' : 'ready')
  waiting(p)
}
/** What is true about a prototype, from the checks. She may claim nothing else about it. */
export function facts(p, v = shown(p)) {
  if (!v?.plan) return ''
  const model = v.plan.works === 'model'
  const bad = (v.ways ?? []).filter((w) => !w.ok)
  const fault = v.seen?.problem && !v.seen.ok && v.seen.hurts !== false ? v.seen.problem : null
  const small = v.seen?.problem && !v.seen.ok && !fault ? v.seen.problem : null
  const now = p.model?.controls?.length ? p.model.controls : model ? v.plan.controls : v.plan.states[0]?.actions.map((a) => ({ name: a.label, kind: 'do' })) ?? []
  const sure = (v.learned ?? []).filter((l) => l.kept === 'yes')
  const not = (v.learned ?? []).filter((l) => l.kept && l.kept !== 'yes')
  return [p.lesson && p.stage && p.stage !== 'ask' ? `It is a lesson in 3D. They have answered its question already, so do not ask it again. The new case is ${p.stage === 'solved' ? 'solved' : `still open: ${v.plan.round?.goal}`}.` : p.lesson ? `It is a lesson to try, in 3D. It asks: “${v.plan.round?.question}” Then the person guesses, watches it happen, hears why, and gets one new case to solve: ${v.plan.round?.goal}` : '', model ? 'It is a small working model: everything in it is computed, and any order works, by hand or when they ask you.' : `It is a prototype with ${v.plan.states.length} states; what it does with the world outside is played out, not real. They can press it by hand or ask you to.`, `What can be operated in it right now, by its exact name: ${now.map((c) => `“${c.name}”${c.kind === 'do' ? '' : ` (${c.now ?? c.start}${c.unit ? ` ${c.unit}` : ''})`}`).join(', ') || 'nothing at the moment'}. Name no other button.`, design(p), !(p.versions.length > 1 && v.plan.changed?.length) ? '' : v.looks !== null && v.looks !== undefined && v.looks < 0.004 ? `Against the version before nothing looks different on the screen. Say so honestly, and that this was planned: ${v.plan.changed.join(' ')}` : `New against the version before: ${v.plan.changed.join(' ')}`, v.unchecked ? `The check of it did not finish (${v.unchecked}), so do not say that it works; offer to check it again.` : v.ways && (bad.length ? `A check found something that does not work yet: ${bad.map((w) => w.steps.find((s) => !s.ok)?.why ?? 'it stops early').join('; ')}. Say so in plain words, and offer to repair it.` : fault ? '' : 'Every way that was planned in it was tried and works.'), fault && `Known fault, found by the check: ${fault} Tell them, and offer to repair it. Do not say that everything works.`, v.changes?.length && `Changed since: ${v.changes.join('; ')}.`,
    small && `A small flaw in its looks is still in it; do not bring it up by yourself, only when they ask about its looks: ${small}`, sure.length && `Learnings that were checked and can be seen in it: ${sure.map((l) => `${l.learning} (${l.seen}${l.from === 'talk' ? '' : `; from ${l.from}`})`).join(' ')}`, not.length && `Not or only partly in it: ${not.map((l) => `${l.learning} (${l.where})`).join('; ')}. Say so if you speak of them.`].filter(Boolean).join(' ')
}

/** Which painting a prototype takes its look from, in words. */
const design = (p) => { const x = p.design && find(p.design.p); return x ? `It is made from the painted design “${p.design.name}” of “${x.title}”.` : '' }

// ---------- beside the board ----------
/** Long work of a specialist, in the background. It never takes the front. */
export function report(words, { about = null, uses = false } = {}) {
  const was = at.focus
  const p = piece({ kind: 'report', words, state: 'working', title: '', belongs: about?.id ?? null, reading: 'Handing it over', text: '', read: [] })
  if (was) at.focus = was
  p.job = (async () => {
    const { signal } = p.stop
    const notes = uses ? await study(words, { uses, depth: 'technical', signal, tell: (t) => { p.reading = t; io.changed() } }) : null
    if (notes) learn(p, notes, words.slice(0, 80))
    const v = about && shown(about)
    const r = await ask('report', { question: words, conversation: io.conversation(), project: memo(6000), material: [notes && `${notes.notes}\nRead in: ${notes.read.map((x) => x.title).join(', ')}`, about?.kind === 'proto' && facts(about)].filter(Boolean).join('\n\n'), shot: v?.shot ?? null }, { signal, tell: (t) => { p.reading = t; io.changed() } })
    Object.assign(p, { title: r.title, text: r.text, read: [...(notes?.read ?? []), ...r.read.filter((x) => x.url)], reading: null })
    become(p, 'ready')
    io.news(p, `The specialist has finished the report “${p.title}”, after ${since(p)} seconds. It says in short: ${r.text.replace(/\s+/g, ' ').slice(0, 700)} It rests on ${p.read.length} sources.`, 'report')
  })().catch((e) => { p.reading = null; p.title ||= 'A report'; fail(p, e, 'while the specialist worked') })
  return p
}
/** Puts together what a coding tool needs. Nothing is sent: the person sees it first and takes it along. */
export function pack(words, about) {
  const p = piece({ kind: 'package', words, state: 'packing', title: '', belongs: about?.id ?? null, about: about?.id ?? null })
  p.job = (async () => {
    await io.remembered()
    const v = about && shown(about)
    const design = about?.kind === 'proto' ? about.design && find(about.design.p) : about?.kind === 'page' ? about : null
    const n = about?.kind === 'proto' ? about.design?.n : design?.picked ?? design?.last ?? 0
    const sources = [...new Map([...known, ...pieces.filter((x) => x.kind === 'report')].flatMap((k) => k.read ?? []).map((x) => [x.title, x])).values()]
    const r = await ask('package', { wish: words, project: memo(), conversation: io.conversation(), checks: about?.kind === 'proto' ? facts(about) : null, memory: { decisions: project.decisions, open: project.open }, plan: v?.plan ?? null, learned: v?.learned ?? [], ways: v?.ways ?? [], states: v?.states ?? [], sources, read: sources.map((x) => x.title), body: v?.plan ? v.body : null, places: v?.places ?? null, cuts: v?.cuts ?? null, look: LOOK, designs: design?.directions[n]?.picture64 ? [{ name: design.directions[n].name, picture: design.directions[n].picture64 }] : [] }, { signal: p.stop.signal })
    Object.assign(p, { title: `Package: ${r.about.title}`, pack: { ...r.about, name: r.name, files: r.files, decisions: [...project.decisions], version: v ? about.now + 1 : null, of: about?.title ?? null, task: r.task } })
    become(p, 'ready')
    io.news(p, `The package for “${r.about.title}” is on the board, to be read and downloaded. Nothing was sent anywhere. It has ${project.decisions.length} decisions, ${r.about.checks.length} checks it has to pass, ${r.about.simulated.length} things that are only simulated so far, and these open questions: ${r.about.open.slice(0, 3).join(' ')}`, 'package')
  })().catch((e) => { p.title ||= 'A package'; fail(p, e, 'while preparing it') })
  return p
}

// ---------- changes ----------
/** A change in the person's words. On a painting it is painted, on a page it is made in the code. What cannot begin yet waits. */
export function change(p, words, { painting = null, part = p.mark?.name ?? null, repair = false } = {}) {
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
      p.versions.push({ ...v, picture64: d.picture64, shot: d.picture64, said: r.parts.join(', '), asked: words })
      p.now = p.versions.length - 1
      io.news(p, `“${p.title}”: ${looked(r, words)}`, 'painted')
    }, (e) => { if (!p.stop.signal.aborted) io.news(p, `The change to “${p.title}” did not work: ${e.message}`) }).finally(() => { p.spots = null; p.changing.splice(p.changing.indexOf(c), 1); io.changed() })
    return 'started'
  }
  p.waiting.push({ words, part, repair })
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
    for await (const l of lines('change', { words, asks: p.lines.map((x) => ({ text: x.text, from: [] })), code: old.code, look: LOOK, device: 'proto', facts: [], names: [], pages: [p.title], plan: old.plan, wish: p.words, notes: memo(5000), cuts: old.cuts ?? null, ...(old.places ? { places: old.places } : p.places && { paintings: Object.entries(p.places).map(([page, place]) => ({ page, place })) }) }, p.stop.signal)) {
      if (l.error) throw new Error(l.error)
      if (l.stage) { p.versions.push({ ...old, body: l.body, code: l.code, unchecked: null, said: l.did, asked: all.map((w) => w.words).join(' '), changes: [...(old.changes ?? []), l.did], fresh: true, at: Date.now() }); p.now = p.versions.length - 1; p.mark = null; io.changed() }
      if (l.done) done = l.done
    }
    if (!done) throw new Error('The connection broke off.')
    if (!done.body) io.news(p, `The change to “${p.title}” was not made. ${done.did}`)
    else {
      const v = p.versions.at(-1)
      Object.assign(v, { body: done.body, code: done.code, shot: done.shot, parts: done.found.parts.map((x) => x.name ?? x), faults: (done.faults ?? done.found.faults).length, kept: done.kept, fresh: false, looks: done.looks ?? null, unchecked: done.unchecked ?? null, ...(done.ways && { ways: done.ways, states: done.states }), ...(all.some((w) => w.repair) && done.kept?.[0]?.kept === 'yes' && { seen: { ...old.seen, ok: true, problem: null } }) })
      const broken = (done.ways ?? []).filter((w) => !w.ok && old.ways?.find((o) => o.name === w.name)?.ok)
      const k = done.kept?.[0]
      const nothing = done.looks !== null && done.looks !== undefined && done.looks < 0.0001
      const small = !nothing && done.looks !== null && done.looks !== undefined && done.looks < 0.0025
      io.news(p, `The change to “${p.title}” is on the board, after ${seconds(from)} seconds. What was changed: ${done.did} They asked: “${v.asked}”. ${nothing ? `But nothing looks different on the screen at rest${k?.kept === 'yes' ? `; the difference is in how it behaves: ${k.where} Say exactly that, and where they notice it.` : '. Do not call it done: say so honestly, and ask what they expected to see.'}` : !k ? '' : k.kept === 'yes' ? `The check confirms it: ${k.where}${small ? ' It is a small difference on the screen, so say exactly where to look.' : ''}` : `The check says ${k.kept === 'no' ? 'it is not there' : 'it is only partly there'}: ${k.where} Say so honestly.`}${broken.length ? ` And something that worked before does not work completely any more: ${broken.map((w) => w.steps.find((s) => !s.ok)?.why ?? 'it stops early').join('; ')}. Say so.` : ''}`, 'changed')
    }
  } catch (e) {
    if (!keepLast(p, e.message, p.stop.signal.aborted) && !p.stop.signal.aborted) io.news(p, `The change to “${p.title}” did not work, and the page is as it was: ${e.message} Offer to try it once more.`, 'failed')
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
/** What was explained elsewhere on the board, in short, so that a new topic can stand for itself. */
const elsewhere = (p) => pieces.filter((x) => x !== p && x.kind === 'explain' && T.know(x)?.words).slice(-3).map((x) => `“${x.title}”: ${T.know(x).words.slice(0, 500)}`).join('\n') || undefined
/** Everything that is known about what could be compared, the newest last. */
const everything = (but) => [...pieces.filter((x) => x !== but && x.kind === 'explain' && T.know(x)?.words).slice(-4).map((x) => `THE SUBJECT “${x.title}”, as it was explained:\n${T.know(x).words.slice(0, 2600)}${T.know(x).allNotes ? `\nWhat was read about it:\n${T.know(x).allNotes.slice(0, 4500)}` : ''}`),
  ...pieces.filter((x) => x.kind === 'proto' && !x.lesson && shown(x)).slice(-2).map((x) => `THE PROTOTYPE “${x.title}”: ${shown(x).plan.goal} ${shown(x).plan.rules || shown(x).plan.states.map((s) => `${s.name}: ${s.sees}`).join(' ')}`.slice(0, 2200))].join('\n\n')
/** Two or more things of the project next to each other, on a page of its own. */
export function compare(words, { depth = 'everyday', reads = null } = {}) {
  const p = piece({ kind: 'explain', words, state: 'explaining', compares: true, belongs: null, depth, reads, read: [] })
  p.about = null
  written(p, T.open(p, words, depth), words)
  return p
}
/** A small 3D model with a question, a guess, the reason and a new case. `topic` is the explanation it belongs to, `part` its place in the program. */
export function lesson(words, { topic = null, part = null, reads = null } = {}) {
  const k = topic && T.know(topic)
  const p = piece({ kind: 'proto', lesson: true, words, state: 'planning', title: part ? unique(part.title, null, 'to try') : '', belongs: topic?.id ?? null, of: part?.title ?? null, teaches: { subject: topic?.title ?? null, part, told: k?.words ?? '', notes: k?.allNotes || memo(5000) } })
  if (topic && part) T.lesson(topic, part.title, p.id)
  const made = prototype(words, { before: p, reads })
  return made
}
/** The program of an explanation takes in what was brought into it. Returns what is different, and the part that is wanted now. */
export async function program(p, words) {
  const k = T.know(p)
  const r = await ask('program', { latest: words, conversation: io.conversation(), title: p.title || p.words.slice(0, 80), parts: k.parts, told: k.words.slice(0, 2500), notes: k.allNotes.slice(0, 5000) })
  T.program(p, r.parts, r.said)
  io.note(`The program of “${p.title}”: ${r.parts.map((x) => `${x.title}${x.is === 'kept' ? '' : ` (${x.is})`}`).join(', ')}${r.now ? `; now “${r.now}”` : ''}`)
  const left = T.know(p).left
  return { said: r.said, part: r.now ? left.find((x) => x.title.toLowerCase() === r.now.toLowerCase()) ?? { title: r.now, about: words } : null, left }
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
      const older = T.know(p)?.allNotes ?? ''
      const r = await study(words, { ...reads, depth: p.depth, before: older.slice(0, 1200), signal, tell })
      if (r) { p.read = [...p.read, ...r.read.filter((x) => !p.read.some((y) => y.title === x.title))]; T.readFor(id, [r.notes, older].filter(Boolean).join('\n\n').slice(0, 16000), r.read) } else if (reads.uses) p.unread = true
      p.notes = r?.notes ?? p.notes
      if (r) learn(p, r, words.slice(0, 80))
    }
    p.reading = null
    if (p.compares && !T.know(p)?.pages.some((x) => x.code)) { const mine = T.know(p)?.allNotes; T.readFor(id, [mine, everything(p)].filter(Boolean).join('\n\n').slice(0, 18000), p.read) }
    T.status(id, 'Writing the page')
    const b = find(p.about)
    const seen = b && (shown(b)?.shot ?? b.directions[b.picked ?? b.last ?? 0]?.picture64)
    await T.fill(id, words, { depth: p.depth, kind: p.compares ? 'Comparison' : undefined, elsewhere: p.compares ? undefined : elsewhere(p), signal, room: [b && `“${b.title}” (${stateOf(b)})${b.lines.length ? `, its brief: ${b.lines.map((l) => l.text).join('; ')}` : ''}${b.kind === 'proto' ? `. ${facts(b)}` : ''}. The picture shows it as it is now. What the page says about it has to fit what can be seen there.`, project.decisions.length && `Decided so far: ${project.decisions.join('; ')}`].filter(Boolean).join('\n') || undefined, picture: seen ? `data:image/jpeg;base64,${seen}` : undefined })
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
  if (p.versions.length) { if (!keepLast(p, 'it was stopped', true)) become(p, 'ready'); return }
  if (p.directions.some((d) => d?.picture64)) { p.directions = p.directions.filter((d) => d?.picture64); become(p, 'pick'); return }
  p.failed = 'because you stopped it'
  p.why = 'You stopped it. The brief is kept.'
  become(p, 'stopped')
}
export function again(p) {
  if (p.kind === 'proto' && p.versions.length) { if (p.lost) prototype(p.lost.words, { before: p, reads: p.lost.reads, design: p.design && find(p.design.p) ? { p: find(p.design.p), n: p.design.n } : null }); else recheck(p); return }
  Object.assign(p, { why: '', from: performance.now(), stop: new AbortController() })
  if (p.kind === 'explain') { p.state = 'explaining'; written(p, T.open(p, p.words, p.depth), p.words) } else if (p.kind === 'proto') prototype(p.asked, { before: p, reads: p.reads, design: p.design && find(p.design.p) ? { p: find(p.design.p), n: p.design.n } : null })
  else if (['report', 'package'].includes(p.kind)) { const f = p.kind === 'report' ? report(p.words, { about: find(p.belongs) }) : pack(p.words, find(p.about)); pieces.splice(pieces.indexOf(p), 1); at.focus = f.id }
  else repaint(p, '')
  io.changed()
}
const plain = ({ stop: _, job: __, draft: ___, model: ____, ...p }) => ({ ...p, directions: p.directions.map((d) => d && { ...d, busy: false, spots: null, laying: undefined }), changing: [], waiting: [], running: false })
/** Everything that is needed to have the project there again. */
export const snapshot = () => ({ count, focus: at.focus, project, known, pieces: pieces.map((p) => ({ ...plain(p), ...(p.kind === 'explain' && { pages: T.save(p) }) })) })
export function restore(s) {
  count = s.count
  Object.assign(project, s.project)
  known.push(...s.known)
  for (const x of s.pieces) {
    const { pages, ...p } = x
    p.versions = p.versions.filter((v) => !v.fresh || v.code).map((v) => (v.fresh ? { ...v, fresh: false, unchecked: 'the page was closed meanwhile' } : v))
    p.now = Math.min(p.now, p.versions.length - 1)
    Object.assign(p, { stop: new AbortController(), from: performance.now(), reading: null, directions: p.directions.filter((d) => d && (d.picture64 || p.state === 'stopped')) })
    if (p.state in BUSY) p.state = p.versions.length || (p.kind === 'explain' && pages?.pages.length) ? 'ready' : p.directions.length ? 'pick' : 'stopped'
    if (p.state === 'stopped') p.why ||= 'The page was closed while this was being made.'
    pieces.push(p)
    if (p.kind === 'explain' && pages) T.restore(p, pages)
  }
  at.focus = find(s.focus)?.id ?? pieces.at(-1)?.id ?? null
  io.changed()
}
export const keepable = () => ({
  look: LOOK, project, known,
  screens: pieces.flatMap((p) => p.versions.filter((v) => v.body).map((v, i) => ({ id: `${p.id}-${i + 1}`, title: p.title, body: v.body, places: v.places ?? null, cuts: v.cuts ?? null }))),
  paintings: pieces.flatMap((p) => p.directions.flatMap((d, i) => (d?.picture64 ? [{ id: `${p.id}-painting-${i + 1}`, picture: d.picture64 }] : [])).concat(p.versions.flatMap((v, i) => (v.picture64 ? [{ id: `${p.id}-picture-${i + 1}`, picture: v.picture64 }] : [])))),
  pieces: pieces.map(({ id, kind, title, words, lines, directions, picked, versions, now, state, why, kept, belongs, notes, read, text, pack }) => ({ id, kind, notes, read, text, pack, ...(kind === 'explain' && { pages: T.know({ id })?.pages }), title, words, lines, directions: directions.map(({ picture64: _, before: __, laying: ___, ...d }) => d), picked, state, why, kept, belongs, now, versions: versions.map(({ said, asked, kept, faults, seen, plan, ways, learned, times, unchecked }) => ({ said, asked, kept, faults, seen, plan, ways, learned, times, unchecked })) })),
})
