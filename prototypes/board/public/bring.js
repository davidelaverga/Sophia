// What a person brings: pictures, documents and links. Each one becomes a card that says what Sophia takes from it.
import { lookUp, same, values } from '/kit.mjs'
import { $, ask, el, fill, icon, jpeg, picture, plural, readAs, useFonts } from '/ui.js'

export const refs = []
let changed = () => {}
export const onChange = (f) => { changed = f }
const cards = $('#cards')
const TAKES = { picture: ['look', 'idea', 'layout', 'redo', 'ours'], link: ['redo', 'look', 'idea', 'layout', 'ours'], document: ['facts', 'look'] }
const WORD = { look: 'Look', layout: 'Layout', idea: 'Idea', facts: 'Facts', ours: 'It is ours', redo: 'Make it new' }
export const numberOf = (r) => refs.indexOf(r) + 1

// ---------- arriving ----------
export function bring(files) {
  for (const f of files) {
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) add('document', f.name, (r) => readDocument(r, f))
    else if (f.type.startsWith('image/')) add('picture', f.name || 'A picture', (r) => readPicture(r, f))
    else add('picture', f.name, async () => { throw new Error('Only pictures and PDFs can be read for now. Save it as a PDF and bring that.') })
  }
}
const plainLink = (s) => String(s).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/#?]+$/, '')
/** The same link twice would count twice, so it is only shown again. */
function again(r) {
  r.el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  r.el.classList.add('again')
  setTimeout(() => r.el.classList.remove('again'), 1600)
}
export function bringLink(typed) {
  const old = refs.find((r) => r.state !== 'error' && [r.typed, r.url].some((u) => u && plainLink(u) === plainLink(typed)))
  return old ? again(old) : addLink(typed)
}
const addLink = (typed) => add('link', typed.replace(/^https?:\/\//, '').replace(/\/$/, ''), (r) => readLink(r, typed))

function add(kind, name, read) {
  const r = { id: crypto.randomUUID(), kind, name, state: 'reading', takes: {}, touched: false, stop: new AbortController(), el: el('article', { class: `card ${kind}` }) }
  refs.push(r)
  cards.append(r.el)
  slots()
  waiting(r, 'Reading it')
  read(r).then(() => { r.state = 'ready' }, (e) => { r.state = 'error'; r.error = e.message }).then(() => {
    if (!refs.includes(r)) return
    usual()
    for (const x of refs) if (x.state !== 'reading') draw(x)
    changed()
  })
  changed()
}
function drop(r) {
  r.stop.abort()
  refs.splice(refs.indexOf(r), 1)
  r.el.remove()
  usual()
  slots()
  for (const x of refs) if (x.state === 'ready') draw(x)
  changed()
}
/** What your words say about each reference. A switch that you pressed yourself stays as it is. */
export function follow(take) {
  for (const t of take) {
    const r = refs[t.n - 1]
    if (!r || r.touched || r.state !== 'ready') continue
    const next = Object.fromEntries(TAKES[r.kind].map((k) => [k, Boolean(t[k]) || (k === 'ours' && Boolean(t.redo))]))
    if (next.look && !r.card) { next.look = false; lookAtPages(r, next); continue }
    if (JSON.stringify(next) !== JSON.stringify(r.takes)) { r.takes = next; draw(r) }
  }
}
/** What is taken as long as nobody has chosen: the look comes from pictures, the layout from links, the facts from documents. */
function usual() {
  const open = (r) => r.state === 'ready' && !r.touched
  const pictures = refs.some((r) => r.kind === 'picture' && r.state === 'ready' && (r.takes.look || !r.touched))
  for (const r of refs.filter(open)) r.takes = r.kind === 'document' ? { facts: true } : r.kind === 'picture' ? { look: true } : { look: !pictures, layout: true }
}

async function readPicture(r, file) {
  const p = await picture(await readAs(file))
  Object.assign(r, { thumb: p.url, pictures: [p.url], colours: p.colours })
  waiting(r, 'Looking at it')
  r.card = await ask('look', { from: 'a picture', pictures: r.pictures, colours: r.colours }, { signal: r.stop.signal })
}
async function readLink(r, typed) {
  r.typed = typed
  const site = await ask('visit', { url: typed }, { tell: (t) => waiting(r, t), signal: r.stop.signal })
  if (site.picture) { // the link points straight at a picture
    r.kind = 'picture'
    r.el.classList.replace('link', 'picture')
    slots()
    const p = await picture(jpeg(site.picture))
    Object.assign(r, { url: site.url, thumb: p.url, pictures: [p.url], colours: p.colours })
    waiting(r, 'Looking at it')
    r.card = await ask('look', { from: 'a picture', pictures: r.pictures, colours: r.colours }, { signal: r.stop.signal })
    return
  }
  const twin = refs.find((x) => x !== r && x.url && plainLink(x.url) === plainLink(site.url))
  if (twin) { queueMicrotask(() => { drop(r); again(twin) }); throw new Error('This page is already there.') }
  const first = jpeg(site.first)
  r.words = site.made?.words ?? ''
  Object.assign(r, { name: site.host, url: site.url, thumb: first, whole: site.whole && jpeg(site.whole), pictures: [first, site.whole && jpeg(site.whole), (site.menu ?? site.phone) && jpeg(site.menu ?? site.phone)].filter(Boolean), colours: (await picture(first)).colours })
  waiting(r, 'Looking at it')
  r.card = await ask('look', { from: 'a website', pictures: r.pictures, colours: r.colours, page: site.made }, { signal: r.stop.signal })
}

// ---------- documents ----------
const MANY = 20 // from here on a document is read by its text and no longer as a file
async function readDocument(r, file) {
  const pdfjs = await import('/pdf.min.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
  let doc
  try { doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise } catch (e) { throw new Error(e.name === 'PasswordException' ? 'This document is locked with a password. Bring it without one.' : 'This document could not be opened as a PDF.') }
  const shot = async (n, width) => {
    const page = await doc.getPage(n)
    const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width })
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(viewport.width), height: Math.round(viewport.height) })
    await page.render({ canvasContext: canvas.getContext('2d'), viewport, canvas }).promise
    return canvas.toDataURL('image/jpeg', 0.85)
  }
  r.pages = doc.numPages
  r.thumb = await shot(1, 900)
  if (r.pages > 1) r.next = await shot(2, 500)
  waiting(r, 'Reading it')
  r.text = []
  for (let n = 1; n <= Math.min(r.pages, 300); n++) r.text.push((await (await doc.getPage(n)).getTextContent()).items.map((i) => (i.str ?? '') + (i.hasEOL ? '\n' : ' ')).join(''))
  const written = same(r.text.join('')).length > 40 * Math.min(r.pages, 5)
  r.shots = async () => Promise.all([...Array(Math.min(3, r.pages)).keys()].map((n) => shot(n + 1, 1000)))
  const whole = r.pages <= MANY && file.size < 20e6
  if (whole) r.pdf = (await readAs(file)).split(',')[1]
  const body = whole ? { pdf: r.pdf } : written ? { pages: r.text } : { pictures: await Promise.all([...Array(Math.min(12, r.pages)).keys()].map((n) => shot(n + 1, 1100))) }
  const a = await ask('facts', { ...body, name: r.name }, { signal: r.stop.signal })
  const pages = r.text.map(same)
  Object.assign(r, { is: a.is, about: a.about, words: a.words, wish: a.wish, written, facts: a.facts.map((f) => { const page = written ? lookUp(f, pages) : f.page; return { ...f, page: page ?? f.page, found: written ? page !== null : null, on: page !== null } }) })
}
// ---------- the cards ----------
const close = (r) => el('button', { class: 'round close', type: 'button', 'aria-label': `Remove ${r.name}`, onclick: () => drop(r) }, icon('x'))
function shown(r, busy) {
  if (!r.thumb) return el('div', { class: 'shot empty' }, icon(r.kind === 'link' ? 'globe' : r.kind === 'document' ? 'file-text' : 'image'))
  if (r.kind === 'document') return el('div', { class: 'shot pages' }, r.next && el('img', { src: r.next, alt: '' }), el('img', { src: r.thumb, alt: `First page of ${r.name}` }))
  return el('div', { class: `shot${busy ? ' busy' : ''}` }, el('img', { class: r.kind === 'link' ? 'cover' : '', src: r.thumb, alt: `The reference ${r.name}` }))
}
function waiting(r, words) {
  if (!refs.includes(r)) return
  fill(r.el, shown(r, true), el('div', { class: 'body' }, el('p', { class: 'state', role: 'status' }, el('span', { class: 'dots', 'aria-hidden': 'true' }), words), el('p', { class: 'soft small line1' }, r.name)), close(r))
}
function takes(r) {
  return el('div', { class: 'takes' }, el('span', { class: 'soft small' }, 'Sophia takes'), TAKES[r.kind].map((what) => el('button', {
    class: 'switch', type: 'button', 'aria-pressed': String(Boolean(r.takes[what])),
    onclick: async (e) => {
      r.touched = true
      r.takes = { ...r.takes, [what]: !r.takes[what] }
      if (what === 'look' && r.takes.look && !r.card) { await lookAtPages(r); return }
      e.currentTarget.setAttribute('aria-pressed', String(r.takes[what]))
      draw(r, what)
      changed()
    },
  }, icon(r.takes[what] ? 'check' : 'plus'), WORD[what])))
}
/** A document can be a reference for its look too, for example a brand book. It is only looked at when somebody asks for it. */
async function lookAtPages(r, takes) {
  if (takes) r.takes = { ...takes, look: true }
  r.state = 'reading'
  waiting(r, 'Looking at its pages')
  changed()
  try {
    r.pictures = await r.shots()
    r.colours = (await picture(r.pictures[0])).colours
    r.card = await ask('look', { from: 'a printed document', pictures: r.pictures, colours: r.colours }, { signal: r.stop.signal })
  } catch (e) { r.takes.look = false; r.note = e.message }
  if (!refs.includes(r)) return
  r.state = 'ready'
  draw(r)
  changed()
}
const ROLES = { ground: 'Ground', surface: 'Surface', shell: 'Navigation', ink: 'Text', accent: 'Accent', second: 'Second colour' }
/** Each colour once: a ground and a surface are often the same. */
const swatches = (c) => Object.entries(ROLES).filter(([k], i, all) => c[k] && all.findIndex(([o]) => c[o] === c[k]) === i)
/** The title of a card, set in the type and colours of the reference itself. */
function plate({ is, feel, look }) {
  const v = values(look)
  useFonts(v.head, v.text)
  return el('div', { class: 'plate', style: { background: v.colours.ground, color: v.colours.ink, '--shell': v.colours.shell, '--accent': v.colours.accent } },
    el('h3', { style: { 'font-family': `"${v.head}"`, 'font-weight': v.headWeight, 'font-style': v.headStyle, 'text-transform': v.headCase, 'letter-spacing': `${v.headTracking}em` } }, is),
    el('p', { style: { 'font-family': `"${v.text}"`, color: v.colours.soft } }, feel))
}
export function layoutDrawing(layout, name) {
  if (!layout.regions?.length) return null
  const deep = Math.max(100, ...layout.regions.map((q) => q.y + q.h))
  return el('div', { class: 'plan', role: 'img', 'aria-label': `The layout of ${name}: ${layout.idea}` }, layout.regions.map((q) => el('span', { title: q.name, style: { left: `${q.x}%`, top: `${(q.y / deep) * 100}%`, width: `${q.w}%`, height: `${(q.h / deep) * 100}%` } })))
}
function lookParts(r) {
  const { look, layout, names } = r.card
  return [
    el('div', { class: `part${r.takes.look ? '' : ' off'}` },
      el('ul', { class: 'swatches', 'aria-label': 'Colours' }, swatches(look.colours).map(([k, w]) => el('li', { title: `${w}, ${look.colours[k]}`, style: { '--c': look.colours[k] } }, el('span', { class: 'sr' }, `${w} ${look.colours[k]}`)))),
      el('p', { class: 'small' }, el('b', null, look.type.head === look.type.text ? `${look.type.head} throughout` : `${look.type.head} with ${look.type.text}`), ` · ${look.shape.control ? `corners of ${look.shape.control} px` : 'square corners'}`),
      el('p', { class: 'small' }, el('b', null, 'Worth keeping: '), look.detail)),
    r.card.idea && r.kind !== 'document' && el('div', { class: `part${r.takes.idea ? '' : ' off'}` }, el('p', { class: 'small' }, el('b', null, 'Idea: '), r.card.idea)),
    el('div', { class: `part layout${r.takes.layout ? '' : ' off'}` }, layoutDrawing(layout, r.name), el('p', { class: 'small' }, el('b', null, 'Layout: '), layout.idea)),
    r.takes.redo && el('p', { class: 'small' }, el('b', null, 'To be made anew: '), 'its name, its words and what it does stay. How it looks does not.'),
    names.length > 0 && !r.takes.ours && !r.takes.redo && el('p', { class: 'small soft' }, `Stays out: ${names.slice(0, 5).join(', ')}, and every logo, photo and sentence.`),
  ]
}
function factList(r) {
  const few = 5
  const line = (f) => el('li', null, el('button', { class: 'fact', type: 'button', 'aria-pressed': String(f.on), title: f.found === false ? 'This quote was not found again in the document, so it stays out unless you press it.' : `“${f.quote.replace(/\s+/g, ' ')}”`, onclick: (e) => { f.on = !f.on; e.currentTarget.setAttribute('aria-pressed', String(f.on)); count(); changed() } }, el('span', null, f.text), el('small', null, f.found === false ? 'not found again' : `p. ${f.page}`)))
  const title = el('b')
  const count = () => { title.textContent = `${plural(r.facts.filter((f) => f.on).length, 'fact')} to use` }
  count()
  const ul = el('ul', { class: 'facts' }, r.facts.slice(0, few).map(line))
  const more = r.facts.length > few && el('button', { class: 'text', type: 'button', onclick: (e) => { r.open = true; ul.append(...r.facts.slice(few).map(line)); e.currentTarget.remove() } }, `Show all ${r.facts.length}`)
  if (r.open && more) { ul.append(...r.facts.slice(few).map(line)) }
  return el('div', { class: `part${r.takes.facts ? '' : ' off'}` }, el('p', { class: 'small' }, title, r.written ? ', each found again on its page. Press one to leave it out.' : '. The document is a picture without text, so they could not be looked up again.'), ul, !r.open && more)
}
/** Draws a finished card. `keep` names the switch that was just pressed, so that it keeps the focus. */
export function draw(r, keep) {
  if (r.state === 'error') {
    return fill(r.el, shown(r), el('div', { class: 'body' }, el('h3', null, r.name), el('p', null, r.error), r.kind === 'link' && el('p', { class: 'soft small' }, 'If the page is behind a sign-in or a check, take a picture of it and bring the picture.')), close(r))
  }
  const about = r.kind === 'document' ? el('div', { class: 'title' }, el('h3', null, r.is), el('p', { class: 'soft small line1' }, `${r.name}, ${plural(r.pages, 'page')}`), el('p', { class: 'small' }, r.about)) : el('p', { class: 'soft small line1' }, r.name)
  fill(r.el, shown(r), r.kind !== 'document' && plate(r.card), el('div', { class: 'body' }, about, r.note && el('p', { class: 'small bad' }, r.note), r.facts && factList(r), r.kind === 'document' && r.card && plate(r.card), r.card && lookParts(r), takes(r)), close(r))
  if (keep) [...r.el.querySelectorAll('.switch')][TAKES[r.kind].indexOf(keep)]?.focus()
}

// ---------- the places that are still free ----------
const SLOTS = [['picture', 'image', 'A picture', 'gives the look: colours, type, shapes and the one detail worth keeping'], ['document', 'file-text', 'A PDF', 'gives the facts, each with its page'], ['link', 'globe', 'A link', 'gives the look and the layout of a website or app page']]
export function slots() {
  cards.querySelectorAll('.slot').forEach((s) => s.remove())
  for (const [kind, sign, title, words] of SLOTS) if (!refs.some((r) => r.kind === kind)) cards.append(el('button', { class: 'slot', type: 'button', onclick: () => $(kind === 'link' ? '#link' : '#files')[kind === 'link' ? 'focus' : 'click']() }, icon(sign), el('span', null, el('b', null, title), ` ${words}`)))
}

/** Everything that the screens will use. */
export function chosen(wish) {
  const ready = refs.filter((r) => r.state === 'ready')
  const looks = ready.filter((r) => r.card && r.takes.look)
  const layouts = ready.filter((r) => r.card && r.takes.layout)
  const ideas = ready.filter((r) => r.card && r.takes.idea)
  const redos = ready.filter((r) => r.card && r.takes.redo)
  const docs = ready.filter((r) => r.facts && r.takes.facts)
  // A name that also stands in the person's own document or sentence is theirs, so it may be used.
  const own = same(`${docs.flatMap((r) => r.text).join(' ')} ${wish}`)
  return {
    ready, looks, layouts, ideas, redos, docs,
    own: [...new Set(ready.filter((r) => r.card && r.takes.ours).flatMap((r) => r.card.names))],
    facts: docs.flatMap((r) => r.facts.filter((f) => f.on).map((f) => ({ text: f.text, quote: f.quote, page: f.page, from: r.name }))),
    words: docs.flatMap((r) => r.words),
    names: [...new Set([...looks, ...layouts, ...ideas].filter((r) => !r.takes.ours).flatMap((r) => r.card.names))].filter((n) => !own.includes(same(n))),
  }
}
