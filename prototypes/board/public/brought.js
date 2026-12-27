// What the person brought: pictures, links and documents, and the app as it looks today. The tray shows them, the work uses them.
import { LOOK, TODAY } from '/house.js'
import { $, ask, el, fill, icon, jpeg, picture, readAs } from '/ui.js'

const refs = []
export const io = { changed() {}, arrived() {} }
const house = { on: true, pictures: [] }
const load = async (src) => (await picture(src, 1280)).url
const loading = Promise.all(TODAY.map(async ([f, name]) => ({ house: true, name, url: await load(`/house/${f}.jpg`) }))).then((p) => { house.pictures = p })
/** What a new piece is made with. What the person brought comes first. */
export function given() {
  const ready = refs.filter((r) => r.state === 'ready' && r.on)
  return { house: house.on, look: LOOK, pictures: [...ready.filter((r) => r.url).map((r) => ({ url: r.url, name: r.name, is: r.is })), ...(house.on ? house.pictures : [])].slice(0, 5), facts: ready.flatMap((r) => r.facts ?? []).slice(0, 40) }
}
export const names = () => refs.filter((r) => r.on).map((r) => `${r.name}${r.state === 'reading' ? ' (being read)' : r.state === 'error' ? ` (not readable: ${r.error})` : r.is ? `: ${r.is}` : ''}`)

function add(kind, name, read) {
  const r = { kind, name, state: 'reading', on: true, said: 'Reading it' }
  refs.push(r)
  $('#tray').hidden = false
  draw()
  read(r).then(() => { r.state = 'ready' }, (e) => { r.state = 'error'; r.error = e.message }).then(() => { if (!refs.includes(r)) return; draw(); io.changed(); io.arrived(r) })
}
export function bring(files) {
  for (const f of files) {
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) add('document', f.name, async (r) => {
      if (f.size > 20e6) throw new Error('This document is too large for this test. Up to 20 MB works.')
      const a = await ask('facts', { pdf: (await readAs(f)).split(',')[1], name: f.name })
      Object.assign(r, { is: `${a.is}. ${a.about}`, facts: a.facts.map((x) => `${x.text} (page ${x.page})`) })
    })
    else if (f.type.startsWith('image/')) add('picture', f.name || 'A picture', async (r) => { r.url = (await picture(await readAs(f), 1400)).url })
    else add('picture', f.name, async () => { throw new Error('Pictures and PDFs can be read for now.') })
  }
}
export const bringLink = (typed) => add('link', typed.replace(/^https?:\/\//, '').replace(/\/$/, ''), async (r) => {
  const site = await ask('visit', { url: typed }, { tell: (t) => { r.said = t; draw() } })
  Object.assign(r, { url: site.picture ? (await picture(jpeg(site.picture), 1400)).url : jpeg(site.first), name: site.host ?? r.name })
})
function draw() {
  const row = (r) => el('li', { 'data-state': r.state }, r.url ? el('img', { src: r.url, alt: '' }) : el('span', { class: 'no-picture' }, icon(r.kind === 'document' ? 'file-text' : r.kind === 'link' ? 'globe' : 'image')),
    el('div', null, el('b', null, r.name), el('small', null, r.state === 'reading' ? r.said : r.state === 'error' ? r.error : r.is ?? 'Sophia can use it')),
    el('button', { type: 'button', class: 'round', 'aria-label': `Take ${r.name} away`, onclick: () => { refs.splice(refs.indexOf(r), 1); draw(); io.changed() } }, icon('x')))
  const link = el('input', { type: 'text', placeholder: 'A link to a page', 'aria-label': 'A link to a page' })
  fill($('#tray'),
    el('header', null, el('b', null, 'What Sophia works with'), el('button', { type: 'button', class: 'round', 'aria-label': 'Close', onclick: () => { $('#tray').hidden = true } }, icon('x'))),
    el('ul', null, refs.map(row), el('li', { class: house.on ? '' : 'off' }, el('img', { src: '/house/app-home.jpg', alt: '' }), el('div', null, el('b', null, 'The app as it looks today'), el('small', null, 'From Luis’s videos, still in progress')), el('button', { type: 'button', class: 'pill', 'aria-pressed': String(house.on), onclick: () => { house.on = !house.on; draw(); io.changed() } }, house.on ? 'In use' : 'Left out'))),
    el('form', { onsubmit: (e) => { e.preventDefault(); if (link.value.trim()) bringLink(link.value.trim()) } }, el('button', { type: 'button', class: 'pill', onclick: () => $('#files').click() }, 'Picture or PDF'), link, el('button', { type: 'submit', class: 'pill dark' }, 'Bring it')),
    el('p', null, 'Say what to take from it, for example “the colours of this picture”. You can also drop or paste things here.'))
}
$('#bring').addEventListener('click', () => { $('#tray').hidden = !$('#tray').hidden; draw() })
$('#files').addEventListener('change', (e) => { bring(e.target.files); e.target.value = '' })
addEventListener('paste', (e) => { const files = [...(e.clipboardData?.files ?? [])]; if (files.length) { e.preventDefault(); bring(files) } })
addEventListener('dragover', (e) => e.preventDefault())
addEventListener('drop', (e) => { e.preventDefault(); const link = e.dataTransfer.getData('text/uri-list'); if (e.dataTransfer.files.length) bring(e.dataTransfer.files); else if (/^https?:/.test(link)) bringLink(link.split('\n')[0].trim()) })
export const ready = loading
