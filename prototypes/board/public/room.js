// The room and its board: what stands where, from how close, and what can be pressed. The work itself is in pieces.js, Sophia in mind.js.
import { frame } from '/kit.mjs'
import { bring, io as broughtIo } from '/brought.js'
import { calling, talking } from '/call.js'
import { LOOK } from '/house.js'
import * as M from '/mind.js'
import * as P from '/pieces.js'
import { $, SIZE, el, fill, fontAt, fonts, icon, jpeg, stage, useFonts } from '/ui.js'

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
  if (v === 'open' && !P.focused()?.versions.length) v = 'room'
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
broughtIo.changed = draw
broughtIo.arrived = (r) => { if (talking()) M.inform() }
setInterval(() => { if (pieces.some(P.busy)) { draw(); drafts() } }, 400)
function now() {
  document.querySelectorAll('#bar [data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === (at.view === 'open' ? 'wall' : at.view))))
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
/** The screen of a piece in one of the places it can stand. It is only loaded again when there is something new in it. */
function live(where, p, n = p.now) {
  const k = `${where} ${p.id}`
  if (!stages.has(k)) { const s = stage('computer'); stages.set(k, { ...s, p, where, sig: '' }) }
  const s = stages.get(k)
  const writing = p.state === 'writing' || p.state === 'clearing' || p.state === 'explaining'
  const v = p.versions[n]
  const body = writing || (p.state === 'looking' && !p.early) ? '' : p.state === 'looking' ? p.early : v?.body ?? ''
  const sig = `${n} ${body.length} ${writing} ${p.places ? Object.values(p.places)[0].length : 0}`
  if (s.sig !== sig) {
    s.sig = sig
    s.show(frame({ look: LOOK, body, fonts, at: fontAt, from: location.origin, title: p.title, places: p.places })).then(() => { if (writing) s.post({ draft: P.drafted(p) }); if (p.marking) s.post({ marks: true }); s.post({ lit: p.lit ?? null }) })
  }
  if (s.lit !== (p.lit ?? null)) { s.lit = p.lit ?? null; s.post({ lit: s.lit }) }
  return s.box
}
let length = new Map()
function drafts() {
  for (const s of stages.values()) if ((s.p.state === 'writing' || s.p.state === 'explaining') && s.box.isConnected && length.get(s) !== s.p.draft?.length) { length.set(s, s.p.draft?.length); const d = P.drafted(s.p); if (/<(?!style)[a-z]/i.test(d.replace(/<style[\s\S]*?<\/style>/gi, ''))) s.post({ draft: d }) }
}
function marking(p, on) {
  if (!p || p.marking === on) return
  p.marking = on
  if (!on) p.mark = null
  for (const s of stages.values()) if (s.p === p) s.post({ marks: on })
  if (on) { p.compare = false; $('#words').focus() }
  draw()
}
addEventListener('message', (e) => {
  if (e.data?.studio !== 1) return
  const s = [...stages.values()].find((x) => x.is(e.source))
  if (!s) return
  if (e.data.key === 'Escape') back()
  else if ('mark' in e.data && s.p.marking) { s.p.mark = e.data.mark ? { name: String(e.data.mark).slice(0, 60), rect: e.data.rect?.map(Number) } : null; $('#words').focus(); draw() }
})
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
const STEPS = { page: ['Brief', 'Pick', 'Build', 'Check', 'Ready'], explain: ['Question', 'Draw', 'Ready'] }
const STEP = { brief: 0, painting: 1, pick: 1, clearing: 2, writing: 2, looking: 3, ready: 4 }
function steps(p) {
  const names = STEPS[p.kind]
  const n = p.kind === 'explain' ? { explaining: 1, ready: 2 }[p.state] ?? 0 : p.state === 'stopped' ? (p.picked !== null ? 2 : p.directions.length ? 1 : 0) : STEP[p.state]
  return el('ol', { class: 'steps' }, names.map((w, i) => el('li', { 'data-is': i < n || p.state === 'ready' ? 'done' : i === n ? (P.busy(p) ? 'busy' : p.state === 'stopped' ? 'stopped' : 'here') : '' }, w)))
}
function status(p) {
  const s = P.since(p)
  if (p.changing.length) { const c = Math.round((performance.now() - (p.changedAt ?? performance.now())) / 1000); return ['busy', p.state === 'pick' ? 'Sophia paints your change' : `Sophia is changing it${c > 0 ? `, ${c} s` : ''}`, `“${p.changing.map((c) => c.words).join(', ')}”`] }
  const more = p.waiting.length ? `Then: “${p.waiting.map((w) => w.words).join(', ')}”` : 'Go on with something else: it goes on without you'
  return { brief: ['busy', `Sophia is setting it up, ${s} s`, more], painting: ['busy', `Sophia is painting three directions, ${s} s`, more], pick: ['ask', 'Which one shall it be?', 'Say it or press it. Nothing is built yet.'], clearing: ['busy', `Sophia is building it, ${s} s`, more], writing: ['busy', `Sophia is building it, ${s} s`, more], looking: ['busy', `Sophia is checking it, ${s} s`, more], explaining: ['busy', `Sophia is drawing it, ${s} s`, more], stopped: ['bad', `It stopped ${p.failed ?? ''}`, p.why],
    ready: ['good', p.versions.length > 1 ? `Version ${p.now + 1}: ${p.versions[p.now].said}` : `Ready. It took ${p.took} s`, p.kept ? 'Kept in the folder of this test.' : missing(p)] }[p.state]
}
function missing(p) {
  const k = (P.shown(p)?.kept ?? []).filter((x) => x.kept === 'no' || x.kept === 'partly')
  return k.length ? `Not fully there: ${k.map((x) => `${x.text.split('\n')[0]} (${x.where})`).join('; ')}` : p.kind === 'explain' ? '' : 'It stays here. Keep it to find it in Knowledge.'
}
function versions(p) { return p.versions.length > 1 && el('div', { class: 'versions', role: 'group', 'aria-label': 'Versions' }, 'Versions', p.versions.map((v, i) => el('button', { type: 'button', title: v.said, 'aria-pressed': String(i === p.now), onclick: () => { p.compare = false; P.goTo(p, i) } }, String(i + 1)))) }
function actions(p, where) {
  const large = where === 'open'
  if (p.state === 'stopped') return [button('Try again', () => P.again(p), { class: 'pill dark' })]
  if (p.state !== 'ready') return p.state === 'pick' ? [button('Three new ones', () => { P.repaint(p, ''); M.pressed(`Three new directions for “${p.title}” are being painted.`, p) })] : [button('Stop', () => P.stop(p))]
  if (p.marking) return [button('Done', () => marking(p, false), { class: 'pill dark' })]
  if (p.kind === 'explain') return [M.tourOf() === p ? button('Pause', M.stopTour) : button('Tell me again', () => M.handleTour(p), { class: 'pill dark' }), !large && button('Open it', () => { at.focus = p.id; setView('open') }), ...(p.deeper ?? []).slice(0, 2).map((t) => button(`Deeper: ${t}`, () => deeper(p, t)))]
  return [!large && button('Open it', () => { at.focus = p.id; setView('open') }, { class: 'pill dark' }), button('Ask for a change', () => { at.focus = p.id; marking(p, true) }), p.now > 0 && button(p.compare ? 'Only now' : 'Before and now', () => M.io.compare(p, !p.compare)), !p.kept && button('Keep it', () => { p.kept = true; M.save(); draw() })]
}
function deeper(p, t) { const x = P.explain(t, { deeper: { title: t, said: p.says.map((s) => s.say).join(' '), from: p.id } }); M.pressed(`They pressed “${t}”. You are drawing a page that goes deeper into it. It takes about a minute.`, x) }
function pickIt(p, n) { closePainting(); if (M.choose(p, n)) M.pressed(`They chose the painting “${p.directions[n].name}” for “${p.title}”, and you are building it now, as a page that works. It takes about a minute.`, p) }
const face = (d) => `${d?.name} ${d?.picture64?.length} ${d?.error} ${d?.busy}`
function paintings(p) {
  return [0, 1, 2].map((n) => {
    const d = p.directions[n]
    return el('figure', { 'data-is': d?.busy ? 'busy' : d?.error ? 'bad' : '' },
      el('button', { type: 'button', class: 'canvas', disabled: !d?.picture64, 'aria-label': d ? `See “${d.name}” large` : 'Not there yet', onclick: () => openPainting(p, n) }, d?.picture64 ? el('img', { src: jpeg(d.picture64), alt: '' }) : el('span', null, d?.error ? `It did not arrive: ${d.error}` : d ? 'is being painted' : '')),
      el('figcaption', null, el('b', { class: 'n' }, String(n + 1)), el('div', null, el('b', null, d?.name ?? ''), el('small', null, d?.idea ?? '')), d?.picture64 && button('Build this one', () => pickIt(p, n))))
  })
}
let editing = null
function brief(p, open) {
  const line = (l, i) => editing === `${p.id} ${i}` ? el('input', { value: l.text, 'aria-label': 'Change this line', onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = l.text; e.target.blur() } }, onblur: (e) => { editing = null; const t = e.target.value.trim(); if (t) p.lines[i] = { text: t, from: t === l.text ? l.from : 'person' }; else p.lines.splice(i, 1); draw() } })
    : el('button', { type: 'button', disabled: !open, title: l.from === 'sophia' ? 'Added by Sophia. Press to change it.' : 'Press to change it.', onclick: () => { editing = `${p.id} ${i}`; draw(); setTimeout(() => $('.brief input')?.focus(), 60) } }, l.text, l.from === 'sophia' && el('small', null, 'Sophia’s idea'))
  return el('ul', { class: 'brief' }, p.lines.map((l, i) => el('li', null, line(l, i))), open && p.lines.length > 0 && el('li', null, el('button', { type: 'button', class: 'add', onclick: () => { p.lines.push({ text: '', from: 'person' }); editing = `${p.id} ${p.lines.length - 1}`; draw(); setTimeout(() => $('.brief input')?.focus(), 60) } }, 'Add a line')))
}
const briefKey = (p) => JSON.stringify([p.lines, editing])
const choosing = (p) => ['painting', 'pick'].includes(p.state) || (p.state === 'stopped' && !p.versions.length && p.directions.length > 0)

// ---------- the board in the room ----------
const board = $('#board')
const side = el('div', { class: 'side' })
const stand = el('div', { class: 'stand' })
const row = el('div', { class: 'row-below' })
board.append(side, stand, row)
function drawBoard() {
  const p = P.focused()
  board.dataset.is = !p ? 'empty' : choosing(p) || p.paintings ? 'choosing' : p.state === 'brief' ? 'brief' : 'screen'
  if (!p) {
    slot(side, 'empty', () => [el('h2', null, 'What shall we make?'), el('p', null, 'Talk with Sophia, or write to her below. A page starts as a few lines, then three paintings to choose from, then it is built.')])
    slot(stand, 'empty', () => [])
  } else {
    side.head ??= [el('h2'), el('p', { class: 'status' }), el('p', { class: 'sub' }), el('div', { class: 'steps-box' }), el('div', { class: 'actions' }), el('div', { class: 'more' })]
    if (side.key !== 'piece') { side.key = 'piece'; side.replaceChildren(...side.head) }
    const [h, st, sub, sb, ac, mo] = side.head
    const [tone, words, small] = status(p)
    h.textContent = p.title || 'A new piece'
    st.textContent = words; st.dataset.tone = tone; sub.textContent = small
    slot(sb, `${p.id} ${p.state} ${P.busy(p)}`, () => steps(p))
    slot(ac, `${p.id} ${p.state} ${p.marking} ${p.compare} ${p.now} ${p.kept} ${M.tourOf() === p} ${p.paintings}`, () => p.paintings ? [button('Back to the page', () => { p.paintings = false; draw() })] : actions(p, 'room'))
    slot(mo, `${p.id} ${p.versions.length} ${p.now}`, () => versions(p) || [])
    if (board.dataset.is === 'choosing') slot(stand, `choose ${p.id} ${[0, 1, 2].map((i) => face(p.directions[i])).join()} ${briefKey(p)}`, () => [el('div', { class: 'paintings' }, paintings(p)), brief(p, true)])
    else if (p.state === 'brief') slot(stand, `brief ${p.id} ${briefKey(p)}`, () => [brief(p, true)])
    else if (p.compare && p.now > 0) slot(stand, `compare ${p.id} ${p.now}`, () => compared('room', p))
    else { slot(stand, `screen ${p.id}`, () => live('room', p)); live('room', p); stand.dataset.busy = P.busy(p) ? '' : 'no' }
  }
  const rest = pieces.filter((x) => x !== p)
  const topics = M.agenda().filter((a) => a.title).slice(0, 2)
  slot(row, `${rest.map((x) => `${x.id}${x.title}${x.state}${x.changing.length}`)} ${topics.map((t) => t.title)}`, () => [
    rest.map((x) => el('button', { type: 'button', 'data-is': P.busy(x) ? 'busy' : x.state, onclick: () => { at.focus = x.id; draw() } }, el('i'), x.title || 'A new piece', el('small', null, P.busy(x) ? 'in work' : x.state === 'pick' ? 'choose one' : x.state === 'stopped' ? 'stopped' : 'ready'))),
    topics.map((t) => el('button', { type: 'button', class: 'topic', title: t.words, onclick: () => { M.type(`Let’s begin with ${t.title}.`) } }, 'Next: ', t.title))])
}

// ---------- closer: all pieces side by side ----------
const plane = $('#plane')
const cards = new Map()
const cam = { x: 0, y: 0, k: 0.6 }
const place = () => { plane.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.k})` }
const wide = (p) => (choosing(p) ? 1440 : 960)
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
    slot(head, `${p.title} ${words} ${small} ${p.state}`, () => [el('div', null, el('h3', null, p.title || 'A new piece'), el('p', { class: 'status', 'data-tone': tone }, words), small && el('p', { class: 'sub' }, small)), steps(p)])
    if (choosing(p)) slot(body, `choose ${[0, 1, 2].map((i) => face(p.directions[i])).join()} ${briefKey(p)}`, () => [el('div', { class: 'paintings' }, paintings(p)), brief(p, true)])
    else if (p.state === 'brief') slot(body, `brief ${briefKey(p)}`, () => [brief(p, true)])
    else if (p.compare && p.now > 0) slot(body, `compare ${p.now}`, () => compared('wall', p))
    else { slot(body, 'screen', () => live('wall', p)); live('wall', p) }
    slot(foot, `${p.state} ${p.marking} ${p.compare} ${p.now} ${p.versions.length} ${p.kept} ${M.tourOf() === p}`, () => [el('div', { class: 'actions' }, actions(p, 'wall')), versions(p), !choosing(p) && p.directions.some((d) => d?.picture64) && el('div', { class: 'small-paintings' }, p.directions.map((d, i) => d?.picture64 && el('button', { type: 'button', 'aria-label': `Painting ${i + 1}, ${d.name}`, 'aria-pressed': String(p.picked === i), onclick: () => openPainting(p, i) }, el('img', { src: jpeg(d.picture64), alt: '' }))))])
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
  cam.k = Math.min(1, Math.max(0.42, Math.min(vw / (x1 - x0), vh / y1)), vh / f[3])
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
const [shownBox, tab] = [el('div', { class: 'shown' }), el('div', { class: 'tab' })]
alone.append(shownBox, tab)
function drawAlone() {
  const p = P.focused()
  if (!p?.versions.length) return setView('room')
  const { width, height } = SIZE.computer
  const w = Math.min(innerWidth - 60, ((innerHeight - 196) * width) / height)
  shownBox.style.width = `${w}px`
  shownBox.dataset.busy = P.busy(p) ? '' : 'no'
  if (p.compare && p.now > 0) slot(shownBox, `compare ${p.id} ${p.now}`, () => compared('open', p))
  else { slot(shownBox, `screen ${p.id}`, () => live('open', p)); live('open', p) }
  const [tone, words] = status(p)
  slot(tab, `${p.id} ${p.title} ${words} ${p.state} ${p.marking} ${p.compare} ${p.now} ${p.versions.length} ${p.kept} ${M.tourOf() === p}`, () => [el('b', null, p.title), el('span', { class: 'status', 'data-tone': tone }, words), versions(p), el('div', { class: 'actions' }, actions(p, 'open')), el('button', { type: 'button', class: 'pill', onclick: () => setView('room') }, 'Back')])
}

// ---------- a painting, large ----------
let looking = null
function openPainting(p, n) {
  const d = p.directions[n]
  if (!d?.picture64) return
  looking = { p, n }
  p.last = n
  const step = (by) => { const all = [0, 1, 2].filter((i) => p.directions[i]?.picture64); openPainting(p, all[(all.indexOf(n) + by + all.length) % all.length]) }
  const can = choosing(p)
  fill($('#painting'), el('div', { class: 'big' }, el('img', { src: jpeg(d.picture64), alt: `The painting “${d.name}”` })), el('div', { class: 'tab' }, button('Before', () => step(-1)), el('span', null, el('b', null, `${n + 1}. ${d.name}`), el('small', null, d.idea)), button('Next', () => step(1)), can && button('Build this one', () => pickIt(p, n), { class: 'pill dark' }), button('Close', closePainting)))
  $('#painting').hidden = false
  $('#painting .tab .dark, #painting .tab button')?.focus()
}
function closePainting() { looking = null; $('#painting').hidden = true }
$('#painting').addEventListener('click', (e) => { if (e.target.id === 'painting' || e.target.classList.contains('big')) closePainting() })
function back() { if (!$('#painting').hidden) return closePainting(); if (!$('#tray').hidden) { $('#tray').hidden = true; return } const f = P.focused(); if (f?.marking) return marking(f, false); if (at.view !== 'room') setView('room') }
addEventListener('keydown', (e) => { if (e.key === 'Escape') back(); if (looking && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) $(`#painting .tab button:nth-of-type(${e.key === 'ArrowLeft' ? 1 : 2})`).click() })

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
  if (f?.mark) { // the place is marked, so what should change is clear
    const part = f.mark.name
    M.said.push({ who: 'Person', text: `${words} (about “${part}” on “${f.title}”)`, end: 0 })
    M.settled()
    P.change(f, words, { part })
    marking(f, false)
    M.io.say(words, 'Person')
    return M.pressed(`They marked “${part}” on “${f.title}” and wrote: ${words}. You are applying that now. It takes about fifteen seconds and is not there yet.`, f)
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
  text(p.title || p.words, 40, 50, 30, '#17171c', 600)
  text(status(p)[1], 40, 82, 19, '#5b45c9')
  const big = looking && looking.p === p ? looking.n : null
  if (big !== null) { put(p.directions[big].picture64, 100, 105, 1000); text(`Painting ${big + 1}: ${p.directions[big].name}`, 640, 50, 22) } else if (choosing(p) || p.paintings) p.directions.forEach((d, i) => { put(d?.picture64, 30 + i * 385, 130, 370); text(`${i + 1}  ${d?.name ?? ''}`, 34 + i * 385, 392, 22, '#17171c', 600) })
  else if (P.shown(p)) {
    put(P.shown(p).shot, 100, 105, 1000)
    if (p.mark?.rect) { const [x, y, w, h] = p.mark.rect; g.strokeStyle = '#5b45c9'; g.lineWidth = 6; g.strokeRect(100 + x * 1000, 105 + y * 625, w * 1000, h * 625) }
  } else if (p.picked !== null) { put(p.directions[p.picked].picture64, 100, 105, 1000); text('This is still the painting. The page is being built.', 640, 82, 19, '#a3274f') } else p.lines.forEach((l, i) => text(l.text, 60, 160 + i * 48, 28))
  const rest = pieces.filter((x) => x !== p)
  if (choosing(p)) p.lines.forEach((l, i) => text(`· ${l.text}`, 40, 450 + i * 34, 21, '#5f5f69'))
  if (rest.length) text(`Also on the board: ${rest.map((x) => x.title).join(', ')}`, 640, 742, 16, '#5f5f69')
}
setInterval(() => { if (calling()) see() }, 300)

setRoom('office')
setView('room')
Object.assign(window, { board: { P, M, see, eye, setView, setRoom, draw } })
