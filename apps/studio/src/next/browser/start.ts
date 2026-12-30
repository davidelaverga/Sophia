// A page with nothing on it yet: one says where to, as large as it matters, and it goes up to where the address is. Under it are the pages one was at, as they looked then:
// as one writes those that aren't meant leave, what is meant takes their room, and the one that is pressed grows to be the page. What is written is an
// address, a search, or something for Sophia to look for.
import type { Driver, Offer, PageOut } from './driver.ts'
import { glyph, make } from './el.ts'

const NOTHING =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"%3E%3Cpath d="M10 5v10M5 10h10" stroke="%23777585" stroke-width="1.7" stroke-linecap="round"/%3E%3C/svg%3E'
interface Goes {
  driver: Driver
  /** There, from where its picture is on the page. */
  goes: (address: string, from?: HTMLElement) => void
  asks: (text: string) => void
}
const lineOf = ({ title, address, icon }: Offer, does: () => void): HTMLElement => {
  const row = make('button', { type: 'button', class: 'br-row' })
  row.append(make('img', { src: icon, alt: '' }), make('strong', {}, title), make('span', {}, address))
  row.addEventListener('click', does)
  return row
}
const herLine = (text: string, asks: Goes['asks']): HTMLElement => {
  const row = make('button', { type: 'button', class: 'br-row', 'data-hers': true })
  const says = [make('strong', {}, 'Let Sophia look'), make('span', {}, `“${text}”`)]
  row.append(make('i', { 'aria-hidden': 'true' }), ...says)
  row.addEventListener('click', () => asks(text))
  return row
}
/** What each of them would do, one a line; the first is what Enter does. */
export function rowsOf(text: string, { driver, goes, asks }: Goes): HTMLElement[] {
  const rows = driver.offers(text).slice(0, 4)
  const lines = rows.map((offer) => lineOf(offer, () => goes(offer.address)))
  return text.trim() === '' ? lines : [...lines, herLine(text.trim(), asks)]
}

/** So many are seen at once. */
const PASTS = 4
interface Past {
  el: HTMLButtonElement
  view: HTMLElement
}
export class Start implements PageOut {
  readonly id = 'start'
  readonly title = 'New page'
  readonly address = ''
  readonly icon = NOTHING
  readonly el: HTMLElement
  readonly field = make('input', {
    'aria-label': 'Where to?',
    placeholder: 'Where to?',
    autocomplete: 'off',
    spellcheck: 'false',
  })
  private readonly rows = make('div', { class: 'br-rows' })
  private readonly pasts = make('div', { class: 'br-pasts' })
  private readonly by = new Map<string, Past>()
  private readonly goes: Goes
  private readonly room: () => { w: number; h: number }
  /** What is seen of a page is as large as there is room for: its top, and the middle of it, where what it says is. */
  private readonly fits = new ResizeObserver((all) => {
    for (const { target, contentRect: at } of all) {
      const page = target.firstElementChild
      if (!(page instanceof HTMLElement)) continue
      const { w, h } = this.room()
      const s = Math.max(at.width / w, at.height / h)
      page.style.transform = `translateX(${((at.width - w * s) / 2).toFixed(1)}px) scale(${s.toFixed(4)})`
    }
  })
  constructor(goes: Goes, room: () => { w: number; h: number }) {
    this.goes = goes
    this.room = room
    const form = make('form', {}, this.field, this.pasts, this.rows)
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      // The first of what it may mean, and else as it is.
      const text = this.field.value.trim()
      const first = goes.driver.offers(text)[0]?.address
      if (text !== '') goes.goes(first ?? text, this.by.get(first ?? '')?.view)
    })
    this.field.addEventListener('input', () => this.tells())
    this.el = make('div', { class: 'br-start' }, form)
  }
  /** It is as if nobody had written in it; and what one was at is as it was left. */
  begins(): void {
    this.field.value = ''
    this.fits.disconnect()
    this.by.clear()
    const { w, h } = this.room()
    this.pasts.style.setProperty('--br-shape', (w / h).toFixed(4))
    for (const offer of this.goes.driver.offers('')) if (offer.shows && this.by.size < PASTS) this.keeps(offer)
    this.pasts.replaceChildren(...[...this.by.values()].map(({ el }) => el))
    this.tells()
  }
  private keeps(offer: Offer): void {
    const { w, h } = this.room()
    const page = offer.shows?.()
    if (!page) return
    page.inert = true
    Object.assign(page.style, { width: `${String(w)}px`, height: `${String(h)}px` })
    const view = make('span', { class: 'br-view' }, page)
    const name = make('span', { class: 'br-label' }, make('img', { src: offer.icon, alt: '' }))
    name.append(make('strong', {}, offer.title), make('span', {}, offer.address))
    if (offer.isKept) name.append(glyph('keep'))
    const el = make('button', { type: 'button', class: 'br-past', 'aria-label': offer.title }, view, name)
    el.addEventListener('click', () => this.goes.goes(offer.address, view))
    this.by.set(offer.address, { el, view })
    this.fits.observe(view)
  }
  /** Those that are meant, the first of them the largest; and what isn't one of them, a line each. */
  private tells(): void {
    const text = this.field.value.trim()
    const all = this.goes.driver.offers(text)
    for (const [address, { el }] of this.by) {
      const nth = all.findIndex((one) => one.address === address)
      el.toggleAttribute('data-first', nth === 0)
      el.toggleAttribute('data-out', nth < 0)
      el.disabled = nth < 0
    }
    const others = all.filter(({ address }) => !this.by.has(address)).slice(0, text === '' ? 0 : 2)
    const lines = others.map((offer) => lineOf(offer, () => this.goes.goes(offer.address)))
    this.rows.replaceChildren(...lines, ...(text === '' ? [] : [herLine(text, this.goes.asks)]))
  }
}
