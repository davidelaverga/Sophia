import { H, W, board, canvas, changePart, changeWhole, changed, check, describe, draw, keep, onChange, post, small, takeBack, under } from './board.js'
import { calling, end, start, talking, tell as toSophia } from './call.js'
import { eye, look } from './eye.js'

const $ = (id) => document.getElementById(id)
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props)
  n.append(...kids)
  return n
}
const lines = [] // what was said: { who, text, at, end }
const notes = [] // what happened: { t, what, ms? }
const handled = [] // what was already acted on, so it is not done twice
const from = performance.now()
const now = () => Math.round(performance.now() - from)

function note(what, extra = {}) {
  notes.push({ t: now(), what, ...extra })
  if (what === 'View sent') return
  $('log').append(el('li', {}, `${(now() / 1000).toFixed(1)} s: ${what}${extra.ms ? `, took ${(extra.ms / 1000).toFixed(1)} s` : ''}`))
}
async function tell(content, id = null, aloud = false) {
  if (talking()) {
    await toSophia(content, id, aloud)
    note(aloud ? 'Sophia was given a result to say' : 'Sophia was told quietly', { content })
  } else if (aloud) {
    lines.push({ who: 'Sophia', text: content })
    $('said').textContent = content
  }
}

// ---- the board on the page
const place = (n, b) => Object.assign(n.style, { left: `${b.x0 * 100}%`, top: `${b.y0 * 100}%`, width: `${(b.x1 - b.x0) * 100}%`, height: `${(b.y1 - b.y0) * 100}%` })
const drag = el('div', { className: 'mark', hidden: true })
const big = el('div', { className: 'big' })
const chosen = (q) => board.selected.some((s) => s.name === q.name)

function working(j) {
  const n = el('div', { className: 'work' }, el('span', {}, j.waiting ? `${j.part}: next` : `Changing ${j.part}`))
  place(n, j)
  if (j.look) {
    const [x0, y0, x1, y1] = [j.x0 * W, j.y0 * H, j.x1 * W, j.y1 * H].map(Math.round)
    const c = canvas(Math.max(1, x1 - x0), Math.max(1, y1 - y0))
    c.getContext('2d').drawImage(j.look, -x0, -y0)
    n.prepend(c)
  }
  return n
}
function paintBig(p) {
  const kids = [p.now]
  p.now.className = p.status === 'ready' ? '' : 'early'
  for (const q of p.parts) {
    const n = el('div', { className: 'part', title: q.name })
    if (chosen(q)) n.dataset.on = ''
    place(n, q)
    kids.push(n)
  }
  for (const q of board.selected) if (!p.parts.some((r) => r.name === q.name)) {
    const n = el('div', { className: 'part' })
    n.dataset.on = ''
    place(n, q)
    kids.push(n)
  }
  kids.push(...p.jobs.map(working), drag)
  if (p.status !== 'ready') kids.push(el('p', { className: 'state' }, p.status === 'failed' ? 'This one did not work' : p.status === 'first look' ? 'First look' : 'Being drawn'))
  big.replaceChildren(...kids)
}
function thumb(p) {
  const c = canvas(480, 320)
  if (p.base || p.status === 'first look') c.getContext('2d').drawImage(p.now, 0, 0, 480, 320)
  const state = p.jobs.length ? `${p.jobs.length} ${p.jobs.length === 1 ? 'change' : 'changes'} running` : p.status === 'ready' ? p.title : { 'being drawn': 'Being drawn', 'first look': 'First look', failed: 'Did not work' }[p.status]
  const b = el('button', { className: 'thumb', onclick: () => show(p.letter) }, c, el('span', {}, el('b', {}, p.letter), ` ${state}`))
  if (p.letter === board.large) b.setAttribute('aria-current', 'true')
  return b
}
function changes(p) {
  const row = el('div', { className: 'chips' })
  for (const l of p.layers) row.append(el('button', { title: l.change, ariaLabel: `Undo ${l.part}`, onclick: () => undo(p, [l.part]) }, `${l.part}`, el('i', {}, 'Undo')))
  if (p.layers.length) {
    const b = el('button', { className: 'hold' }, 'Hold to see the original')
    b.onpointerdown = () => big.classList.add('before')
    b.onpointerup = b.onpointerleave = () => big.classList.remove('before')
    row.append(b)
    if (p.first) { const c = canvas(); c.getContext('2d').drawImage(p.first, 0, 0); c.className = 'first'; big.prepend(c) }
  }
  return row
}
function paint() {
  const all = [...board.pictures.values()]
  const p = board.pictures.get(board.large)
  $('stage').className = p ? 'one' : 'all'
  if (!all.length) return $('stage').replaceChildren(el('p', { className: 'empty' }, 'Nothing drawn yet. Ask for any picture, in any style.'))
  if (!p) return $('stage').replaceChildren(...all.map(thumb))
  paintBig(p)
  const strip = el('div', { className: 'strip' }, ...(all.length > 1 ? all.map(thumb) : []))
  $('stage').replaceChildren(big, el('div', { className: 'side' }, changes(p), strip))
}
onChange(paint)

function show(letter) {
  if (board.large !== letter) Object.assign(board, { large: letter, selected: [], pointer: null, trail: [] })
  changed()
}
function undo(p, names) {
  const done = takeBack(p, names)
  note(`Undone in ${p.letter}: ${done.join(', ') || 'nothing'}`)
  tell(`The person undid the change to ${done.join(', ')} in ${p.letter}.`)
}

// ---- pointing: resting on a part, tapping it, or dragging a box around anything
let down = null
let rest = { name: null, since: 0 }
const at = (e) => {
  const r = big.getBoundingClientRect()
  const c = (v) => Math.min(1, Math.max(0, v))
  return { x: c((e.clientX - r.left) / r.width), y: c((e.clientY - r.top) / r.height) }
}
const span = (a, b) => ({ x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) })
big.onpointerdown = (e) => { down = at(e); big.setPointerCapture(e.pointerId); e.preventDefault() }
big.onpointermove = (e) => {
  board.pointer = at(e)
  if (down) {
    drag.hidden = false
    place(drag, span(down, board.pointer))
  }
}
big.onpointerleave = () => { board.pointer = null }
big.onpointerup = (e) => {
  const p = board.pictures.get(board.large)
  const box = span(down ?? at(e), at(e))
  const dragged = box.x1 - box.x0 > 0.02 && box.y1 - box.y0 > 0.02
  const q = dragged ? { name: `the area marked on ${p.letter}`, ...box } : under(p, at(e))
  down = null
  drag.hidden = true
  if (!q) board.selected = []
  else if (e.shiftKey || e.metaKey || e.ctrlKey) board.selected = chosen(q) ? board.selected.filter((s) => s.name !== q.name) : [...board.selected, q]
  else board.selected = chosen(q) && board.selected.length === 1 && !dragged ? [] : [q]
  note(`Selected: ${board.selected.map((s) => s.name).join(', ') || 'nothing'}`)
  tell(board.selected.length ? `The person has selected ${board.selected.map((s) => s.name).join(' and ')} in ${p.letter}.` : 'Nothing is selected now.')
  changed()
}
setInterval(() => {
  const p = board.pictures.get(board.large)
  const name = p && board.pointer ? under(p, board.pointer)?.name ?? null : null
  if (name !== rest.name) rest = { name, since: performance.now() }
  else if (name && performance.now() - rest.since > 350) board.trail = [...board.trail.filter((t) => t.name !== name), { name, at: performance.now() }].slice(-4)
}, 100)

// ---- acting on what was asked
let deciding = Promise.resolve()
let decidedOn = null // what the person had said at the last decision
/** One decision at a time, so each knows what the one before it started. The work itself still runs side by side. */
function handle(id = null) {
  const mine = deciding.then(() => decide(id))
  deciding = mine.catch(() => {})
  return mine.then((go) => go?.())
}
const asked = () => lines.filter((l) => l.who === 'Person').map((l) => l.text).join('\n')
async function decide(id) {
  if (id && decidedOn === asked()) {
    note('The same request came twice; the second was ignored')
    tell('This request is already being worked on. Nothing new was started.', id)
    return
  }
  const words = asked()
  const large = board.pictures.get(board.large)
  const snapshot = describe(handled)
  look()
  const d = await post('/api/decide', {
    conversation: lines.slice(-14).map((l) => `${l.who}: ${l.text.trim()}`).join('\n'),
    board: snapshot,
    views: [eye.toDataURL('image/jpeg', 0.85), ...(large?.base ? [small(large.now)] : [])],
  })
  note(`Decided: ${d.actions.map((a) => a.name.replaceAll('_', ' ')).join(', ')}`, { ms: d.ms, actions: d.actions })
  for (const a of d.actions) if (a.name !== 'nothing_to_do') handled.push(`${a.name} ${JSON.stringify(a.args)}`.slice(0, 400))
  decidedOn = words
  return () => Promise.all(d.actions.map((a) => run(a, id)))
}
/** Looks at a result before anyone hears about it, and tries a change once more if it is not right. */
async function looked({ go, picture, wish, part, again }) {
  let x = await go()
  if (x === false) return { stopped: true }
  for (let left = again ? 1 : 0; ; left--) {
    const p = picture()
    if (!p || !board.pictures.has(p.letter)) return { stopped: true }
    const r = await check(p, wish, part, note).catch((e) => { note(`Could not look at the result: ${e.message}`); return null })
    if (!r) return { unsure: true }
    if (r.ok) return {}
    if (left <= 0) return { problem: r.problem ?? r.seen }
    if (p.jobs.some((j) => j.part === part)) return { stopped: true } // the person already asked for something else there
    note('Trying once more')
    x = await again(r.problem ?? r.seen)
    if (x === false) return { stopped: true }
  }
}
/** Follows a group of jobs: quiet word as each ends, one spoken result when all have. */
async function together(jobs, id) {
  const done = []
  const failed = []
  const wrong = []
  const unsure = []
  await Promise.all(jobs.map(async (job) => {
    const { what } = job
    try {
      const r = await looked(job)
      if (r.stopped) return
      if (r.problem) wrong.push(`${what}: ${r.problem}`)
      else if (r.unsure) unsure.push(what)
      else done.push(what)
      if (!r.problem && !r.unsure && done.length + failed.length + wrong.length + unsure.length < jobs.length) tell(`Finished, checked and on screen: ${what}. The rest is still being worked on.`, id)
    } catch (e) {
      failed.push(what)
      note(`Failed: ${what}: ${e.message}`)
    }
  }))
  const parts = [done.length && `Finished, checked and on screen now: ${done.join('; ')}.`, wrong.length && `On screen but not right: ${wrong.join('; ')}${talking() ? ' Do not call it done. Tell the person and offer another try.' : ''}`, unsure.length && `On screen, but nobody has checked it: ${unsure.join('; ')}.${talking() ? ' Look at it yourself before you say anything about it.' : ''}`, failed.length && `This did not work: ${failed.join('; ')}.`].filter(Boolean)
  if (parts.length) await tell(parts.join(' '), null, true)
}
/** A new picture has no letter until its drawing starts. */
function drawn(x) {
  let p = null
  return { picture: () => p, go: async () => { p = await draw(x, note) } }
}
async function run({ name, args }, id) {
  const p = board.pictures.get(args.letter)
  if (name === 'draw_pictures') {
    const jobs = args.pictures.map((x) => ({ what: `a new picture, ${x.title}`, wish: x.description, ...drawn(x) }))
    const going = together(jobs, id) // letters are given out as the drawing starts
    show(args.pictures.length === 1 ? [...board.pictures.keys()].at(-1) : null)
    tell(`Just started, not ready: ${args.pictures.map((x) => x.title).join(', ')}.`, id)
    return going
  }
  if (name === 'show') { show(args.letter && p ? args.letter : null); return tell(p ? `Picture ${args.letter} is shown large.` : 'All pictures are shown.', id, !talking()) }
  if (name === 'remove_pictures') {
    for (const l of args.letters) board.pictures.delete(l)
    show(board.pictures.has(board.large) ? board.large : [...board.pictures.keys()].at(-1) ?? null)
    return tell(`Taken off the board: ${args.letters.join(', ')}.`, id, !talking())
  }
  if (name === 'nothing_to_do') return tell(`Nothing was changed. ${args.why}`, id, !talking())
  if (!p?.base) return tell(`Picture ${args.letter} is not finished, so nothing was changed yet.`, id, true)
  show(args.letter)
  if (name === 'take_back') {
    const done = takeBack(p, args.parts)
    note(`Taken back in ${p.letter}: ${done.join(', ') || 'nothing'}`)
    return tell(done.length ? `Taken back in ${p.letter}: ${done.join(', ')}.` : 'There was nothing to take back.', id, true)
  }
  if (name === 'change_whole_picture') {
    tell(`Changing all of ${p.letter} has started, not finished.`, id)
    return together([{ what: `the change to all of ${p.letter}`, wish: args.change, picture: () => p, go: () => changeWhole(p, args.change, note) }], id)
  }
  tell(`Started in ${p.letter}, not finished: ${args.changes.map((c) => c.part).join(', ')}. Everything else stays as it is.`, id)
  board.selected = []
  return together(args.changes.map((c) => ({ what: `${c.part} in ${p.letter}`, wish: `${c.part}: ${c.change}`, part: c.part, picture: () => p, go: () => changePart(p, c, note), again: (problem) => changePart(p, { ...c, change: `${c.change} An earlier try went wrong, avoid this: ${problem}` }, note, p.layers.findLast((l) => l.part === c.part)) })), id)
}
const oops = (e) => { note(`Something failed: ${e.message}`); $('said').textContent = `That did not work. ${e.message}` }

// ---- the call
const on = {
  note,
  state: (text) => { $('said').textContent = text },
  task: (id) => { note('Sophia handed over a task'); handle(id).catch((e) => { oops(e); tell(`That did not work: ${e.message}`, id, true) }) },
  words(who, e) {
    const last = lines.at(-1)
    if (last?.who === who && e.start_ms - last.end < 1500) Object.assign(last, { text: last.text + e.delta, end: e.end_ms })
    else lines.push({ who, text: e.delta, end: e.end_ms, at: now() })
    $(who === 'Sophia' ? 'said' : 'heard').textContent = who === 'Sophia' ? lines.at(-1).text : `You: “${lines.at(-1).text.trim()}”`
    if (talking()) $('orb').dataset.live = ''
  },
  ended(why) {
    delete $('orb').dataset.live
    $('talk').textContent = 'Start talking'
    $('said').textContent = why
    note('The call ended')
    post('/api/ended', {}).then(() => post('/api/notes', { notes, lines, pictures: keep() })).catch(() => {})
  },
}
$('talk').onclick = async () => {
  if (calling()) return end(on)
  $('talk').disabled = true
  await start(on)
  $('talk').disabled = false
  if (calling()) $('talk').textContent = 'End the call'
}
$('type').onsubmit = (e) => {
  e.preventDefault()
  const text = $('words').value.trim()
  if (!text) return
  $('words').value = ''
  lines.push({ who: 'Person', text, at: now() })
  $('heard').textContent = `You: “${text}”`
  note(`You typed: ${text}`)
  handle().catch(oops)
}
$('view').append(eye)
$('sees').ontoggle = () => look()
setInterval(() => { if ($('sees').open && !calling()) look() }, 500)
paint()
