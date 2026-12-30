// A real page in the browser of the person's space (`fx=out=live`, docs/plans/she-goes-out.md): whoever drives a real browser beside this one hands its pictures over
// as they come, says where Sophia is on them and what she does, and is told what the person does. It is what computer use would tell, by the names it has
// there; here a script drives it (nothing of it is in the app). Nothing goes out by itself.
import { chooseLight } from '../../src/app/turn-light.ts'
import { herTo, hers, note } from '../../src/next/self/acts.ts'
import { now, set } from '../../src/next/self/store.ts'
import { markOf } from './site.ts'
import { browserNow, type Browser } from '../../src/next/browser/browser.ts'
import { drives, type FileOut, type Offer, type PageOut } from '../../src/next/browser/driver.ts'
import { hears, tells, writes, type Going } from '../self-act.ts'
import type { LineId } from '../self-lines.ts'

/** What the person does on a page, as whoever drives it is told. */
type Told = (
  what: 'press' | 'roll' | 'key' | 'size' | 'goes' | 'touched' | 'asks' | 'talks' | 'goes-on' | 'order' | 'reads',
  id: string,
  a: number | string,
  b: number,
) => void

/** A page before it is here, and how it looked the last time, if it was. */
type Known = Omit<PageOut, 'el'> & { still?: string }

class Seen implements PageOut {
  readonly id: string
  readonly title: string
  readonly address: string
  readonly icon: string
  readonly el = document.createElement('div')
  private readonly canvas = document.createElement('canvas')
  /** So large its page is, in its own pixels. */
  private is = { w: 1, h: 1 }
  constructor({ id, title, address, icon, still }: Known, told: Told) {
    this.id = id
    this.title = title
    this.address = address
    this.icon = icon
    this.canvas.style.cssText = 'display:block'
    this.el.style.cssText = 'position:relative;overflow:hidden;height:100%;outline:none'
    // Until its first picture comes it is as it looked the last time.
    if (still) this.el.style.background = `url(${still}) 0 0 no-repeat`
    this.el.tabIndex = 0
    this.el.append(this.canvas)
    const at = (e: MouseEvent) => {
      const r = this.canvas.getBoundingClientRect()
      return [((e.clientX - r.left) / r.width) * this.is.w, ((e.clientY - r.top) / r.width) * this.is.w] as const
    }
    this.el.addEventListener('click', (e) => told('press', id, ...at(e)))
    this.el.addEventListener('wheel', (e) => {
      // It is that page that rolls, and nothing under it.
      e.preventDefault()
      told('roll', id, e.deltaX, e.deltaY)
    })
    this.el.addEventListener('keydown', (e) => told('key', id, e.key, 0))
    new ResizeObserver(([one]) => one && told('size', id, one.contentRect.width, one.contentRect.height)).observe(
      this.el,
    )
  }
  /** The next picture of it, at `w` by `h` of its own pixels. */
  async shows(jpeg: string, w: number, h: number): Promise<void> {
    const bytes = Uint8Array.from(atob(jpeg), (c) => c.codePointAt(0) ?? 0)
    const picture = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }))
    if (this.canvas.width !== picture.width) this.canvas.width = picture.width
    if (this.canvas.height !== picture.height) this.canvas.height = picture.height
    this.is = { w, h }
    this.el.style.removeProperty('background')
    // As large as it is there: while its room changes it is cut, and set out anew as the next pictures come.
    Object.assign(this.canvas.style, { width: `${String(w)}px`, height: `${String(h)}px` })
    this.canvas.getContext('2d')?.drawImage(picture, 0, 0)
    picture.close()
  }
  /** Where a place of the page is on this one. */
  at(x: number, y: number): { x: number; y: number } | null {
    const r = this.canvas.getBoundingClientRect()
    return r.width > 0 ? { x: r.left + (x / this.is.w) * r.width, y: r.top + (y / this.is.w) * r.width } : null
  }
}

const pages = new Map<string, Seen>()
const a: Going = { over: false, cut: false }
/** What each word she says does: to that place of that page. */
type Cues = Readonly<Record<string, readonly [id: string, x: number, y: number]>>
const to = (id: string, x: number, y: number) => herTo(() => pages.get(id)?.at(x, y) ?? null)

const there = (): Browser => {
  const browser = browserNow()
  if (!browser) throw new Error('Nobody mounted the browser')
  return browser
}
/** Pages that are known before they are here: what one may mean by what one writes. */
let known: readonly (Known & { url: string })[] = []
const pictureOf = (src: string): HTMLElement => {
  const el = new Image()
  el.src = src
  el.style.cssText = 'display:block;object-fit:cover;object-position:0 0'
  return el
}
const seenOf = (page: Known): Seen => {
  const is = pages.get(page.id) ?? new Seen(page, (...all) => outside.told(...all))
  pages.set(page.id, is)
  return is
}

/** What whoever drives the real browser can say here. */
export const outside = {
  told: (() => undefined) as Told,
  begins(all: typeof known): void {
    known = all
    drives({
      goes: (text) => {
        const is = known.find(({ address }) => address === text)
        if (is) outside.told('goes', is.id, 0, 0)
        return seenOf(is ?? { id: 'none', title: text, address: text, icon: markOf('?', '#8a8794') })
      },
      offers: (text): readonly Offer[] => {
        const words = text.toLowerCase().split(/\s+/u).filter(Boolean)
        return known
          .filter(({ title, address }) => words.every((one) => `${title} ${address}`.toLowerCase().includes(one)))
          .map(({ title, address, icon, still }) => ({
            title,
            address,
            icon,
            ...(still && { shows: () => pictureOf(still) }),
          }))
      },
      orders: (id, order) => outside.told('order', id, JSON.stringify(order), 0),
      reads: (file) => outside.told('reads', file, 0, 0),
      knows: () => ({}),
      touched: () => outside.told('touched', '', 0, 0),
      asks: (text) => outside.told('asks', text, 0, 0),
      talks: () => outside.told('talks', '', 0, 0),
      ends: () => outside.talks(false),
    })
  },
  room: () => there().roomOf(),
  open: () => there().open(),
  close: () => there().close(),
  withHer: () => there().withHer(),
  alone: () => there().alone(),
  sees: (view: 'one' | 'side' | 'all') => there().sees(view),
  opens: (page: Omit<PageOut, 'el'>, isBehind = false) => there().opens(seenOf(page), isBehind),
  frame: (id: string, jpeg: string, w: number, h: number) => pages.get(id)?.shows(jpeg, w, h),
  shows: (id: string) => there().shows(id),
  stands: (ids: readonly string[]) => there().stands(ids),
  shuts: (id: string) => there().shuts(id),
  notes: (id: string, says: string) => there().notes(id, says),
  /** What is known of it now: all that is told of a page is told by this. */
  knows: (id: string, some: Parameters<Browser['tells']>[1]) => there().tells(id, some),
  files: (all: readonly FileOut[]) => there().files(all),
  /** Something was said of the pages: it is done, and what is to be answered is what comes back. */
  said: (text: string) => there().hears(text)?.does() ?? null,
  address: (text: string) => there().types(text),
  /** By a tab, or the address: for her to go to. */
  at(what: string): void {
    const el = what === 'address' ? there().piece('address') : there().tabOf(what)
    herTo(() => {
      const r = el?.getBoundingClientRect()
      return r && r.width > 0 ? { x: r.left + Math.min(20, r.width / 2), y: r.bottom - 2 } : null
    })
  },
  works: (says: string) => hers('check', says, { at: now().her?.at ?? null }),
  to,
  /** She goes along those lines of a page as she reads them, in so long. */
  along(id: string, lines: readonly { x: number; y: number; w: number }[], ms: number): void {
    const [began, all] = [performance.now(), lines.reduce((n, one) => n + one.w, 0)]
    herTo(() => {
      let left = Math.min(1, (performance.now() - began) / ms) * all
      const line = lines.find(({ w }) => left <= w || (left -= w) < 0) ?? lines.at(-1)
      return line ? (pages.get(id)?.at(line.x + Math.min(left, line.w), line.y) ?? null) : null
    })
  },
  talks: (on: boolean) => {
    set({ talks: on })
    if (on) hers('listen', 'is listening')
    else set({ her: null })
  },
  gives(id: string, x: number, y: number): void {
    const at = pages.get(id)?.at(x, y)
    if (at) there().gives(at.x, at.y)
  },
  yours(name: string, short: string, label: string | null): void {
    there().isYours(true)
    const acts = label === null ? [] : [{ label, run: () => outside.told('goes-on', label, 0, 0) }]
    hers('wait', '', { name, short, acts })
  },
  hers: () => there().isYours(false),
  hears: (id: LineId) => hears(id, a),
  tells: (id: LineId, cues: Cues = {}) =>
    tells(id, a, Object.fromEntries(Object.entries(cues).map(([word, at]) => [word, () => to(...at)]))),
  writes: (text: string) => writes(text, a),
  rests: () => set({ her: null }),
  /** She puts the light out, or on. */
  light: (is: 'light' | 'dark') => chooseLight(is),
  listens: () => hers('listen', 'is listening'),
  notesDown: note,
}
