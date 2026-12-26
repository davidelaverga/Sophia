// The board on the stage: pictures to look at, point at, change and choose from. Says what happened through `io`; knows nothing about topics.
import { H, W, WHOLE, board, canvas, changePart, changeWhole, changed, check, describe, draw, onChange, small, on, remove, takeBack, under, undoLayer } from './board.js'

/** Filled in by the page: settled() once no request is being worked out, note(text), tell(text, id), report(text, id) for results that may be spoken, talking(), post(path, body), choose(letter). */
export const io = {}
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props)
  n.append(...kids)
  return n
}
const handled = [] // what was already acted on, so it is not done twice

// ---- drawing the board
const place = (n, b) => Object.assign(n.style, { left: `${b.x0 * 100}%`, top: `${b.y0 * 100}%`, width: `${(b.x1 - b.x0) * 100}%`, height: `${(b.y1 - b.y0) * 100}%` })
const drag = el('div', { className: 'mark', hidden: true })
const big = el('div', { className: 'big' })
const chosen = (q) => board.selected.some((s) => s.name === q.name)
const waiting = { 'being drawn': 'Being drawn', 'first look': 'First look', failed: 'Did not work' }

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
  const others = board.selected.filter((q) => !p.parts.some((r) => r.name === q.name))
  for (const q of [...p.parts, ...others]) {
    const n = el('div', { className: 'spot', title: q.name })
    if (chosen(q)) n.dataset.on = ''
    place(n, q)
    kids.push(n)
  }
  kids.push(...p.jobs.map(working), drag)
  if (p.status !== 'ready') kids.push(el('p', { className: 'state' }, waiting[p.status]))
  big.replaceChildren(...kids)
}
function thumb(p) {
  const c = canvas(480, 320)
  if (p.base || p.status === 'first look') c.getContext('2d').drawImage(p.now, 0, 0, 480, 320)
  const state = p.jobs.length ? `${p.jobs.length} ${p.jobs.length === 1 ? 'change' : 'changes'} running` : waiting[p.status] ?? p.title
  const b = el('button', { className: 'thumb', onclick: () => show(p.letter) }, c, el('span', {}, el('b', {}, p.letter), ` ${state}`, ...(board.chosen === p.letter ? [el('em', {}, 'Chosen')] : [])))
  if (p.letter === board.large) b.setAttribute('aria-current', 'true')
  return b
}
function changes(p) {
  const row = el('div', { className: 'chips' })
  if (p.base) row.append(el('button', { className: 'choose', ariaPressed: String(board.chosen === p.letter), onclick: () => io.choose(p.letter) }, board.chosen === p.letter ? 'Chosen' : 'Choose this one'))
  for (const l of p.layers) row.append(el('button', { title: l.change, ariaLabel: `Undo ${l.part}`, onclick: () => undone(p, undoLayer(p, l)) }, `${l.part}`, el('i', {}, 'Undo')))
  if (p.earlier.length) row.append(el('button', { title: p.whole, ariaLabel: `Undo the change to ${WHOLE}`, onclick: () => undone(p, takeBack(p, [WHOLE])) }, WHOLE, el('i', {}, 'Undo')))
  if (p.layers.length || p.earlier.length) {
    const b = el('button', { className: 'hold' }, 'Hold to see the original')
    b.onpointerdown = () => big.classList.add('before')
    b.onpointerup = b.onpointerleave = () => big.classList.remove('before')
    row.append(b)
    if (p.first) { const c = canvas(); c.getContext('2d').drawImage(p.first, 0, 0); c.className = 'first'; big.prepend(c) }
  }
  return row
}
function paint(stage) {
  const all = [...board.pictures.values()]
  const p = board.pictures.get(board.large)
  stage.className = p ? 'one' : 'all'
  if (!p) return stage.replaceChildren(...all.map(thumb))
  paintBig(p)
  stage.replaceChildren(big, el('div', { className: 'side' }, changes(p), el('div', { className: 'strip' }, ...(all.length > 1 ? [...all.map(thumb), el('button', { className: 'allof', onclick: () => show(null) }, 'Side by side')] : []))))
}
/** Keeps `stage` showing the board. */
export function mount(stage) { onChange(() => paint(stage)) }

export function show(letter) {
  if (board.large !== letter) Object.assign(board, { large: letter, selected: [], pointer: null, trail: [] })
  changed()
}
function undone(p, done) {
  handled.length = 0 // what was undone may be asked for again
  io.note(`Undone in ${p.letter}: ${done.join(', ') || 'nothing'}`)
  io.tell(`The person undid the change to ${done.join(', ')} in ${p.letter}.`)
}

// ---- pointing: resting on a part, tapping it, or dragging a box around anything
let down = null
let areas = 0 // each gets a name of its own, so that a change to one does not stop the change to another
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
  if (down) { drag.hidden = false; place(drag, span(down, board.pointer)) }
}
big.onpointerleave = () => { board.pointer = null }
big.onpointerup = (e) => {
  const p = board.pictures.get(board.large)
  const box = span(down ?? at(e), at(e))
  const dragged = box.x1 - box.x0 > 0.02 && box.y1 - box.y0 > 0.02
  const q = dragged ? { name: `marked area ${++areas} on ${p.letter}`, ...box } : under(p, at(e))
  down = null
  drag.hidden = true
  if (!q) board.selected = []
  else if (e.shiftKey || e.metaKey || e.ctrlKey) board.selected = chosen(q) ? board.selected.filter((s) => s.name !== q.name) : [...board.selected, q]
  else board.selected = chosen(q) && board.selected.length === 1 && !dragged ? [] : [q]
  io.note(`Selected: ${board.selected.map((s) => s.name).join(', ') || 'nothing'}`)
  io.tell(board.selected.length ? `The person has selected ${board.selected.map((s) => s.name).join(' and ')} in ${p.letter}.` : 'Nothing is selected now.')
  changed()
}
setInterval(() => {
  const p = board.pictures.get(board.large)
  const name = p && board.pointer ? under(p, board.pointer)?.name ?? null : null
  if (name !== rest.name) rest = { name, since: performance.now() }
  else if (name && performance.now() - rest.since > 350) board.trail = [...board.trail.filter((t) => t.name !== name), { name, at: performance.now() }].slice(-4)
}, 100)

// ---- acting on what was asked
/** @param {{ conversation: string, latest: string, view: string, notes?: string }} asked @param {string | null} id
 * Works out what to do and starts it. The work itself goes on by itself, also while something else is on the stage. */
export async function act({ conversation, latest, view, notes }, id) {
  const large = board.pictures.get(board.large)
  const d = await io.post('/api/act', { conversation, latest, notes, board: describe(handled), views: [view, ...(large?.base ? [small(large.now)] : [])] })
  if (!d.actions.length) return io.report(io.talking() ? 'It is not clear what should change on the board, so nothing was changed. Ask them in a few words.' : 'I am not sure what to change. Say it another way?', id)
  io.note(`On the board: ${d.actions.map((a) => a.name.replaceAll('_', ' ')).join(', ')}`, { ms: d.ms, actions: d.actions })
  for (const a of d.actions) {
    const what = `${a.name} ${JSON.stringify(a.args)}`.slice(0, 400)
    if (a.name !== 'nothing_to_do') handled.push(what)
    // Only what is done or running is not done again. What did not work may be tried once more.
    const forget = () => { const i = handled.lastIndexOf(what); if (i >= 0) handled.splice(i, 1) }
    run(a, id).then((ok) => { if (ok === false) forget() }, (e) => {
      forget()
      io.note(`Something failed on the board: ${e.message}`)
      io.report(`That did not work: ${e.message}`, id)
    })
  }
}
/** Looks at a result before anyone hears about it, and tries a change once more if it is not right. */
async function looked({ go, picture, wish, part, again }) {
  let x = await go()
  if (x === false) return { stopped: true }
  for (let left = again ? 1 : 0; ; left--) {
    const p = picture()
    if (!p || !on(p)) return { stopped: true }
    const r = await check(p, wish, part, io.note).catch((e) => { io.note(`Could not look at the result: ${e.message}`); return null })
    if (!on(p) || x?.there?.() === false) return { stopped: true } // undone or taken off while it was looked at
    if (!r) return { unsure: true }
    if (r.ok) return { seen: r.seen }
    if (left <= 0) return { problem: r.problem ?? r.seen }
    if (p.jobs.some((j) => j.part === part)) return { stopped: true } // the person already asked for something else there
    io.note('Trying once more')
    try { x = await again(r.problem ?? r.seen) } catch (e) { return { problem: `${r.problem ?? r.seen} A second try did not work: ${e.message}` } }
    if (x === false) return { stopped: true }
  }
}
const short = (text) => (text.length > 160 ? `${text.slice(0, 157)}…` : text)
/** Follows a group of jobs: quiet word as each ends, one result when all have. */
async function together(jobs, id) {
  const results = [] // one place for each job, so that they are told in the order of the board
  let ended = 0
  await Promise.all(jobs.map(async (job, i) => {
    const { what } = job
    const is = (kind, text = what) => { results[i] = { kind, text, title: job.title ?? what, part: job.part }; ended++ }
    try {
      const r = await looked(job)
      if (r.stopped) return
      if (r.problem) is('wrong', `${what}: ${r.problem}`)
      else is(r.unsure ? 'unsure' : 'done', r.seen ? `${what} (asked for: “${short(job.wish)}” Really there now: “${short(r.seen)}”)` : what)
      if (!r.problem && !r.unsure && ended < jobs.length) io.tell(`Finished, checked and on the board: ${what}. The rest is still being worked on.`, id)
    } catch (e) {
      is('failed', `${what}: ${e.message}`)
      io.note(`Failed: ${what}: ${e.message}`)
    }
  }))
  // A newer wish for the same picture may have come in meanwhile. What is not there yet has to be named, or she counts it as done.
  await io.settled()
  const later = [...new Set(jobs.map((j) => j.picture()).filter(Boolean))].flatMap((p) => p.jobs.map((j) => ({ part: j.part, text: `${j.part} in ${p.letter} (“${j.change}”)` })))
  const still = later.length ? ` Still being worked on and not there yet: ${later.map((l) => l.text).join('; ')}.` : ''
  if (results.every((r) => !r || (r.kind === 'done' && later.some((l) => l.part === r.part)))) {
    if (results.some(Boolean) && io.talking()) io.tell(`One step is finished, but a newer wish for the same place is still being worked on. Do not say that it is done.${still}`, id)
    return
  }
  const [done, wrong, unsure, failed] = ['done', 'wrong', 'unsure', 'failed'].map((k) => results.filter((r) => r?.kind === k).map((r) => r.text))
  if (!results.some(Boolean)) return false
  if (!io.talking()) {
    // Read on screen, not spoken: the pictures say the rest.
    const names = (k) => results.filter((r) => k.includes(r?.kind)).map((r) => r.title)
    const good = names(['done', 'unsure']), odd = names(['wrong']), bad = names(['failed'])
    const and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0])
    return io.report([good.length && `On the board now: ${and(good)}.`, odd.length && `I would look at this again, it is not quite what you asked for: ${and(odd)}.`, bad.length && `This did not work: ${and(bad)}. Shall I try again?`].filter(Boolean).join(' '), id)
  }
  // What went wrong comes first, so that it is not lost when a message is long.
  const parts = [wrong.length && `On the board but not right: ${wrong.join('; ')} Do not call it done. Tell the person and offer another try.`, unsure.length && `On the board, but nobody has checked it: ${unsure.join('; ')}. Look at it yourself before you say anything about it.`, failed.length && `This did not work: ${failed.join('; ')}.`, still.trim(), done.length && `Finished, checked and on the board now: ${done.join('; ')}. Call only this done, and nothing else that was asked for.`].filter(Boolean)
  if (parts.length) io.report(parts.join(' '), id)
  return results.some((r) => r && r.kind !== 'failed')
}
/** A new picture has no letter until its drawing starts. */
function drawn(x) {
  let p = null
  return { picture: () => p, go: async () => { p = await draw(x, io.note) } }
}
async function run({ name, args }, id) {
  const p = board.pictures.get(args.letter)
  if (name === 'draw_pictures') {
    const jobs = args.pictures.map((x) => ({ what: `a new picture, ${x.title}`, title: x.title, wish: x.description, ...drawn(x) }))
    const going = together(jobs, id) // letters are given out as the drawing starts
    show(args.pictures.length === 1 ? [...board.pictures.keys()].at(-1) : null)
    io.tell(`Just started, not ready: ${args.pictures.map((x) => x.title).join(', ')}.`, id)
    return going
  }
  if (name === 'show') { show(p ? args.letter : null); return io.tell(p ? `Picture ${args.letter} is shown large.` : 'All pictures are shown.', id) }
  if (name === 'remove_pictures') {
    for (const l of args.letters) if (board.pictures.has(l)) remove(board.pictures.get(l))
    if (!board.pictures.has(board.chosen)) board.chosen = null
    show(board.pictures.has(board.large) ? board.large : null)
    return io.report(`Taken off the board: ${args.letters.join(', ')}.`, id)
  }
  if (name === 'nothing_to_do') return io.report(`Nothing was changed. ${args.why}`, id)
  if (!p?.base) { io.report(`Picture ${args.letter} is not finished, so nothing was changed yet.`, id); return false }
  show(args.letter)
  if (name === 'take_back') {
    const done = takeBack(p, args.parts)
    handled.length = 0
    io.note(`Taken back in ${p.letter}: ${done.join(', ') || 'nothing'}`)
    return io.report(done.length ? `Taken back in ${p.letter}: ${done.join(', ')}.` : 'There was nothing to take back.', id)
  }
  if (name === 'change_whole_picture') {
    io.tell(`Changing all of ${p.letter} has started, not finished.`, id)
    return together([{ what: `the change to all of ${p.letter}`, wish: args.change, picture: () => p, go: () => changeWhole(p, args.change, io.note) }], id)
  }
  io.tell(`Started in ${p.letter}, not finished: ${args.changes.map((c) => c.part).join(', ')}. Everything else stays as it is.`, id)
  board.selected = []
  return together(args.changes.map((c) => ({ what: `${c.part} in ${p.letter}`, title: `the ${c.part.replace(/^the /i, '')} in ${p.letter}`, wish: `${c.part}: ${c.change}`, part: c.part, picture: () => p, go: () => changePart(p, c, io.note), again: (problem) => changePart(p, { ...c, change: `${c.change} An earlier try went wrong, avoid this: ${problem}` }, io.note, p.layers.findLast((l) => l.part === c.part)) })), id)
}

// ---- what others get to know about the board
const busy = (p) => (p.jobs.length ? `being changed: ${p.jobs.map((j) => j.part).join(', ')}` : p.status === 'ready' ? '' : p.status)
export const state = () => ({ large: board.large, selected: board.selected.map((s) => s.name), pictures: [...board.pictures.values()].map((p) => ({ letter: p.letter, title: p.title, chosen: board.chosen === p.letter, busy: busy(p) })) })
export const summary = () => [...board.pictures.values()].map((p) => `${p.letter} “${p.title}”${board.chosen === p.letter ? ', chosen' : ''}`).join('; ')
export const large = () => { const p = board.pictures.get(board.large); return p?.base ? small(p.now) : null }
export { board, changed, onChange }
