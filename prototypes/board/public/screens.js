// The screens: written word by word in front of you, then checked, looked at and repaired. All of them share one look that can be changed at once.
import { adopt, contrast, draft, far, frame, icons, rgb, values, vars } from '/kit.mjs'
import { $, ask, el, fontAt, fonts, icon, lines, plural, set, stage } from '/ui.js'

export const MODEL = { sol: 'GPT-6.2 Sol', astra: 'GPT-6.3 Astra' }
const cells = new Map()
const bar = $('#bar') // it moves between the page and the large view
let run = null
const seconds = (ms) => `${Math.round(ms / 1000)} s`

// ---------- the shared look ----------
let look = null
let style = {}
const before = []
const RATIO = (l) => (l.shape.control > 0 ? Math.min(2, Math.max(1, l.shape.panel / l.shape.control)) : 1.4)
/** The look with what was changed by hand. */
export const tuned = (l, s = style) => ({ ...l, colours: { ...l.colours, ...(s.accent && { accent: s.accent }) }, shape: { ...l.shape, ...(s.corners != null && { control: s.corners, panel: Math.round(s.corners * RATIO(l)) }) }, density: s.density ?? l.density, type: { ...l.type, size: s.size ?? l.type.size } })
const listeners = new Set()
export const onStyle = (f) => listeners.add(f)
const values1 = () => vars(values(tuned(look)), fonts)
function paint() {
  const m = { vars: values1() }
  for (const c of cells.values()) if (!c.plain) postAll(c, m)
  if (large?.cell && !large.cell.plain) large.stage.post(m)
  listeners.forEach((f) => f(m))
  drawBar()
}
function change(what) { before.push(style); style = { ...style, ...what }; paint() }

/** Tells this part which look the next screens will have. A new look starts without changes by hand. */
export function useLook(l) {
  if (JSON.stringify(l) === JSON.stringify(look)) return
  look = l
  style = {}
  before.length = 0
}
function accents() {
  const out = []
  const { ground, surface } = values(look).colours
  // A colour that disappears on the ground cannot be an accent.
  const add = (c) => { if (c && rgb(c) && (!out.length || (contrast(c, ground) > 1.7 && contrast(c, surface) > 1.7)) && out.every((x) => far(x, c) > 0.09)) out.push(c.toLowerCase()) }
  add(look.colours.accent); add(look.colours.second)
  for (const c of run?.colours ?? []) add(c)
  for (const c of ['#2f6df6', '#0f8a6a', '#d1477a', '#7a4fd6']) add(c)
  return out.slice(0, 6)
}
let sliding = false
function drawBar() {
  if (sliding) return // the slider keeps the finger
  const t = tuned(look)
  const steps = (label, key, now, names) => el('div', { class: 'steps', role: 'group', 'aria-label': label }, el('span', { class: 'small soft' }, label), Object.entries(names).map(([k, w]) => el('button', { type: 'button', 'aria-pressed': String(now === k), onclick: () => change({ [key]: k }) }, w)))
  const corner = el('input', { type: 'range', min: 0, max: 28, step: 1, 'aria-label': 'Corners', value: String(Math.min(28, t.shape.control)) })
  corner.addEventListener('pointerdown', () => { before.push(style); sliding = true })
  corner.addEventListener('input', () => { if (!sliding) before.push(style); style = { ...style, corners: Number(corner.value) }; const was = sliding; sliding = true; paint(); sliding = was })
  corner.addEventListener('change', () => { sliding = false; drawBar() })
  bar.replaceChildren(
    el('div', { class: 'bar-title' }, el('b', null, 'The look they share'), el('span', { class: 'small soft' }, 'Changes all at once, no model')),
    el('div', { class: 'dabs', role: 'group', 'aria-label': 'Accent' }, el('span', { class: 'small soft' }, 'Accent'), accents().map((c) => el('button', { type: 'button', 'aria-label': `Accent ${c}`, 'aria-pressed': String(t.colours.accent.toLowerCase() === c), style: { '--c': c }, onclick: () => change({ accent: c }) }))),
    el('label', { class: 'range' }, el('span', { class: 'small soft' }, 'Corners'), corner),
    steps('Density', 'density', t.density, { compact: 'Tight', regular: 'Normal', airy: 'Airy' }),
    steps('Text', 'size', t.type.size, { small: 'Small', regular: 'Normal', large: 'Large' }),
    el('button', { class: 'button quiet', type: 'button', disabled: !before.length, onclick: () => { style = before.pop() ?? {}; paint() } }, icon('undo-2'), 'Undo'))
}

// ---------- one screen in the grid ----------
const html = (c, body = c.done?.body, page = '') => (c.plain ? c.done.html : frame({ look: tuned(look), body, fonts, at: fontAt, from: location.origin, title: c.title, page, places: c.places }))
/** Shows a screen in its place, every page in a frame of its own. */
function showAll(c, body) { c.stages.forEach((s, i) => s.show(html(c, body, c.pages[i] ?? ''))) }
const EMPTY = (c) => (c.pages.length > 1 ? c.pages.map((p) => `<section data-page="${p.replace(/["<>&]/g, ' ')}"></section>`).join('') : '')
const postAll = (c, m) => c.stages.forEach((s) => s.post(m))
export const failed = () => [...cells.values()].filter((c) => !c.done).map((c) => ({ id: c.id, title: c.title, why: c.error ?? c.state }))
function makeCell(job, plan) {
  const c = { id: job.id, model: job.model, plain: Boolean(job.plain), title: job.plain ? 'Without our instructions' : job.direction.name, device: plan.device, stage: stage(plan.device), words: '', state: 'waiting', away: new Set(), parts: [], log: [], places: null }
  c.note = el('span', { class: 'note' })
  c.result = el('span', { class: 'result' })
  c.open = el('button', { class: 'open', type: 'button', 'aria-label': `Open “${c.title}” by ${MODEL[c.model]} large`, disabled: true, onclick: () => openLarge(c) }, el('span', null, icon('maximize-2'), 'Open'))
  c.pages = !c.plain && run.shared.pages?.length > 1 ? run.shared.pages : ['']
  c.stages = c.pages.map((p, i) => (i ? stage(plan.device) : c.stage))
  c.stage.box.append(c.open)
  c.stages.slice(1).forEach((s, i) => s.box.append(el('button', { class: 'open', type: 'button', 'aria-label': `Open the page “${c.pages[i + 1]}” of “${c.title}” large`, onclick: () => c.done && openLarge(c, c.pages[i + 1]) }, el('span', null, icon('maximize-2'), 'Open'))))
  c.el = el('figure', { class: `cell${c.pages.length > 1 ? ' pages' : ''}` }, c.pages.length > 1 ? el('div', { class: 'pages' }, c.stages.map((s, i) => el('div', null, s.box, el('small', null, c.pages[i])))) : c.stage.box, el('figcaption', null, el('b', null, MODEL[c.model]), c.note, c.result))
  // Until there is something to see, the screen shows its own ground and the name of its direction.
  if (job.paintings) { c.places = Object.fromEntries(job.paintings.map((p) => [p.page, p.painting])); showAll(c, EMPTY(c)) } // the painting stands there until its place is cleared
  else for (const s of c.stages) s.show(c.plain ? adopt({ html: '<body style="margin:0;height:100vh;display:grid;place-items:center;background:#f4f4f6;color:#5d5d66;font:500 22px system-ui"><p>Without our instructions</p></body>', fonts, at: fontAt, from: location.origin })
    : frame({ look: tuned(look), body: `<style>.start{height:100%;display:grid;place-content:center;justify-items:center;gap:var(--s4)}.start b{width:64px;height:4px;background:var(--accent)}</style><div class="start"><h1></h1><b></b></div>`.replace('<h1></h1>', `<h1>${c.title.replace(/[<>&]/g, ' ')}</h1>`), fonts, at: fontAt, from: location.origin }))
  cells.set(c.id, c)
  return c
}
const BUSY = ['waiting', 'clearing', 'writing', 'looking']
const left = (f) => f.faults.length
const HOW = { yes: ['check', 'Kept'], partly: ['minus', 'Partly'], no: ['x', 'Missed'] }
const keptOf = (c) => `${c.kept.filter((k) => k.kept === 'yes').length} of ${plural(c.kept.length, 'instruction')} kept`
function say(c) {
  const now = performance.now() - run.started
  if (c.state === 'waiting') c.note.textContent = now > 4000 ? `Waiting for its turn, ${seconds(now)}` : 'Starting'
  else if (c.state === 'clearing') c.note.textContent = `Taking the interface out of the painting, ${seconds(now)}`
  else if (c.state === 'writing') c.note.textContent = `Writing, ${seconds(now)}`
  else if (c.state === 'looking') c.note.textContent = `Written after ${seconds(c.wrote)}, now Sophia looks at it`
  else if (c.state === 'error') { c.note.textContent = 'Not finished'; c.result.textContent = c.error }
  else if (c.state === 'stopped') c.note.textContent = 'Stopped'
  else {
    c.note.textContent = c.wrote ? `Written after ${seconds(c.wrote)}, ready after ${seconds(c.at)}` : `Ready after ${seconds(c.at)}`
    const n = left(c.done.found)
    if (c.kept) c.result.replaceChildren(el('b', null, keptOf(c)), n ? `, ${plural(n, 'fault')}` : '')
    else if (run.asks.length && c.kept === undefined) c.result.textContent = 'Checking your instructions'
    else c.result.textContent = c.plain ? `Not repaired, ${n ? `${plural(n, 'fault')} found` : 'no fault found'}` : n ? `${plural(n, 'fault')} left` : c.done.seen.repaired ? `${plural(c.done.seen.repaired, 'repair')} made` : 'No fault found'
  }
  c.el.dataset.state = c.state
}
let nextDraft = 0
function showDrafts() {
  const t = performance.now()
  if (t < nextDraft) return
  nextDraft = t + 450
  for (const c of cells.values()) if (c.state === 'writing' && c.fresh) { c.fresh = false; const d = draft(c.words); if (/<(?!style)[a-z]/i.test(d.replace(/<style[\s\S]*?<\/style>/gi, ''))) postAll(c, { draft: icons(d, set) }) }
}

/** Writes all screens. Everything is shown as it arrives. */
export async function start({ shared, jobs, plan, asks, facts, colours, asked }, signal) {
  closeLarge()
  cells.clear()
  run = { started: asked, facts, colours, plan, asks, shared }
  $('#screens').hidden = false
  const rows = plan.directions.map((d, i) => [d.name, d.idea, jobs.filter((j) => j.direction === d), i + 1])
  const plain = jobs.filter((j) => j.plain)
  if (plain.length) rows.push(['Without our instructions', 'The same model, what you brought and your words, and nothing else: no list, no direction and no repair.', plain, null])
  $('#rows').replaceChildren(...rows.map(([name, idea, js, n]) => el('section', { class: `rows${n ? '' : ' plain'}` }, el('header', null, el('h3', null, n && el('span', { class: 'n' }, String(jobs.find((j) => j.direction === plan.directions[n - 1])?.number ?? n)), name), el('p', { class: 'soft' }, idea)), el('div', { class: `pair ${plan.device}${js.length === 1 && !(run.shared.pages?.length > 1) && plan.directions.length > 1 ? ' single' : js.length === 1 ? ' wide' : ''}` }, js.map((j) => makeCell(j, plan).el)))))
  drawBar()
  const clock = setInterval(() => { for (const c of cells.values()) if (BUSY.includes(c.state)) say(c); showDrafts(); how() }, 250)
  how()
  try {
    for await (const l of lines('screens', { shared, jobs: jobs.map((j) => ({ ...j, title: undefined })) }, signal)) {
      if (l.error && !l.id) throw new Error(l.error)
      const c = cells.get(l.id)
      if (!c) continue
      if (l.word) { if (c.state === 'waiting' || c.state === 'clearing') c.state = 'writing'; c.words += l.word; c.fresh = true }
      else if (l.stage === 'clearing') c.state = 'clearing'
      else if (l.places) { c.places = l.places; showAll(c, EMPTY(c)) }
      else if (l.stage) { c.state = l.stage; c.wrote = performance.now() - run.started; showAll(c, l.body) }
      else if (l.error) { c.state = 'error'; c.error = l.error; say(c) }
      else if (l.done) {
        c.done = l.done
        c.at = performance.now() - run.started
        c.state = 'done'
        c.parts = l.done.found.parts
        c.open.disabled = false
        say(c)
        showAll(c)
      } else if ('kept' in l) { c.kept = l.kept; c.why = l.why; say(c); if (large?.cell === c) openLarge(c, large.page) }
    }
  } finally {
    clearInterval(clock)
    for (const c of cells.values()) if (BUSY.includes(c.state)) { c.state = signal.aborted ? 'stopped' : 'error'; c.error ??= 'The connection broke off.'; say(c) }
    how()
  }
  return [...cells.values()].filter((c) => c.done).map((c) => ({ id: c.id, title: c.title, model: MODEL[c.model], plain: c.plain, places: c.places, writtenMs: Math.round(c.wrote ?? c.at), readyMs: Math.round(c.at), ...c.done, kept: c.kept ?? null, changes: c.log.map(({ words, did }) => ({ words, did })) }))
}
function how() {
  const all = [...cells.values()]
  const done = all.filter((c) => c.done)
  const first = done.filter((c) => !c.plain).sort((a, b) => a.at - b.at)[0]
  const busy = all.some((c) => BUSY.includes(c.state))
  const words = `${run.shared.redo?.length || run.shared.own?.includes(run.plan.product) || run.shared.wish.includes(run.plan.product) ? '' : `${run.plan.product} is an invented name. `}${first ? `The first screen worked after ${seconds(first.wrote)} and was looked at and repaired after ${seconds(first.at)}` : `${seconds(performance.now() - run.started)} since you pressed the button`}${busy ? `, ${done.length} of ${all.length} are ready.` : first ? '.' : '.'}`
  if ($('#how').textContent !== words) $('#how').textContent = words
}

// ---------- one screen, large ----------
let large = null
const dialog = $('#large')
const order = () => [...cells.values()].filter((c) => c.done)
function step(by) { const all = order(); const i = all.indexOf(large.cell); openLarge(all[(i + by + all.length) % all.length]) }
function closeLarge() { if (dialog.open) dialog.close() }
dialog.addEventListener('close', () => { $('#bar-slot').append(bar); const c = large?.cell; large = null; c?.open.focus() })
dialog.addEventListener('keydown', (e) => { if (large && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); step(e.key === 'ArrowLeft' ? -1 : 1) } })

function openLarge(c, page = c.pages[0]) {
  const s = stage(c.device)
  large = { cell: c, stage: s, page }
  const f = c.done.found
  const parts = el('ul', { class: 'parts' })
  large.parts = parts
  const facts = c.plain ? [] : f.facts.map((n) => [n, run.facts[n - 1]]).filter(([, x]) => x).sort((a, b) => a[0] - b[0])
  const line = (x) => el('li', null, el('b', null, [x.page, x.part].filter(Boolean).join(', ') + (x.page || x.part ? ': ' : '')), x.text && x.kind !== 'another colour' ? `“${x.text}” ` : '', x.what, x.times > 1 ? ` (${x.times} times)` : '')
  const panel = el('aside', null,
    c.kept && el('section', null, el('h4', null, `Your instructions: ${keptOf(c).replace(/ instructions?/, '')}`), el('ul', { class: 'kept' }, c.kept.map((k) => el('li', { class: k.kept ?? '' }, icon(HOW[k.kept]?.[0] ?? 'circle-help'), el('div', null, el('span', { class: 'sr' }, `${HOW[k.kept]?.[1] ?? 'Not checked'}: `), k.text, el('small', null, k.where)))))),
    !c.plain && changeForm(c),
    el('section', null, el('h4', null, 'Its parts'), el('p', { class: 'small soft' }, c.plain ? 'Without our instructions the parts of a screen have no names, so nothing can be shown, hidden or changed by name.' : 'Point at one to see it. Press the eye to hide it.'), parts),
    el('section', null, el('h4', null, 'What was found'),
      c.done.seen?.seen && el('p', { class: 'small' }, `Sophia looked at it: ${c.done.seen.seen}`),
      c.done.seen?.repaired > 0 ? el('p', { class: 'small' }, el('b', null, `${plural(c.done.seen.repaired, 'repair')}: `), c.done.seen.problem ?? 'small faults that were measured') : c.done.seen?.problem && el('p', { class: 'small' }, el('b', null, 'Still open: '), c.done.seen.problem),
      f.faults.length ? el('ul', { class: 'found' }, f.faults.map(line)) : el('p', { class: 'small' }, 'The check finds no fault.'),
      f.signs.length > 0 && el('details', null, el('summary', null, `${plural(f.signs.length, 'thing')} worth a look`), el('ul', { class: 'found' }, f.signs.map(line))),
      f.pressed && el('p', { class: 'small soft' }, `${f.pressed.works} of ${f.pressed.of} controls change something when they are pressed.`)),
    !c.plain && el('section', null, el('h4', null, 'Facts on this screen'), facts.length ? el('ul', { class: 'used' }, facts.map(([n, x]) => el('li', { onpointerenter: () => s.post({ fact: n }), onpointerleave: () => s.post({ fact: null }) }, el('span', null, x.text), el('small', null, `p. ${x.page}`)))) : el('p', { class: 'small soft' }, 'None. All of its content is an example.')),
    el('section', null, el('h4', null, 'How long it took'), el('p', { class: 'small' }, c.plain ? `Ready after ${seconds(c.at)}.` : `Written after ${seconds(c.wrote)}, then looked at and repaired. Ready after ${seconds(c.at)}.`)))
  dialog.replaceChildren(
    el('div', { class: 'large-main' },
      el('header', null, el('div', null, el('h3', null, c.title), el('span', { class: 'soft' }, MODEL[c.model])), el('div', { class: 'moves' }, el('button', { class: 'round', type: 'button', 'aria-label': 'The one before', onclick: () => step(-1) }, icon('chevron-left')), el('button', { class: 'round', type: 'button', 'aria-label': 'The next one', onclick: () => step(1) }, icon('chevron-right')), el('button', { class: 'round', type: 'button', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('x')))),
      c.pages.length > 1 && (large.tabs = el('div', { class: 'steps pages-of', role: 'group', 'aria-label': 'Pages' }, c.pages.map((p) => el('button', { type: 'button', 'aria-pressed': String(p === page), onclick: () => s.post({ page: p }) }, p)))),
      s.box, el('div', { class: 'large-bar' })),
    panel)
  $('.large-bar', dialog).append(c.plain ? el('p', { class: 'small soft' }, 'The shared look does not reach this one, because it was written without it.') : bar)
  if (c.plain) $('#bar-slot').append(bar)
  if (!dialog.open) dialog.showModal()
  dialog.focus() // so that the arrow keys go on working after every step
  s.show(html(c, undefined, page)).then(() => { for (const name of c.away) s.post({ away: name, on: true }); s.post({ ask: 1 }) })
}
/** Another instruction for this one screen. It is changed in place, and every change can be taken back. */
function changeForm(c) {
  const words = el('textarea', { rows: 3, 'aria-label': 'What should be different on this screen', placeholder: 'For example: make the table larger and leave out the search', value: c.asking ?? '', oninput: (e) => { c.asking = e.target.value }, onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.form.requestSubmit() } } })
  const note = el('p', { class: 'small soft', role: 'status' }, c.busy ? 'Changing it …' : c.said ?? '')
  const go = async (e) => {
    e.preventDefault()
    const text = words.value.trim()
    if (!text || c.busy) return
    c.busy = true
    note.textContent = 'Changing it …'
    const t = performance.now()
    try {
      const { shared } = run
      const r = await ask('change', { words: text, asks: run.asks, code: c.done.code, look: tuned(look), device: c.device, facts: shared.facts, names: shared.names, seen: shared.seen, pages: shared.pages, redo: shared.redo, ...(c.places && { paintings: Object.entries(c.places).map(([page, place]) => ({ page, place })) }) })
      c.said = `${r.did} (${seconds(performance.now() - t)})`
      if (r.body) {
        c.log.push({ words: text, did: r.did, before: { done: c.done, kept: c.kept } })
        c.done = { ...c.done, body: r.body, code: r.code, found: r.found }
        c.kept = r.kept ?? c.kept
        c.asking = ''
        showAll(c)
      }
    } catch (e) { c.said = e.message } finally { c.busy = false }
    say(c)
    if (large?.cell === c) openLarge(c, large.page)
  }
  const back = () => { const { before } = c.log.pop(); Object.assign(c, before, { said: 'Taken back.' }); showAll(c); say(c); openLarge(c, large?.page) }
  return el('section', null, el('h4', null, 'Change this screen'), el('form', { class: 'change', onsubmit: go }, words, el('div', null, el('button', { class: 'button', type: 'submit' }, 'Change it'), c.log.length > 0 && el('button', { class: 'button quiet', type: 'button', onclick: back }, icon('undo-2'), 'Take back'))), note)
}
function drawParts(list) {
  const { cell, stage: s, parts } = large
  const seen = [...new Map(list.slice(0, 24).map((p) => [String(p.name).slice(0, 60), p])).entries()]
  parts.replaceChildren(...seen.map(([name, p]) => el('li', { class: p.away ? 'away' : '', onpointerenter: () => s.post({ lit: name }), onpointerleave: () => s.post({ lit: null }) },
    el('div', null, el('b', null, name), el('span', { class: 'small soft' }, (Array.isArray(p.controls) ? p.controls : []).slice(0, 6).map((x) => String(x).slice(0, 40)).join(', '))),
    el('button', { class: 'round', type: 'button', 'aria-label': p.away ? `Show ${name}` : `Hide ${name}`, 'aria-pressed': String(Boolean(p.away)), onclick: () => { const on = !p.away; cell.away[on ? 'add' : 'delete'](name); s.post({ away: name, on }); postAll(cell, { away: name, on }) } }, icon(p.away ? 'eye-off' : 'eye')))))
}
addEventListener('message', (e) => {
  if (!large || e.data?.studio !== 1 || !large.stage.is(e.source)) return
  if (e.data.key === 'Escape') dialog.close()
  else if (e.data.page && large.tabs) { large.page = e.data.page; for (const b of large.tabs.children) b.setAttribute('aria-pressed', String(b.textContent === e.data.page)) }
  else if (Array.isArray(e.data.parts) && !large.cell.plain) drawParts(e.data.parts)
})
