// What the person brought: pictures, links and documents, and the app as it looks today. The tray shows them, the work uses them.
import { LOOK, TODAY } from '/house.js'
import { $, ask, el, fill, icon, jpeg, picture, readAs } from '/ui.js'

const refs = []
export const io = { changed() {}, arrived() {} }
const house = { on: true, pictures: [] }
const load = async (src) => (await picture(src, 1280)).url
// The pictures of the app are not in the public repository. Without them the work has only its description.
const loading = Promise.all(TODAY.map(async ([f, name]) => ({ house: true, name, url: await load(`/house/${f}.jpg`).catch(() => null) }))).then((p) => { house.pictures = p.filter(({ url }) => url) })
/** What a new piece is made with. What the person brought comes first. */
export function given() {
  const ready = refs.filter((r) => r.state === 'ready' && r.on)
  return { house: house.on, look: LOOK, pictures: [...ready.filter((r) => r.url).map((r) => ({ url: r.url, name: r.name, is: r.is })), ...(house.on ? house.pictures : [])].slice(0, 5), facts: ready.flatMap((r) => r.facts ?? []).slice(0, 40) }
}
export const names = () => refs.filter((r) => r.on).map((r) => `${r.name}${r.state === 'reading' ? ' (just being opened)' : r.state === 'error' ? ` (could not be opened: ${r.error})` : r.is ? `: ${r.is}` : ': a picture'}`)
/** What can be read, once everything that is still being opened is there. */
export async function readable() {
  await Promise.all(refs.map((r) => r.job))
  return refs.filter((r) => r.on && r.state === 'ready' && r.id)
}
export const all = refs

function add(kind, name, read) {
  const old = refs.find((r) => r.name === name && r.state !== 'error')
  if (old) { old.on = true; io.arrived(old); return old }
  const r = { kind, name, state: 'reading', on: true, said: 'Opening it' }
  for (const x of refs.filter((x) => x.name === name)) refs.splice(refs.indexOf(x), 1)
  refs.push(r)
  $('#tray').hidden = false
  draw()
  r.job = read(r).then(() => { r.state = 'ready' }, (e) => { r.state = 'error'; r.error = e.message }).then(() => { if (!refs.includes(r)) return; draw(); io.changed(); io.arrived(r); if (r.state === 'ready') setTimeout(() => { if (!asked && !refs.some((x) => x.state === 'reading') && !$('#tray').matches(':hover, :focus-within')) $('#tray').hidden = true }, 2500) })
  return r
}
const DOCUMENT = /\.(pdf|docx|pptx|xlsx|md|txt|csv|json|html?|ya?ml|[cm]?[jt]sx?|py|sql|css)$/i
export function bring(files) {
  for (const f of files) {
    if (f.type.startsWith('image/')) add('picture', f.name || 'A picture', async (r) => { r.url = (await picture(await readAs(f), 1400)).url })
    else if (DOCUMENT.test(f.name)) add('document', f.name, async (r) => {
      if (f.size > 20e6) throw new Error('This document is too large for this test. Up to 20 MB works.')
      const a = await ask('file', { data: (await readAs(f)).split(',')[1], name: f.name }, { tell: (t) => { r.said = t; draw() } })
      Object.assign(r, { id: a.id, is: a.is, facts: a.facts })
    })
    else add('document', f.name, async () => { throw new Error('This kind of file cannot be read yet. Pictures, PDF, Word, PowerPoint, Excel and plain text work.') })
  }
}
const plain = (typed) => typed.replace(/^https?:\/\/(www\.)?/, '').replace(/(\.git)?[/?#]*$/, '')
export const bringLink = (typed) => add('link', plain(typed), async (r) => {
  const site = await ask('link', { url: typed }, { tell: (t) => { r.said = t; draw() } })
  Object.assign(r, { id: site.id, is: site.is, link: site.url, facts: site.facts })
  if (site.picture) r.url = site.kind === 'picture' ? (await picture(jpeg(site.picture), 1400)).url : jpeg(site.picture)
  if (site.kind === 'code') r.kind = 'code'
})
/** Takes the links out of what was typed or pasted. Returns the words that are left. */
export function links(typed) {
  const found = typed.match(/(https?:\/\/|www\.)[^\s<>“”"']+|(?<![@\w.])[\w-]+(\.[\w-]+)*\.(com|org|net|io|ai|dev|app|design|co|eu|it|de|ch)(\/[^\s<>“”"']*)?(?=[\s,.!?]|$)/gi) ?? []
  const made = found.map((l) => l.replace(/[).,;!?]+$/, '')).map((l) => bringLink(/^https?:/i.test(l) ? l : `https://${l}`))
  return { refs: made, words: found.reduce((t, l) => t.replace(l, ' '), typed).replace(/\s+/g, ' ').trim() }
}
/** Sophia needs something to read: the place for it opens, and says what it is for. */
export function want(why) { asked = why; $('#tray').hidden = false; draw(); $('#tray input')?.focus({ preventScroll: true }) }
export function enough() { if (!asked) return; asked = ''; $('#tray').hidden = true; draw() }
let asked = ''
function draw() {
  const row = (r) => el('li', { 'data-state': r.state }, r.url ? el('img', { src: r.url, alt: '' }) : el('span', { class: 'no-picture' }, icon(r.kind === 'document' ? 'file-text' : r.kind === 'code' ? 'code' : r.kind === 'link' ? 'globe' : 'image')),
    el('div', null, el('b', null, r.name), el('small', null, r.state === 'reading' ? r.said : r.state === 'error' ? r.error : r.is ?? 'Sophia can use it')),
    el('button', { type: 'button', class: 'round', 'aria-label': `Take ${r.name} away`, onclick: () => { refs.splice(refs.indexOf(r), 1); draw(); io.changed() } }, icon('x')))
  const link = el('input', { type: 'text', placeholder: 'Paste a link', 'aria-label': 'A link to a website or a repository' })
  fill($('#tray'),
    el('header', null, el('b', null, asked ? 'Bring it here' : 'What Sophia works with'), el('button', { type: 'button', class: 'round', 'aria-label': 'Close', onclick: () => { $('#tray').hidden = true } }, icon('x'))),
    asked && el('p', { class: 'asked' }, asked),
    el('ul', null, refs.map(row), el('li', { class: house.on ? '' : 'off' }, house.pictures.length ? el('img', { src: house.pictures[0].url, alt: '' }) : el('span', { class: 'no-picture' }, icon('image')), el('div', null, el('b', null, 'The app as it looks today'), el('small', null, house.pictures.length ? 'From Luis’s videos, still in progress' : 'Described in words, without pictures')), el('button', { type: 'button', class: 'pill', 'aria-pressed': String(house.on), onclick: () => { house.on = !house.on; draw(); io.changed() } }, house.on ? 'In use' : 'Left out'))),
    el('form', { onsubmit: (e) => { e.preventDefault(); if (link.value.trim()) bringLink(link.value.trim()) } }, el('button', { type: 'button', class: 'pill', onclick: () => $('#files').click() }, 'Attach a file'), link, el('button', { type: 'submit', class: 'pill dark' }, 'Bring it')),
    el('p', null, 'A website, a public GitHub repository, a document or a picture. Sophia reads it before she answers. You can also drop or paste things anywhere.'))
}
$('#bring').addEventListener('click', () => { $('#tray').hidden = !$('#tray').hidden; draw() })
$('#files').addEventListener('change', (e) => { bring(e.target.files); e.target.value = '' })
addEventListener('paste', (e) => { const files = [...(e.clipboardData?.files ?? [])]; if (files.length) { e.preventDefault(); bring(files); return } const t = e.clipboardData?.getData('text') ?? ''; if (!e.target.closest?.('input') && /^\s*https?:\/\/\S+\s*$/.test(t)) { e.preventDefault(); bringLink(t.trim()) } })
addEventListener('dragover', (e) => e.preventDefault())
addEventListener('drop', (e) => { e.preventDefault(); const link = e.dataTransfer.getData('text/uri-list'); if (e.dataTransfer.files.length) bring(e.dataTransfer.files); else if (/^https?:/.test(link)) bringLink(link.split('\n')[0].trim()) })
export const ready = loading
