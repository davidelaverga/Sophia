// The room and its board: what stands where, from how close, and what can be pressed. The work itself is in pieces.js, Sophia in mind.js.
import { frame, is3d } from '/kit.mjs'
import * as B from '/brought.js'
import { calling, talking } from '/call.js'
import { LOOK } from '/house.js'
import * as M from '/mind.js'
import { flow, pack, report } from '/paper.js'
import * as P from '/pieces.js'
import * as T from '/tell.js'
import { $, ask, el, fill, fontAt, fonts, icon, jpeg, plural, stage, useFonts } from '/ui.js'

useFonts('Geist')
document.querySelectorAll('[data-ui]').forEach((s) => s.replaceWith(icon(s.dataset.ui)))
const { at, pieces } = P

// ---------- the place ----------
const PLACES = { office: { src: '/house/office.jpg', board: [137, 90, 1397, 637], frame: '#6b3a20' }, clear: { src: '/house/clear.jpg', board: [135, 84, 1400, 633], frame: '#c9c8d2' } }
let room = 'office'
const W = 1180 // the board in its own measure; the room makes it larger or smaller
const H = 512
function fit() {
  const { innerWidth: w, innerHeight: h } = window
  const k = Math.max(w / 1536, h / 960)
  const left = (w - 1536 * k) / 2
  const [x0, y0, x1, y1] = PLACES[room].board
  const scene = $('#place')
  Object.assign(scene.style, { width: `${1536 * k}px`, height: `${960 * k}px`, left: `${left}px` })
  const s = Math.min(((x1 - x0) * k) / W, ((y1 - y0) * k) / H)
  Object.assign($('#board').style, { transform: `translate(${left + x0 * k + ((x1 - x0) * k - W * s) / 2}px, ${y0 * k + ((y1 - y0) * k - H * s) / 2}px) scale(${s})` })
  document.body.style.setProperty('--orb-x', `${Math.min(w - 74, left + x1 * k + 40)}px`)
  document.body.style.setProperty('--orb-y', `${y0 * k + (y1 - y0) * k * 0.3}px`)
}
addEventListener('resize', () => { fit(); draw() })
function setRoom(r) { room = r; document.body.dataset.room = r; $('#place').src = PLACES[r].src; document.body.style.setProperty('--frame', PLACES[r].frame); fit(); draw() }
function setView(v) {
  at.view = v
  document.body.dataset.view = v
  $('#wall').hidden = v !== 'wall'
  $('#alone').hidden = v !== 'open'
  const f = P.focused()
  if (f && v !== 'open') marking(f, false)
  if (v === 'open' && f) f.seen = true
  if (v === 'wall') queueMicrotask(() => { draw(); overview() })
  draw()
}
M.io.view = setView
document.querySelectorAll('#bar [data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)))
document.querySelectorAll('#bar [data-room]').forEach((b) => b.addEventListener('click', () => setRoom(b.dataset.room)))

// ---------- drawing only what changed ----------
function slot(e, key, build) { if (e.key === key) return; e.key = key; fill(e, build()) }
let asked = false
function draw() { if (asked) return; asked = true; requestAnimationFrame(() => { asked = false; now() }) }
P.io.changed = draw
B.io.changed = draw
setInterval(() => { if (pieces.some(P.busy)) { draw() } }, 400)
function now() {
  document.querySelectorAll('#bar [data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === (at.view))))
  document.querySelectorAll('#bar [data-room]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.room === room)))
  drawBoard()
  if (at.view === 'wall') drawWall()
  if (at.view === 'open') drawAlone()
  drawOrb()
  const f = P.focused()
  $('#words').placeholder = f?.mark ? `What should change in “${f.mark.name}”?` : pieces.length ? 'Or write to Sophia' : 'Or write to Sophia, for example: a new sign-in page'
}

// ---------- live screens ----------
const stages = new Map()
let parts3d = null // the parts for lessons in 3D, loaded when the first one is shown
const load3d = () => (parts3d ??= fetch('/kit3d.js').then((r) => r.text()))
/** The screen of a piece in one of the places it can stand. It is only loaded again when there is something new in it. */
function live(where, p, n = p.now) {
  if (p.kind === 'picture') return shownPicture(p, n)
  const k = `${where} ${p.id}`
  if (!stages.has(k)) { const s = stage('computer', { width: 1280, height: 800 }); stages.set(k, { ...s, p, where, sig: '' }) }
  const s = stages.get(k)
  const v = p.versions[n]
  const sig = `${n} ${v?.body.length} ${v?.at}`
  if (s.sig !== sig && v) {
    s.sig = sig
    if (n === p.now) p.model = null
    if (n === p.now && p.model === null) p.stage = null
    const show = (parts3d) => s.show(frame({ look: LOOK, body: v.body, fonts, at: fontAt, from: location.origin, title: p.title, places: v.places, cuts: v.cuts, parts3d }))
    ;(is3d(v.body) ? load3d().then(show) : show()).then(() => { if (p.marking) s.post({ marks: true }) })
  }
  return s.box
}
/** A chosen picture. The places where something is being painted again are marked in it. */
const shownPicture = (p, n = p.now) => el('div', { class: 'stage picture' }, el('img', { src: jpeg(p.versions[n].picture64), alt: p.title }), spots(p.spots))
const spots = (all) => (all ?? []).map((s) => el('i', { class: 'spot', style: { left: `${s.x0 * 100}%`, top: `${s.y0 * 100}%`, width: `${(s.x1 - s.x0) * 100}%`, height: `${(s.y1 - s.y0) * 100}%` } }, el('b', null, s.part)))
function marking(p, on) {
  if (!p || p.marking === on) return
  p.marking = on
  if (!on) p.mark = null
  for (const s of stages.values()) if (s.p === p) s.post({ marks: on })
  if (on) { p.compare = false; $('#words').focus() }
  draw()
}
/** The screen of a prototype that is really in front of them now. */
const inFront = (p) => [...stages.values()].find((s) => s.p === p && s.where === at.view && s.box.isConnected && s.box.offsetWidth > 0)
const used = new Map() // what Sophia is operating, until the page says what came of it
let uses = 0
/** Sophia operates a prototype: one thing after the other, where they can see it. Says what is so afterwards. */
M.io.use = async (p, steps) => {
  p.flowing = false
  p.compare = false
  marking(p, false)
  draw()
  for (let i = 0; i < 60 && !(inFront(p) && p.model); i++) await new Promise((r) => setTimeout(r, 100))
  const s = inFront(p)
  if (!s) throw new Error('the prototype did not come to the front')
  const id = ++uses
  return new Promise((done, fail) => {
    const late = setTimeout(() => { used.delete(id); fail(new Error('the prototype does not answer')) }, 24000 * steps.length)
    used.set(id, (all) => { clearTimeout(late); used.delete(id); done(all) })
    s.post({ use: { id, steps } })
  })
}
/** Answers the question of a lesson, where they can see it. Says how it ended. */
M.io.round = async (p, what) => {
  Object.assign(p, { flowing: false, compare: false })
  marking(p, false)
  draw()
  for (let i = 0; i < 100 && !(inFront(p) && p.model?.round); i++) await new Promise((r) => setTimeout(r, 100))
  const s = inFront(p)
  if (!s) throw new Error('the lesson did not come to the front')
  const id = ++uses
  const all = await new Promise((done, fail) => {
    const late = setTimeout(() => { used.delete(id); fail(new Error('the lesson does not answer')) }, 24000)
    used.set(id, (all) => { clearTimeout(late); used.delete(id); done(all) })
    s.post({ round: { id, ...what } })
  })
  return all.at(-1) ?? { ok: false, why: 'the lesson does not answer' }
}
/** Puts a prototype back to how it opens. */
M.io.fresh = async (p) => { const s = inFront(p); if (s) { s.sig = ''; draw() } }
addEventListener('message', (e) => {
  if (e.data?.studio !== 1) return
  const s = [...stages.values()].find((x) => x.is(e.source))
  if (!s) return
  if (e.data.used) { const all = Array.isArray(e.data.done) ? e.data.done : []; const m = all.at(-1); if (m?.controls) s.p.model = { controls: m.controls, state: m.state, round: m.round ?? s.p.model?.round }; if (m?.round) stageOf(s.p); return used.get(e.data.used)?.(all) }
  if (e.data.model) { if (s === inFront(s.p)) { s.p.model = e.data.model; if (e.data.model.round) stageOf(s.p); M.inform() } return }
  if (e.data.key === 'Escape') back()
  else if ('state' in e.data) { s.p.standing = String(e.data.state).slice(0, 60); M.inform() }
  else if ('mark' in e.data && s.p.marking) { s.p.mark = e.data.mark ? { name: String(e.data.mark).slice(0, 60), rect: e.data.rect?.map(Number) } : null; $('#words').focus(); draw() }
})
/** Tells Sophia when the round of a lesson has gone on. */
function stageOf(p) { const now = p.model.round.stage; const was = p.stage; p.stage = now; if (was !== now) { M.rounded(p, was, now); draw() } }
/** Before and now on top of each other, with a line to pull. */
function compared(where, p) {
  const box = el('div', { class: 'compare' }, live(`${where} before`, p, p.now - 1), live(`${where} now`, p, p.now), el('span', { class: 'was' }, 'Before'), el('span', { class: 'is' }, 'Now'), el('i'))
  const set = (v) => box.style.setProperty('--at', `${v}%`)
  box.append(el('input', { type: 'range', min: 0, max: 100, value: '50', 'aria-label': 'Before and now', oninput: (e) => set(e.target.value) }))
  set(50)
  return box
}
M.io.compare = (p, on) => { p.compare = on && p.now > 0; marking(p, false); draw() }

// ---------- parts that the room, the wall and the large view share ----------
const button = (words, on, more = {}) => el('button', { type: 'button', class: 'pill', ...more, onclick: on }, words)
const STEPS = { page: ['Brief', 'Paint', 'Look'], picture: ['Brief', 'Paint', 'Ready'], explain: ['Read', 'Explain', 'Ready'], proto: ['Plan', 'Build', 'Try', 'Ready'], report: ['Hand over', 'Research', 'Ready'], package: ['Prepare', 'Ready'] }
const STEP = { reading: 0, brief: 0, painting: 1, pick: 2, planning: 0, building: 1, testing: 2, working: 1, packing: 0, ready: 4 }
function steps(p) {
  const names = STEPS[p.kind]
  const n = p.kind === 'explain' ? (p.state === 'ready' ? 2 : p.reading ? 0 : 1) : p.state === 'stopped' ? (p.directions.length ? 1 : 0) : STEP[p.state]
  return el('ol', { class: 'steps' }, names.map((w, i) => el('li', { 'data-is': i < n || p.state === 'ready' ? 'done' : i === n ? (P.busy(p) ? 'busy' : p.state === 'stopped' ? 'stopped' : 'here') : '' }, w)))
}
function status(p) {
  const s = P.since(p)
  if (p.changing.length) { const c = Math.round((performance.now() - (p.changedAt ?? performance.now())) / 1000); return ['busy', p.state === 'pick' ? 'Sophia paints your change' : `Sophia is changing it${c > 0 ? `, ${c} s` : ''}`, `“${p.changing.map((c) => c.words).join(', ')}”`] }
  const more = p.waiting.length ? `Then: “${p.waiting.map((w) => w.words).join(', ')}”` : 'Go on with something else: it goes on without you'
  if (p.lesson && !p.versions.length && ['planning', 'building'].includes(p.state)) return ['busy', p.state === 'planning' ? `Sophia thinks up the lesson, ${s} s` : `Sophia builds it in 3D, ${s} s`, p.guess === undefined ? 'You can guess already' : 'Your guess is noted']
  const n = p.kind === 'proto' && p.versions.length ? ` version ${p.versions.length + (p.versions.at(-1).fresh ? 0 : 1)}` : ''
  const many = p.directions.length || p.count
  return { reading: ['busy', p.reading ?? 'Sophia reads up on it', `Before anything is made, ${s} s`], brief: ['busy', `Sophia is setting it up, ${s} s`, more], painting: ['busy', `Sophia is painting ${many === 1 ? 'one direction' : `${P.NUMBER[many]} directions`}, ${s} s`, more], pick: ['ask', p.settled || p.picked !== null || many === 1 ? (many === 1 ? 'One direction' : `${P.NUMBER[many][0].toUpperCase()}${P.NUMBER[many].slice(1)} directions`) : 'Which one do you like?', p.kind === 'picture' ? 'Open one to mark a part and change it.' : 'Say what should be different, or let Sophia build a prototype from one.'],
    planning: ['busy', `Sophia works out the plan of${n || ' the prototype'}, ${s} s`, more], building: ['busy', `Sophia is building${n || ' the prototype'}, ${s} s`, n ? 'You still see the version before' : 'This is its plan. The page you can use takes its place.'], testing: ['busy', `You can try it. Sophia tries it too, ${s} s`, more],
    working: ['busy', p.reading ?? `The specialist is working, ${s} s`, `In the background, ${s} s. A stand-in does this here.`], packing: ['busy', `Sophia puts the package together, ${s} s`, 'Nothing is sent'],
    explaining: ['busy', p.reading ?? `Sophia is writing it, ${s} s`, p.reading ? `Before she explains, ${s} s` : more], stopped: ['bad', `It stopped ${p.failed ?? ''}`, p.why],
    ready: ['good', p.versions.length > 1 ? `Version ${p.now + 1}: ${p.versions[p.now].said}` : p.kind === 'explain' ? (T.telling() ? 'Sophia explains' : 'It stays here') : p.kind === 'package' ? 'Ready to download' : p.took >= 90 ? `Ready after ${Math.floor(p.took / 60)} min${p.took % 60 ? ` ${p.took % 60} s` : ''}` : p.took ? `Ready after ${p.took} s` : 'Ready', missing(p)] }[p.state]
}
function missing(p) {
  if (p.kind === 'explain') return p.read?.length ? `Read for it: ${p.read.map((x) => x.title.split('/').pop()).slice(0, 4).join(', ')}` : 'From general knowledge. Nothing was read for it.'
  if (p.kind === 'report') return `${plural(p.read.length, 'source')}. Written by a stand-in for the specialist.`
  if (p.kind === 'package') return 'Nothing was sent. You take it along yourself.'
  const v = P.shown(p)
  if (p.kind !== 'proto') return 'It stays here.'
  if (p.lost) return `Version ${p.versions.length + 1} could not be built: ${p.lost.why}`
  if (v?.unchecked) return `You can try it, but its check did not finish: ${v.unchecked}`
  if (!v?.ways) return 'It stays here.'
  if (P.brokenIn(v).length) return `Something does not work yet: ${P.brokenIn(v)[0]}`
  if (p.lesson) return { ask: 'What do you think? Press an answer or say it', watch: 'Watch what happens', why: 'Now the new case is yours', try: 'Now the new case is yours', solved: 'Solved. Everything can still be tried' }[p.stage] ?? 'Say it or do it yourself'
  if (v.plan?.works === 'model') { const c = (p.model?.controls ?? v.plan.controls).map((x) => x.name); return `Say it or do it yourself: ${c.slice(0, 4).join(', ')}${v.ways.some((w) => !w.ok) ? '. Not everything in it works yet' : ''}` }
  const good = v.ways.filter((w) => w.ok).length
  const not = (v.learned ?? []).filter((l) => l.kept && l.kept !== 'yes').length
  return `${good === v.ways.length ? good === 1 ? 'The way through it works' : `All ${P.NUMBER[good] ?? good} ways through it work` : `${good} of ${v.ways.length} ways through it work completely`}${not ? `. ${not} of ${v.learned.length} points ${not === 1 ? 'is' : 'are'} not fully there, see “Flow”` : ''}`
}
/** Every version there is: ready, not checked, being built, or failed. None of them disappears. */
function versions(p) {
  const making = p.kind === 'proto' && p.versions.length > 0 && !p.changing.length && ['reading', 'planning', 'building'].includes(p.state)
  if (p.versions.length < 2 && !making && !p.lost) return false
  const is = (v) => (v.fresh ? 'busy' : v.unchecked ? 'open' : p.kind === 'proto' && P.brokenIn(v).length ? 'bad' : '')
  const words = { busy: ', being checked', open: ', not checked', bad: ', something does not work yet' }
  return el('div', { class: 'versions', role: 'group', 'aria-label': 'Versions' }, 'Versions',
    p.versions.map((v, i) => el('button', { type: 'button', title: `${v.said}${words[is(v)] ?? ''}`, 'data-is': is(v), 'aria-label': `Version ${i + 1}${words[is(v)] ?? ''}`, 'aria-pressed': String(i === p.now), onclick: () => { p.compare = false; P.goTo(p, i) } }, String(i + 1))),
    making && el('span', { class: 'coming' }, `${p.versions.length + 1} is being built`),
    p.lost && el('button', { type: 'button', class: 'lost', title: p.lost.why, onclick: () => again(p) }, `${p.versions.length + 1} failed. Try again`))
}
const verKey = (p) => p.versions.map((v) => `${v.fresh} ${v.unchecked} ${v.ways?.length} ${v.seen?.ok}`).join() + p.state + Boolean(p.lost)
/** What failed or was never checked is taken up again. */
function again(p) { const was = p.lost ? `You are trying again to build version ${p.versions.length + 1} of “${p.title}”.` : p.versions.length ? `You are checking “${p.title}” again.` : `You are trying again to make “${p.title || p.words.slice(0, 60)}”.`; P.again(p); M.pressed(was, p) }
function actions(p, where) {
  const large = where === 'open'
  if (p.state === 'stopped') return [button('Try again', () => again(p), { class: 'pill dark' })]
  if (p.state === 'pick') return [p.directions.length === 1 && p.kind === 'page' && button('Build a prototype from it', () => pickIt(p, 0), { class: 'pill dark' }), button(p.directions.length === 1 ? 'More directions' : 'Other directions', () => { P.repaint(p, '', { count: Math.max(3, p.directions.length) }); M.pressed(`New directions for “${p.title}” are being painted.`, p) })]
  if (p.state !== 'ready') return [button('Stop', () => P.stop(p))]
  if (p.marking) return [button('Done', () => marking(p, false), { class: 'pill dark' })]
  if (p.kind === 'explain') return [T.telling() && at.focus === p.id ? button('Pause', () => { T.hold(); draw() }) : T.where(p) ? button('Go on', () => M.went(p), { class: 'pill dark' }) : button('Tell me again', () => { M.went(p); T.retell(p) }, { class: 'pill dark' }), !large && button('Open it', () => { at.focus = p.id; setView('open') })]
  if (p.kind === 'picture') return [button('Change a part', () => openPicture(p), { class: 'pill dark' }), p.now > 0 && button('Take it back', () => P.goTo(p, p.now - 1)), !p.kept && button('Keep it', () => { p.kept = true; M.save(); draw() })]
  if (p.kind === 'report') return [!large && button('Open it', () => { at.focus = p.id; setView('open') }, { class: 'pill dark' }), button('Copy the text', () => copy(`# ${p.title}\n\n${p.text}\n\nRead for it:\n${p.read.map((x) => `- ${x.title}${x.url ? ` ${x.url}` : ''}`).join('\n')}`))]
  if (p.kind === 'package') return [el('a', { class: 'pill dark', href: `/packages/${p.pack.name}.zip`, download: `${p.pack.name}.zip` }, 'Download the folder'), button('Copy the task', () => copy(p.pack.task)), !large && button('Open it', () => { at.focus = p.id; setView('open') })]
  const v = P.shown(p)
  const fix = p.kind === 'proto' && (v?.unchecked ? button('Check it again', () => again(p), { class: 'pill dark' }) : P.brokenIn(v).length > 0 && button('Repair it', () => { P.repair(p, 'Please repair this.'); M.pressed(`You are repairing “${p.title}”: ${P.brokenIn(v).join('; ')}.`, p) }, { class: 'pill dark' }))
  const restart = large && !p.flowing && button('Start again', () => { M.io.fresh(p); M.pressedQuiet(`They put “${p.title}” back to its beginning.`) })
  if (p.lesson) return [!large && button('Open it', () => M.went(p), { class: 'pill dark' }), fix, restart, large && p.stage === 'ask' && button('Just show me', () => { const r = M.showHow(p); return r }), button('Ask for a change', () => { at.focus = p.id; p.flowing = false; marking(p, true) }), button(p.flowing ? 'The lesson' : 'How it is made', () => { p.flowing = !p.flowing; p.compare = false; draw() })]
  return [!large && button('Open it', () => { at.focus = p.id; setView('open') }, { class: 'pill dark' }), fix, restart, large && !p.flowing && button('Show me how it works', () => M.showHow(p)), button('Ask for a change', () => { at.focus = p.id; p.flowing = false; marking(p, true) }), p.now > 0 && button(p.compare ? 'Only now' : 'Before and now', () => { p.flowing = false; M.io.compare(p, !p.compare) }), button(p.flowing ? 'The page' : P.shown(p)?.plan?.works === 'model' ? 'How it is made' : 'Flow', () => { p.flowing = !p.flowing; p.compare = false; draw() }), large && button('Prepare for building', () => { at.focus = p.id; M.type('Prepare the package for building this prototype.') }, { class: 'pill violet' })]
}
const copy = (t) => navigator.clipboard.writeText(t).then(() => M.io.say('Copied.'), () => M.io.say('This browser did not allow copying.'))
function pickIt(p, n) { closePainting(); const made = M.choose(p, n); if (made) M.chose(p, n, made) }
const face = (d) => `${d?.name} ${d?.picture64?.length} ${d?.error} ${d?.busy} ${d?.spots?.length}`
const places = (p) => Array.from({ length: Math.max(p.directions.length, ['pick', 'stopped', 'ready'].includes(p.state) ? 0 : p.count ?? 3) }, (_, i) => i)
function paintings(p) {
  return places(p).map((n) => {
    const d = p.directions[n]
    return el('figure', { 'data-is': d?.busy ? 'busy' : d?.error ? 'bad' : '' },
      el('button', { type: 'button', class: 'canvas', disabled: !d?.picture64, 'aria-label': d ? `See “${d.name}” large` : 'Not there yet', onclick: () => openPainting(p, n) }, d?.picture64 ? [el('img', { src: jpeg(d.picture64), alt: '' }), spots(d.spots)] : el('span', null, d?.error ? `It did not arrive: ${d.error}` : d ? 'is being painted' : '')),
      el('figcaption', null, el('b', { class: 'n' }, String(n + 1)), el('div', null, el('b', null, d?.name ?? ''), d?.picture64 && el('span', { class: 'kind' }, 'Picture'), el('small', null, d?.idea ?? '')), d?.picture64 && (p.directions.length > 1 || p.kind === 'picture') && button(p.kind === 'picture' ? 'Take this one' : p.picked === n ? 'Build it again' : 'Build a prototype', () => pickIt(p, n))))
  })
}
let editing = null
function brief(p, open) {
  const line = (l, i) => editing === `${p.id} ${i}` ? el('input', { value: l.text, 'aria-label': 'Change this line', onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = l.text; e.target.blur() } }, onblur: (e) => { editing = null; const t = e.target.value.trim(); if (t) p.lines[i] = { text: t, from: t === l.text ? l.from : 'person' }; else p.lines.splice(i, 1); draw() } })
    : el('button', { type: 'button', disabled: !open, title: l.from === 'sophia' ? 'Added by Sophia. Press to change it.' : 'Press to change it.', onclick: () => { editing = `${p.id} ${i}`; draw(); setTimeout(() => $('.brief input')?.focus(), 60) } }, l.text, l.from === 'sophia' && el('small', null, 'Sophia’s idea'))
  return el('ul', { class: 'brief' }, p.lines.map((l, i) => el('li', null, line(l, i))), open && p.lines.length > 0 && el('li', null, el('button', { type: 'button', class: 'add', onclick: () => { p.lines.push({ text: '', from: 'person' }); editing = `${p.id} ${p.lines.length - 1}`; draw(); setTimeout(() => $('.brief input')?.focus(), 60) } }, 'Add a line')))
}
const briefKey = (p) => JSON.stringify([p.lines, editing])
const choosing = (p) => ['page', 'picture'].includes(p.kind) && (['painting', 'pick'].includes(p.state) || (p.state === 'stopped' && !p.versions.length && p.directions.length > 0))

// ---------- the board in the room ----------
const board = $('#board')
const side = el('div', { class: 'side' })
const stand = el('div', { class: 'stand' })
const row = el('div', { class: 'row-below' })
board.append(side, stand, row)
const paint = (p) => el('div', { class: 'paintings', style: { '--n': Math.max(1, places(p).length) } }, paintings(p))
const chooseKey = (p) => `choose ${p.id} ${places(p).map((i) => face(p.directions[i])).join()} ${p.picked} ${briefKey(p)}`
/** A lesson that is still being built: its question can be answered already. */
function waitingLesson(p) {
  const r = p.flow?.round
  if (p.state === 'stopped') return el('div', { class: 'wait' }, el('h3', null, 'It stopped'), el('p', null, p.why))
  if (!r) return el('div', { class: 'wait' }, el('h3', null, titleOf(p)), el('p', null, 'Sophia works out a small model for it and one question. The question comes first, in about half a minute.'))
  const guess = (g) => { P.at.focus = p.id; M.guessed(p, g) }
  return el('div', { class: 'wait lesson' }, el('h3', null, r.question), el('div', { class: 'answers' }, r.answers.map((a, i) => el('button', { type: 'button', 'aria-pressed': String(p.guess === i), onclick: () => guess(i) }, a.text)), el('button', { type: 'button', class: 'pill', 'aria-pressed': String(p.guess === 'skip'), onclick: () => guess('skip') }, 'Just show me')), el('p', { class: 'note' }, p.guess === undefined ? 'Guess first. You see what really happens as soon as the model is there.' : 'We will see it together as soon as the model is there. You can still change your mind.'))
}
/** What a piece looks like, wherever it stands. */
function content(e, where, p) {
  if (choosing(p)) return slot(e, chooseKey(p), () => [paint(p), brief(p, true)])
  if (p.kind === 'report') return slot(e, `report ${p.id} ${p.state} ${p.reading}`, () => (p.state === 'ready' ? report(p) : el('div', { class: 'wait' }, el('h3', null, p.state === 'stopped' ? 'It stopped' : 'The specialist is working'), el('p', null, p.reading ?? p.why), el('p', { class: 'note' }, `The task: ${p.words}`))))
  if (p.kind === 'package') return slot(e, `package ${p.id} ${p.state}`, () => (p.pack ? pack(p) : el('div', { class: 'wait' }, el('h3', null, 'The package'), el('p', null, p.why || 'The goal, the decisions, the prototype, what is only simulated, and the checks come together here.'))))
  if (p.lesson && !p.versions.length) return slot(e, `lesson ${p.id} ${p.state} ${Boolean(p.flow?.round)} ${p.guess}`, () => waitingLesson(p))
  if (p.kind === 'proto' && (!p.versions.length || p.flowing)) { const v = p.flowing ? P.shown(p) : null; const f = v?.plan ?? p.flow; return slot(e, `flow ${p.id} ${p.now} ${v?.learned?.length} ${v?.ways?.length} ${f?.states.length} ${f?.controls?.length} ${f?.learnings.length} ${p.state === 'reading'}`, () => (f?.states.length || f?.controls?.length ? flow(f, v) : el('div', { class: 'wait' }, el('h3', null, 'First the plan'), el('p', null, 'What it does, what can be operated in it, and what can go wrong. It appears here in a moment.')))) }
  if (p.kind !== 'explain' && !p.versions.length) return slot(e, `brief ${p.id} ${p.state} ${briefKey(p)}`, () => [brief(p, p.state === 'brief')])
  if (p.compare && p.now > 0) return slot(e, `compare ${p.id} ${p.now}`, () => compared(where, p))
  stands(e, where, p)
}
function drawBoard() {
  const p = P.focused()
  board.dataset.is = !p ? 'empty' : choosing(p) ? 'choosing' : ['report', 'package', 'proto'].includes(p.kind) && !(p.kind === 'proto' && p.versions.length && !p.flowing) ? 'paper' : p.kind === 'explain' ? 'explain' : p.versions.length ? 'screen' : 'brief'
  if (!p) {
    slot(side, `empty ${Boolean(earlier)}`, () => [el('h2', null, 'What shall we work on?'), el('p', null, 'Talk with Sophia, or write to her below. She talks things through, looks things up, designs, builds prototypes and explains. Everything stays on this board.'), earlier && el('div', { class: 'actions', style: { 'justify-content': 'center' } }, button(`Go on where you stopped: ${(earlier.project.goal || earlier.pieces.map((x) => x.title).filter(Boolean).slice(0, 2).join(', ') || 'your last conversation').slice(0, 90)}`, goOn, { class: 'pill dark' }))])
    slot(stand, 'empty', () => [])
  } else {
    side.head ??= [el('h2'), el('p', { class: 'status' }), el('p', { class: 'sub' }), el('div', { class: 'steps-box' }), el('div', { class: 'actions' }), el('div', { class: 'more' })]
    if (side.key !== 'piece') { side.key = 'piece'; side.replaceChildren(...side.head) }
    const [h, st, sub, sb, ac, mo] = side.head
    const [tone, words, small] = status(p)
    h.textContent = titleOf(p)
    st.textContent = words; st.dataset.tone = tone; sub.textContent = small
    slot(sb, `${p.id} ${p.state} ${P.busy(p)}`, () => steps(p))
    slot(ac, actionKey(p), () => actions(p, 'room'))
    slot(mo, `${p.id} ${p.versions.length} ${p.now} ${verKey(p)}`, () => versions(p) || [])
    content(stand, 'room', p)
    stand.dataset.busy = P.busy(p) && p.versions.length ? '' : 'no'
  }
  const topics = M.agenda().filter((a) => a.title).slice(0, 2)
  const rest = pieces.filter((x) => x !== p)
  slot(row, `${rest.map((x) => `${x.id}${x.title}${x.state}${x.changing.length}`)} ${topics.map((t) => t.title)}`, () => [
    rest.slice(topics.length ? -3 : -4).map(chip), pieces.length > 1 && el('button', { type: 'button', class: 'all', onclick: () => setView('open') }, `Everything (${pieces.length})`),
    topics.map((t) => el('button', { type: 'button', class: 'topic', title: t.words, onclick: () => { M.type(t.plan ? `Let’s look at ${t.title} now, as we planned.` : `Let’s begin with ${t.title}.`) } }, 'Next: ', t.title))])
}

/** Another piece on the board, one press away, from wherever they are. */
const NAMES = { page: 'A new design', picture: 'A picture', explain: 'An explanation', proto: 'A prototype', report: 'A report', package: 'A package' }
const titleOf = (x) => x.title || NAMES[x.kind]
const actionKey = (p) => `${p.id} ${p.state} ${p.marking} ${p.compare} ${p.flowing} ${p.now} ${p.kept} ${p.directions.length} ${T.telling()} ${Boolean(p.kind === 'explain' && T.where(p))}`
const chip = (x) => el('button', { type: 'button', 'data-is': P.busy(x) ? 'busy' : x.state, onclick: () => M.went(x) }, el('i'), titleOf(x), el('small', null, P.busy(x) ? 'in work' : x.state === 'pick' ? (x.directions.length === 1 ? 'design' : `${x.directions.length} designs`) : x.state === 'stopped' ? 'stopped' : { explain: 'explanation', proto: 'prototype', report: 'report', package: 'package', picture: 'picture' }[x.kind]))
/** Puts a piece in its place. A page loads itself, a picture is new with every change, and an explanation is one thing that moves along to where they look. */
function stands(e, where, p) {
  if (p.kind === 'explain') {
    const host = T.hostOf(p)
    if (where !== at.view || !host || host.parentNode === e) return
    e.key = `explain ${p.id}`
    return e.replaceChildren(host)
  }
  slot(e, p.kind === 'picture' ? `picture ${p.id} ${p.now} ${p.spots?.length ?? ''}` : `screen ${p.id}`, () => live(where, p))
  if (p.kind === 'proto') live(where, p)
}

// ---------- closer: all pieces side by side ----------
const plane = $('#plane')
const cards = new Map()
const cam = { x: 0, y: 0, k: 0.6 }
const place = () => { plane.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.k})` }
const wide = (p) => (choosing(p) && places(p).length > 1 ? 480 * places(p).length : 960)
const threads = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
plane.append(threads)
function drawWall() {
  let x = 0
  for (const p of pieces) {
    if (!cards.has(p.id)) {
      const c = el('article', { class: 'card' }, el('header'), el('div', { class: 'body' }), el('div', { class: 'foot' }))
      c.addEventListener('pointerdown', () => { if (at.focus !== p.id) { marking(P.focused(), false); at.focus = p.id; draw() } })
      dragged(c.firstChild, (dx, dy) => { p.x = (p.x ?? c.at.x) + dx / cam.k; p.y = (p.y ?? c.at.y) + dy / cam.k; draw() })
      cards.set(p.id, c)
      plane.append(c)
    }
    const c = cards.get(p.id)
    c.at = { x, y: 0 }
    const [tone, words, small] = status(p)
    c.style.width = `${wide(p)}px`
    c.style.transform = `translate(${p.x ?? x}px, ${p.y ?? 0}px)`
    c.dataset.focus = String(at.focus === p.id)
    c.dataset.busy = P.busy(p) ? '' : 'no'
    const [head, body, foot] = c.children
    slot(head, `${p.title} ${words} ${small} ${p.state}`, () => [el('div', null, el('h3', null, titleOf(p)), el('p', { class: 'status', 'data-tone': tone }, words), small && el('p', { class: 'sub' }, small)), steps(p)])
    content(body, 'wall', p)
    body.dataset.kind = p.kind
    slot(foot, `${actionKey(p)} ${p.versions.length} ${verKey(p)}`, () => [el('div', { class: 'actions' }, actions(p, 'wall')), versions(p)])
    x += wide(p) + 110
  }
  threads.innerHTML = pieces.filter((p) => p.belongs && cards.has(p.belongs)).map((p) => {
    const [a, b] = [P.find(p.belongs), p]
    const from = [(a.x ?? cards.get(a.id).at.x) + wide(a), (a.y ?? 0) + 60]
    const to = [b.x ?? cards.get(b.id).at.x, (b.y ?? 0) + 60]
    const bend = Math.max(50, Math.abs(to[0] - from[0]) / 2)
    return `<path d="M${from} C${from[0] + bend},${from[1]} ${to[0] - bend},${to[1]} ${to}"/><circle cx="${to[0]}" cy="${to[1]}" r="7"/>`
  }).join('')
  place()
  if (cards.size !== drawWall.count) { drawWall.count = cards.size; overview() }
}
/** Shows all pieces, or as many around the one in focus as can still be read. */
function overview() {
  if (!pieces.length || at.view !== 'wall') return
  const box = (p) => { const c = cards.get(p.id); return c && [p.x ?? c.at.x, p.y ?? c.at.y, wide(p), c.offsetHeight || 800] }
  const all = pieces.map(box).filter(Boolean)
  if (!all.length) return
  const f = box(P.focused() ?? pieces[0])
  const [x0, x1, y1] = [Math.min(...all.map((b) => b[0])), Math.max(...all.map((b) => b[0] + b[2])), Math.max(...all.map((b) => b[1] + b[3]))]
  const [vw, vh] = [innerWidth - 80, innerHeight - 200]
  cam.k = Math.min(1, Math.max(0.3, Math.min(vw / (x1 - x0), vh / y1)), vh / f[3])
  const whole = (x1 - x0) * cam.k <= vw
  cam.x = whole ? (innerWidth - (x1 - x0) * cam.k) / 2 - x0 * cam.k : Math.min(40 - x0 * cam.k, innerWidth / 2 - (f[0] + f[2] / 2) * cam.k)
  cam.y = 84
  place()
}
function dragged(e, move, on = () => true) {
  e.addEventListener('pointerdown', (d) => {
    if (d.target.closest('button, input') || !on(d)) return
    d.preventDefault()
    e.setPointerCapture(d.pointerId)
    let [x, y] = [d.clientX, d.clientY]
    const go = (m) => { move(m.clientX - x, m.clientY - y); x = m.clientX; y = m.clientY }
    e.addEventListener('pointermove', go)
    e.addEventListener('pointerup', () => e.removeEventListener('pointermove', go), { once: true })
  })
}
const wall = $('#wall')
dragged(wall, (dx, dy) => { cam.x += dx; cam.y += dy; place() }, (e) => e.target === wall || e.target === plane)
wall.addEventListener('wheel', (e) => {
  e.preventDefault()
  if (e.ctrlKey || e.metaKey) { const k = Math.min(1.6, Math.max(0.2, cam.k * Math.exp(-e.deltaY / 300))); cam.x = e.clientX - ((e.clientX - cam.x) * k) / cam.k; cam.y = e.clientY - ((e.clientY - cam.y) * k) / cam.k; cam.k = k } else { cam.x -= e.deltaX; cam.y -= e.deltaY }
  place()
}, { passive: false })

// ---------- one piece, large ----------
const alone = $('#alone')
const [rail, middle, talked] = [el('aside', { id: 'rail', 'aria-label': 'Everything of this project' }), el('div', { class: 'middle' }), el('aside', { id: 'talked', 'aria-label': 'What was said' })]
const [tab, shownBox] = [el('div', { class: 'head' }), el('div', { class: 'shown' })]
middle.append(tab, shownBox)
alone.append(rail, middle, talked)
const remembered = (k) => { try { return localStorage.getItem(k) } catch { return null } }
let saying = remembered('conversation') ? remembered('conversation') === 'on' : innerWidth >= 1560 // the conversation beside the piece
let which = null // the conversation that is shown, or the newest
function showTalk(on, n = which) { saying = on; which = n; try { localStorage.setItem('conversation', on ? 'on' : 'off') } catch {} ; draw() }
M.io.panel = () => { document.body.dataset.wide = 'no'; showTalk(true, null) }
const seconds = (l) => l.at / 1000
const talks = () => { const all = new Map(); for (const l of M.said) { const n = l.talk ?? 1; if (!all.has(n)) all.set(n, []); all.get(n).push(l) } return [...all].map(([n, lines]) => ({ n, lines, from: new Date(lines[0].at), minutes: Math.max(1, Math.round((seconds(lines.at(-1)) - seconds(lines[0])) / 60)) })) }
const day = (d) => (d.toDateString() === new Date().toDateString() ? 'Today' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }))
const clock = (d) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
function drawRail() {
  const of = (...kinds) => pieces.filter((p) => kinds.includes(p.kind))
  const line = (p, more) => el('button', { type: 'button', class: 'r', 'aria-current': String(p.id === at.focus), 'data-is': P.busy(p) ? 'busy' : p.state, onclick: () => M.went(p) }, el('i'), el('span', null, titleOf(p)), el('small', null, P.busy(p) ? 'in work' : p.state === 'stopped' ? 'stopped' : more ?? ''))
  const designs = of('page', 'picture')
  const read = [...new Map([...P.known.flatMap((k) => k.read), ...pieces.flatMap((p) => p.read ?? [])].map((x) => [x.title, x])).values()]
  const { goal, decisions, planned } = P.project
  const all = talks()
  slot(rail, JSON.stringify([at.focus, pieces.map((p) => [p.title, p.state, P.busy(p), p.now, p.versions.length, p.lesson, verKey(p), p.picked, p.directions.map((d) => d?.picture64?.length)]), decisions, planned, goal, read.length, all.map((t) => [t.n, t.minutes]), saying, which]), () => [
    el('h2', null, 'This project'), el('p', { class: 'sub' }, goal || 'Everything you make and say stays here.'),
    designs.length > 0 && [el('h3', null, 'Designs'), designs.map((p) => [line(p, p.kind === 'picture' ? 'picture' : ''), p.directions.some((d) => d?.picture64) && el('div', { class: 'thumbs' }, p.directions.map((d, i) => d?.picture64 && el('button', { type: 'button', title: d.name, 'aria-label': `The design “${d.name}”`, 'aria-pressed': String(p.picked === i), onclick: () => { M.front(p); openPainting(p, i) } }, el('img', { src: jpeg(d.picture64), alt: '' }), el('small', null, d.name))))])],
    of('proto').some((p) => !p.lesson) && [el('h3', null, 'Prototypes'), of('proto').filter((p) => !p.lesson).map((p) => line(p, p.lost ? 'a version failed' : P.shown(p)?.unchecked ? 'not checked' : p.versions.length ? `version ${p.now + 1}${p.versions.length > 1 ? ` of ${p.versions.length}` : ''}` : ''))],
    of('proto').some((p) => p.lesson) && [el('h3', null, 'To try in 3D'), of('proto').filter((p) => p.lesson).map((p) => line(p, p.stage === 'solved' ? 'solved' : P.shown(p)?.unchecked ? 'not checked' : ''))],
    of('explain').length > 0 && [el('h3', null, 'Explained'), of('explain').map((p) => line(p, T.know(p)?.pages.length > 1 ? `${T.know(p).pages.length} parts` : ''))],
    of('report').length > 0 && [el('h3', null, 'Reports'), of('report').map((p) => line(p))],
    of('package').length > 0 && [el('h3', null, 'For building'), of('package').map((p) => line(p))],
    planned.length > 0 && [el('h3', null, 'Still to look at, as planned'), planned.map((x) => el('button', { type: 'button', class: 'r', title: x.about, 'data-is': 'open', onclick: () => M.type(`Let’s look at ${x.title} now, as we planned.`) }, el('i'), el('span', null, x.title)))],
    all.length > 0 && [el('h3', null, 'Conversations'), all.map((t, i) => el('button', { type: 'button', class: 'r', 'aria-current': String(saying && (which ?? all.at(-1).n) === t.n), 'data-is': 'open', onclick: () => showTalk(!(saying && (which ?? all.at(-1).n) === t.n), t.n) }, el('i'), el('span', null, `${day(t.from)}, ${clock(t.from)}`), el('small', null, `${t.minutes} min`)))],
    decisions.length > 0 && [el('h3', null, 'Decided'), el('ul', { class: 'decided' }, decisions.map((d) => el('li', null, el('span', null, d), el('button', { type: 'button', class: 'round', 'aria-label': `Take away: ${d}`, title: 'This is not so: take it away', onclick: () => { decisions.splice(decisions.indexOf(d), 1); M.store(); draw() } }, icon('x')))))],
    read.length > 0 && [el('h3', null, 'Read'), el('ul', { class: 'read' }, read.slice(0, 5).map((x) => el('li', null, x.url ? el('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer' }, x.title) : x.title)), read.length > 5 && el('li', null, el('details', null, el('summary', null, `and ${read.length - 5} more`), el('ul', { class: 'read' }, read.slice(5).map((x) => el('li', null, x.url ? el('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer' }, x.title) : x.title))))))]])
}
function drawTalk() {
  const all = talks()
  const t = all.find((x) => x.n === which) ?? all.at(-1)
  talked.hidden = !saying
  if (!saying) return
  slot(talked, JSON.stringify([t?.n, t?.lines.length, t?.lines.at(-1)?.text.length, t?.lines.map((l) => l.made && [l.made.p, P.find(l.made.p)?.title, P.find(l.made.p)?.versions.length])]), () => {
    queueMicrotask(() => { const b = talked.querySelector('.lines'); if (b) b.scrollTop = b.scrollHeight })
    const chipOf = (l) => { const p = l.made && P.find(l.made.p); return p && el('button', { type: 'button', class: 'k', onclick: () => { if (l.made.v && p.versions[l.made.v - 1]) P.goTo(p, l.made.v - 1); M.went(p) } }, `${titleOf(p)}${l.made.v && p.kind === 'proto' ? `, version ${l.made.v}` : p.kind === 'page' ? (p.directions.length === 1 ? ', a design' : `, ${p.directions.length} designs`) : ''}`) }
    return [el('header', null, el('h2', null, t ? `${day(t.from)}, ${clock(t.from)}` : 'Nothing said yet'), el('button', { type: 'button', class: 'round', 'aria-label': 'Close the conversation', onclick: () => showTalk(false) }, icon('x'))),
      el('div', { class: 'lines', tabindex: '0' }, (t?.lines ?? []).map((l) => el('p', { 'data-who': l.who }, el('small', null, l.who === 'Person' ? 'You' : 'Sophia'), l.text.trim(), chipOf(l))))]
  })
}
function madeFrom(p) {
  const v = P.shown(p)
  const design = p.design && P.find(p.design.p)
  const chips = [design && el('button', { type: 'button', onclick: () => { M.front(design); openPainting(design, p.design.n) } }, `the design “${p.design.name}”`), ...(v?.made?.explained ?? []).slice(-2).map((t) => { const x = pieces.find((y) => y.title === t); return x && el('button', { type: 'button', onclick: () => M.went(x) }, `“${t}”`) }), v?.made?.read?.length > 0 && el('span', null, plural(v.made.read.length, 'source')), v && P.project.decisions.length > 0 && el('span', null, plural(P.project.decisions.length, 'decision'))].filter(Boolean)
  const about = p.kind === 'package' ? P.find(p.about) : p.kind !== 'proto' ? P.find(p.belongs) : null
  if (about) chips.push(el('button', { type: 'button', onclick: () => M.went(about) }, `“${titleOf(about)}”${p.pack?.version ? `, version ${p.pack.version}` : ''}`))
  return chips.length > 0 && el('div', { class: 'from' }, 'Made from', chips)
}
function drawAlone() {
  const p = P.focused()
  drawRail()
  drawTalk()
  if (!p) { slot(tab, 'none', () => []); return slot(shownBox, 'none', () => el('div', { class: 'wait' }, el('h3', null, 'Nothing on the board yet'), el('p', null, 'Talk with Sophia, or write to her below.'))) }
  alone.dataset.kind = choosing(p) ? 'choosing' : p.kind === 'proto' && (!p.versions.length || p.flowing) ? 'flow' : p.kind
  shownBox.dataset.busy = P.busy(p) && p.versions.length ? '' : 'no'
  const [tone, words, small] = status(p)
  slot(tab, `${words} ${small} ${p.title} ${actionKey(p)} ${p.versions.length} ${verKey(p)} ${p.stage} ${p.picked} ${P.project.decisions.length} ${document.body.dataset.wide}`, () => [el('div', { class: 'line' }, el('h1', null, titleOf(p)), versions(p), el('div', { class: 'actions' }, actions(p, 'open'), button(document.body.dataset.wide === 'yes' ? 'Show the project' : 'Larger', () => { document.body.dataset.wide = document.body.dataset.wide === 'yes' ? 'no' : 'yes'; draw() }))), el('div', { class: 'line' }, el('span', { class: 'status', 'data-tone': tone }, words), el('span', { class: 'sub' }, small), madeFrom(p))])
  content(shownBox, 'open', p)
  const room = middle.getBoundingClientRect()
  const high = room.bottom - shownBox.getBoundingClientRect().top - 4
  const page = (p.kind === 'proto' && p.versions.length && !p.flowing) || (p.kind === 'picture' && !choosing(p))
  shownBox.style.width = page ? `${Math.min(room.width, high * 1.6)}px` : ''
  shownBox.style.height = page ? '' : `${high}px`
}
let earlier = null // the project of the last time, until something is begun
ask('last', {}).then((s) => { if (s?.pieces?.length || s?.said?.length > 4) { earlier = s; draw() } }, () => {})
function goOn() { const s = earlier; earlier = null; M.goBackTo(s); setView('open') }

// ---------- a painting, large ----------
let looking = null
const box = (m) => ({ left: `${m.x0 * 100}%`, top: `${m.y0 * 100}%`, width: `${(m.x1 - m.x0) * 100}%`, height: `${(m.y1 - m.y0) * 100}%` })
/** A picture on which a part can be marked by dragging, and what marks it. `d.mark` is where. */
function markable(d, src, busy) {
  const img = el('img', { src: jpeg(src), alt: '', draggable: 'false' })
  const m = el('i', { class: 'marked', hidden: !d.mark, ...(d.mark && { style: box(d.mark) }) })
  const big = el('div', { class: 'big' }, img, m, spots(busy))
  big.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    const r = big.getBoundingClientRect()
    const at = (e) => [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]
    const [x, y] = at(e)
    big.setPointerCapture(e.pointerId)
    const go = (e) => { const [u, v] = at(e); d.mark = { x0: Math.min(x, u), y0: Math.min(y, v), x1: Math.max(x, u), y1: Math.max(y, v) }; m.hidden = false; for (const [k, w] of Object.entries(box(d.mark))) m.style.setProperty(k, w) }
    big.addEventListener('pointermove', go)
    big.addEventListener('pointerup', (e) => {
      big.removeEventListener('pointermove', go)
      const [u, v] = at(e)
      if (Math.abs(u - x) < 0.015 && Math.abs(v - y) < 0.015) d.mark = { x0: Math.max(0, x - 0.07), y0: Math.max(0, y - 0.08), x1: Math.min(1, x + 0.07), y1: Math.min(1, y + 0.08) } // one press means the thing under it
      m.hidden = false
      for (const [k, w] of Object.entries(box(d.mark))) m.style.setProperty(k, w)
      if (looking) looking.p.mark = { name: 'the marked place in the painting' }
      M.inform()
      $('#words').focus()
    }, { once: true })
  })
  return big
}
function openPainting(p, n) {
  const d = p.directions[n]
  if (!d?.picture64) return
  looking = { p, n, key: face(d) }
  p.last = n
  const step = (by) => { const all = p.directions.map((_, i) => i).filter((i) => p.directions[i]?.picture64); d.mark = null; openPainting(p, all[(all.indexOf(n) + by + all.length) % all.length]) }
  const can = choosing(p)
  fill($('#painting'), can ? markable(d, d.picture64, d.spots) : el('div', { class: 'big' }, el('img', { src: jpeg(d.picture64), alt: `The painting “${d.name}”` })),
    el('div', { class: 'tab' }, el('span', { class: 'kind' }, 'Picture'), p.directions.length > 1 && button('Before', () => step(-1), { class: 'pill before' }), el('span', null, el('b', null, `${n + 1}. ${d.name}`), el('small', null, can ? 'Press or draw around a part, then say or write what should change.' : d.idea)), p.directions.length > 1 && button('Next', () => step(1), { class: 'pill next' }), can && d.before?.length > 0 && button('Take it back', () => { P.unpaint(p); openPainting(p, n) }), can && button(p.kind === 'picture' ? 'Take this one' : 'Build a prototype', () => pickIt(p, n), { class: 'pill dark' }), button('Close', closePainting)))
  $('#painting').hidden = false
}
M.io.painting = openPainting
function openPicture(p) {
  const v = P.shown(p)
  looking = { p, n: null, key: `${p.now} ${p.spots?.length}` }
  fill($('#painting'), markable(v, v.picture64, p.spots), el('div', { class: 'tab' }, el('span', null, el('b', null, p.title), el('small', null, 'Press or draw around a part, then say or write what should change.')), versions(p), p.now > 0 && button('Take it back', () => { P.goTo(p, p.now - 1); openPicture(p) }), button('Close', closePainting)))
  $('#painting').hidden = false
}
/** The large picture follows what is painted while it is open. */
setInterval(() => { if (!looking || $('#painting').hidden) return; const { p, n, key } = looking; if (n !== null && face(p.directions[n]) !== key) openPainting(p, n); else if (n === null && `${p.now} ${p.spots?.length}` !== key) openPicture(p) }, 400)
function closePainting() { if (looking) looking.p.mark = null; looking = null; $('#painting').hidden = true }
$('#painting').addEventListener('click', (e) => { if (e.target.id === 'painting') closePainting() })
function back() { if (!$('#painting').hidden) return closePainting(); if (!$('#tray').hidden) { $('#tray').hidden = true; return } const f = P.focused(); if (f?.marking) return marking(f, false); if (at.view !== 'room') setView('room') }
addEventListener('keydown', (e) => { if (e.key === 'Escape') back(); if (looking && looking.n !== null && e.target.id !== 'words' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) $(`#painting .${e.key === 'ArrowLeft' ? 'before' : 'next'}`)?.click() })

// ---------- Sophia ----------
let state = 'off'
let spoke = 0
M.io.speaking = () => { spoke = performance.now() }
function drawOrb() {
  const busy = pieces.filter(P.busy)
  const speaking = performance.now() - spoke < 400
  $('#orb').dataset.is = speaking ? 'speaking' : state === 'listening' ? (busy.length ? 'both' : 'listening') : busy.length ? 'working' : 'still'
  $('#orb-says').textContent = `Sophia · ${state === 'connecting' ? 'joining' : state === 'listening' ? 'listening' : 'not listening'}`
}
setInterval(drawOrb, 250)
let hide = null
M.io.say = (text, who = 'Sophia') => {
  const s = $('#saying')
  s.hidden = false
  s.dataset.who = who
  s.textContent = text.length > 260 ? `… ${text.slice(-250).replace(/^\S*\s/, '')}` : text
  clearTimeout(hide)
  hide = setTimeout(() => { s.hidden = true }, talking() ? 6000 : 15000)
}
const talk = $('#talk')
M.io.state = (s, why) => {
  state = s
  talk.lastElementChild.textContent = { off: 'Talk with Sophia', connecting: 'Joining', listening: 'Leave the call' }[s]
  talk.dataset.on = String(s !== 'off')
  talk.disabled = s === 'connecting'
  if (why) M.io.say(why)
  drawOrb()
}
talk.addEventListener('click', () => M.call())
$('#orb button').addEventListener('click', () => { if (!calling()) M.call() })
$('#type').addEventListener('submit', (e) => {
  e.preventDefault()
  const words = $('#words').value.trim()
  if (!words) return
  $('#words').value = ''
  const f = P.focused()
  if (f?.mark && !/https?:/.test(words)) { // the place is marked, so what should change is clear
    const part = f.mark.name
    const n = looking?.p === f ? looking.n : null
    M.said.push({ who: 'Person', text: `${words} (about ${n !== null ? `the marked place in painting ${n + 1}` : `“${part}”`} on “${f.title}”)`, end: 0, typed: true, done: true })
    P.change(f, words, { part, painting: n })
    f.mark = null
    marking(f, false)
    M.io.say(words, 'Person')
    return M.pressed(`They marked a place on “${f.title}” and wrote: ${words}. You are applying that now. It takes about ${looking ? 'thirty' : 'fifteen'} seconds and is not there yet.`, f)
  }
  M.io.say(words, 'Person')
  M.type(words)
})

// ---------- what Sophia sees ----------
const eye = Object.assign(document.createElement('canvas'), { width: 1200, height: 750 })
M.io.eye = eye
const images = new Map()
function image(b64) { const k = `${b64.length} ${b64.slice(-60)}`; if (!images.has(k)) { const i = new Image(); i.src = jpeg(b64); images.set(k, i) } return images.get(k) }
function see() {
  const g = eye.getContext('2d')
  const text = (t, x, y, size, colour = '#17171c', weight = 500) => { g.font = `${weight} ${size}px Geist, sans-serif`; g.fillStyle = colour; g.fillText(String(t).slice(0, 110), x, y) }
  const put = (b64, x, y, w) => { const i = b64 && image(b64); const h = (w * 5) / 8; g.fillStyle = '#e6e5ee'; g.fillRect(x, y, w, h); if (i?.complete && i.naturalWidth) g.drawImage(i, x, y, w, h); return h }
  g.fillStyle = '#fbf8f4'
  g.fillRect(0, 0, 1200, 750)
  const p = P.focused()
  if (!p) return text('The board is empty', 60, 90, 34, '#5f5f69')
  if (p.kind === 'explain' && at.view !== 'wall' && T.hostOf(p)) return T.see(g, 0, 0, 1200, 750)
  text(p.title || p.words, 40, 50, 30, '#17171c', 600)
  text(status(p)[1], 40, 82, 19, '#5b45c9')
  const big = looking && looking.p === p ? looking.n : null
  if (big !== null && looking) { put(p.directions[big].picture64, 100, 105, 1000); text(`Painting ${big + 1}: ${p.directions[big].name}`, 640, 50, 22); const m = p.directions[big].mark; if (m) { g.strokeStyle = '#5b45c9'; g.lineWidth = 6; g.strokeRect(100 + m.x0 * 1000, 105 + m.y0 * 625, (m.x1 - m.x0) * 1000, (m.y1 - m.y0) * 625) } } else if (choosing(p)) { const w = p.directions.length === 1 ? 600 : p.directions.length === 2 ? 540 : p.directions.length === 4 ? 280 : 370; p.directions.forEach((d, i) => { put(d?.picture64, 30 + i * (w + 15), 130, w); text(`${i + 1}  ${d?.name ?? ''}`, 34 + i * (w + 15), 160 + (w * 5) / 8, 22, '#17171c', 600) }) } else if (['report', 'package'].includes(p.kind)) { let y = 130; for (const l of (p.text ?? (p.pack ? `${p.pack.goal}\nChecks: ${p.pack.checks.join('\n')}` : p.reading ?? '')).split('\n').filter(Boolean)) for (const w of l.match(/.{1,100}(\s|$)/g) ?? []) { if (y < 710) text(w, 50, y, 20); y += 30 } } else if (p.kind === 'proto' && !p.versions.length) (p.flow?.states ?? []).forEach((x, i) => { text(`${i + 1}. ${x.name} (${x.control})`, 50, 130 + i * 58, 24, '#17171c', 600); text(x.sees, 74, 156 + i * 58, 17, '#5f5f69') })
  else if (P.shown(p)) {
    const v = P.shown(p)
    put(v.states?.find((x) => x.id === p.standing)?.shot ?? v.shot, 100, 105, 1000)
    if (p.mark?.rect) { const [x, y, w, h] = p.mark.rect; g.strokeStyle = '#5b45c9'; g.lineWidth = 6; g.strokeRect(100 + x * 1000, 105 + y * 625, w * 1000, h * 625) }
  } else p.lines.forEach((l, i) => text(l.text, 60, 160 + i * 48, 28))
  const rest = pieces.filter((x) => x !== p)
  if (choosing(p)) p.lines.forEach((l, i) => text(`· ${l.text}`, 40, (p.directions.length === 1 ? 590 : 540) + i * 26, 18, '#5f5f69'))
  if (rest.length) text(`Also on the board: ${rest.map((x) => x.title).join(', ')}`, 640, 742, 16, '#5f5f69')
}
setInterval(() => { if (calling()) see() }, 300)

setRoom('office')
setView('room')
document.body.dataset.wide = 'no'
Object.assign(window, { board: { P, M, T, B, see, eye, setView, setRoom, draw } })
