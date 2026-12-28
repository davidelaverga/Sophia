// Small helpers for the page. Words that come from a model, a file or a website are only ever set as text, never as markup.
import { faces, iconFor, palette } from '/kit.mjs'

export const [fonts, set] = await Promise.all(['/fonts/list.json', '/icons.json'].map((u) => fetch(u).then((r) => r.json())))
export const $ = (s, on = document) => on.querySelector(s)

const AS_PROPERTY = new Set(['value', 'textContent', 'srcdoc', 'checked', 'disabled', 'hidden'])
export function el(tag, props, ...kids) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k === 'style') for (const [n, x] of Object.entries(v)) e.style.setProperty(n, x)
    else if (AS_PROPERTY.has(k)) e[k] = v
    else e.setAttribute(k, v === true ? '' : v)
  }
  e.append(...real(kids))
  return e
}
const real = (kids) => kids.flat(9).filter((k) => k != null && k !== false)
/** Replaces what is inside. */
export const fill = (e, ...kids) => e.replaceChildren(...real(kids))
export function icon(name) {
  const t = document.createElement('template')
  t.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${set[iconFor(name, set)] ?? ''}</svg>`
  return t.content.firstChild
}
const loaded = new Set()
/** Makes these typefaces ready for the page itself, for example for the title of a reference card. */
export function useFonts(...names) {
  const fresh = names.filter((n) => fonts[n] && !loaded.has(n))
  fresh.forEach((n) => loaded.add(n))
  if (fresh.length) document.head.append(el('style', { textContent: faces(fresh, fonts, (f) => `/fonts/${f}`) }))
}
export const fontAt = (f) => `${location.origin}/fonts/${f}`

// ---------- the server ----------
/** Everything the server says, line by line. */
export async function* lines(what, body, signal) {
  let r
  try { r = await fetch(`/api/${what}`, { method: 'POST', body: JSON.stringify(body), signal }) } catch (e) { if (signal?.aborted) throw e; throw new Error('The studio does not answer any more. Start it again in the terminal, then load this page again.') }
  if (!r.ok) throw new Error('The studio refused this. Open it at the address the terminal shows.')
  const dec = new TextDecoder()
  let buf = ''
  try {
    for await (const c of r.body) {
      buf += dec.decode(c, { stream: true })
      const whole = buf.split('\n')
      buf = whole.pop()
      for (const l of whole) if (l) yield JSON.parse(l)
    }
  } catch (e) { if (signal?.aborted || e instanceof SyntaxError) throw e; throw new Error('The connection to the studio broke off.') }
}
/** One question with one answer. */
export async function ask(what, body, { tell, signal } = {}) {
  for await (const l of lines(what, body, signal)) {
    if (l.error) throw new Error(l.error)
    if (l.tell) tell?.(l.tell)
    if ('done' in l) return l.done
  }
  throw new Error('The answer broke off.')
}

// ---------- pictures ----------
/** A picture as the page needs it: turned the right way, not too large, as a JPEG, with the colours measured in it. */
export async function picture(src, most = 1600) {
  const img = new Image()
  img.src = src
  try { await img.decode() } catch { throw new Error('This picture could not be opened. A JPEG, PNG or WebP works.') }
  const at = (max, smooth) => {
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
    const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(img.naturalWidth * k)), height: Math.max(1, Math.round(img.naturalHeight * k)) })
    const x = c.getContext('2d', { willReadFrequently: !smooth })
    x.fillStyle = '#ffffff'
    x.fillRect(0, 0, c.width, c.height)
    x.imageSmoothingEnabled = smooth
    x.imageSmoothingQuality = 'high'
    x.drawImage(img, 0, 0, c.width, c.height)
    return c
  }
  const small = at(200, false)
  return { url: at(most, true).toDataURL('image/jpeg', 0.9), colours: palette(small.getContext('2d').getImageData(0, 0, small.width, small.height).data) }
}
export const jpeg = (b64) => `data:image/jpeg;base64,${b64}`
export const readAs = (file) => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = () => fail(new Error('This file could not be read.')); r.readAsDataURL(file) })

// ---------- frames ----------
export const SIZE = { computer: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } }
/** A box that shows a whole screen at any size. What is inside runs in a locked frame: it cannot reach this page, the server or the web. */
export function stage(device = 'computer', size = SIZE[device]) {
  const box = el('div', { class: `stage ${device}`, style: { 'aspect-ratio': `${size.width} / ${size.height}`, '--ratio': size.width / size.height } })
  new ResizeObserver(() => box.style.setProperty('--k', box.clientWidth / size.width)).observe(box)
  let now = null
  return {
    box,
    /** Puts a new document in place. The old one stays until the new one is drawn. */
    show(html) {
      const f = el('iframe', { sandbox: 'allow-scripts', title: 'Screen', tabindex: '-1', width: size.width, height: size.height })
      f.srcdoc = html
      now = f
      return new Promise((done) => {
        f.addEventListener('load', () => { if (now === f) for (const old of [...box.querySelectorAll('iframe')]) if (old !== f) old.remove(); done(f) }, { once: true })
        box.append(f)
      })
    },
    post: (m) => now?.contentWindow?.postMessage(m, '*'),
    is: (w) => Boolean(now) && now.contentWindow === w,
  }
}
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
