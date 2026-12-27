// The painted directions: an image model shows how every page could look, and the person picks the one that is built.
import { $, el, icon, jpeg, lines, plural } from '/ui.js'

const seconds = (ms) => `${Math.round(ms / 1000)} s`
const look = $('#look-at')
look.addEventListener('click', () => look.close())
function openLarge(src, words) { look.replaceChildren(el('img', { src, alt: words }), el('p', null, `${words}. Press anywhere to close.`)); look.showModal() }

/** Paints all directions and shows each page as soon as it is there. `pick` hears the direction that should be built, with its paintings. */
export async function paintAll({ plan, pages, shared, pick }, signal) {
  const started = performance.now()
  $('#paintings').hidden = false
  const rows = plan.directions.map((d, n) => {
    const row = { d, got: [], error: null }
    row.boxes = pages.map((p) => el('div', { class: `canvas ${plan.device}` }, el('span', { class: 'soft small' }, `${p} is being painted`)))
    row.note = el('span', { class: 'soft small', role: 'status' })
    row.button = el('button', { class: 'button', type: 'button', disabled: true, 'aria-label': `Build “${d.name}”`, onclick: () => pick(d, pages.map((page, i) => ({ page, painting: row.got[i] }))) }, 'Build this one')
    row.el = el('article', { class: 'painted' }, el('header', null, el('h3', null, el('span', { class: 'n' }, String(n + 1)), d.name), el('p', { class: 'soft small' }, d.idea)), el('div', { class: `canvases ${plan.device}` }, row.boxes), el('div', { class: 'go' }, row.button, row.note))
    return row
  })
  $('#canvases').className = pages.length > 1 ? '' : 'beside'
  $('#canvases').replaceChildren(...rows.map((r) => r.el))
  const head = $('#painted-how')
  const tell = () => {
    const done = rows.filter((r) => r.got.filter(Boolean).length === pages.length).length
    const lost = rows.filter((r) => r.error).length
    head.textContent = done + lost < rows.length ? `Painting ${plural(rows.length, 'direction')}, ${seconds(performance.now() - started)}. Each picture takes about 20 seconds.` : !done ? 'No painting arrived. The reason stands below each direction.' : `${plural(done, 'direction')} painted${lost ? `, ${lost} did not arrive` : ''}. These are pictures, nothing can be pressed yet. Pick one, and Astra builds it as a working screen.`
  }
  tell()
  const clock = setInterval(tell, 500)
  try {
    for await (const l of lines('paint', { directions: plan.directions, pages, device: plan.device, product: plan.product, pictures: shared.pictures }, signal)) {
      if (l.error && l.n == null) throw new Error(l.error)
      const row = rows[l.n]
      if (!row) continue
      if (l.error) { row.error = l.error; row.note.textContent = `Not finished: ${l.error}`; row.el.dataset.state = 'error'; continue }
      row.got[l.i] = l.picture
      const words = `${row.d.name}, ${pages[l.i]}`
      row.boxes[l.i].replaceChildren(el('button', { type: 'button', 'aria-label': `See ${words} large`, onclick: () => openLarge(jpeg(l.picture), words) }, el('img', { src: jpeg(l.picture), alt: '' }), el('span', null, icon('maximize-2'))))
      if (pages.length > 1) row.boxes[l.i].append(el('small', null, pages[l.i]))
    }
  } finally {
    clearInterval(clock)
    for (const r of rows) if (!r.error && r.got.filter(Boolean).length < pages.length) { r.error = signal.aborted ? 'stopped' : 'the connection broke off'; r.note.textContent = signal.aborted ? 'Stopped.' : 'The connection broke off.' }
    for (const r of rows) r.button.disabled = Boolean(r.error)
    tell()
  }
  return rows.map((r) => ({ name: r.d.name, error: r.error, pictures: r.got }))
}
/** While something is built or painted, no other direction can be started. */
export const lock = (on) => { for (const r of document.querySelectorAll('.painted')) { const b = $('.go .button', r); if (on) { b.dataset.was = b.disabled ? 'off' : 'on'; b.disabled = true } else if (b.dataset.was) { b.disabled = b.dataset.was === 'off'; delete b.dataset.was } } }
