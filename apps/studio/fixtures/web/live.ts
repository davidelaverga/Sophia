// A real page in the browser of the person's space (`fx=out=live`, docs/plans/she-goes-out.md): whoever drives a real browser beside this one hands its pictures over
// as they come, says where Sophia is on them and what she does, and is told what the person does. It is what computer use would tell, by the names it has
// there; here a script drives it (nothing of it is in the app). Nothing goes out by itself.
import { closes, herTo, hers, note } from '../../src/next/self/acts.ts'
import { now, set } from '../../src/next/self/store.ts'
import type { PageOut } from '../../src/next/self/things/browser.ts'
import { hears, tells, writes, type Going } from '../self-act.ts'
import type { LineId } from '../self-lines.ts'
import { opensBrowser } from '../table-stay.ts'

/** What the person does on a page, as whoever drives it is told. */
type Told = (what: 'press' | 'roll' | 'key' | 'size', id: string, a: number | string, b: number) => void

class Seen implements PageOut {
  readonly id: string
  readonly title: string
  readonly address: string
  readonly el = document.createElement('div')
  private readonly canvas = document.createElement('canvas')
  /** So large its page is, in its own pixels. */
  private is = { w: 1, h: 1 }
  constructor({ id, title, address }: Pick<PageOut, 'id' | 'title' | 'address'>, told: Told) {
    Object.assign(this, { id, title, address })
    this.id = id
    this.title = title
    this.address = address
    this.canvas.style.cssText = 'display:block'
    this.el.style.cssText = 'position:relative;overflow:hidden;height:100%;outline:none'
    this.el.tabIndex = 0
    this.el.append(this.canvas)
    const at = (e: MouseEvent) => {
      const r = this.canvas.getBoundingClientRect()
      return [((e.clientX - r.left) / r.width) * this.is.w, ((e.clientY - r.top) / r.width) * this.is.w] as const
    }
    this.el.addEventListener('click', (e) => told('press', id, ...at(e)))
    this.el.addEventListener('wheel', (e) => told('roll', id, e.deltaX, e.deltaY), { passive: true })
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
  /** Something was pressed there: what is under it gives way, as water does. */
  presses(x: number, y: number): void {
    const [drop, r] = [document.createElement('i'), this.canvas.getBoundingClientRect()]
    const k = r.width / this.is.w
    drop.style.cssText = `position:absolute;left:${String(x * k)}px;top:${String(y * k)}px;width:220px;height:220px;margin:-110px;border-radius:50%;pointer-events:none;background:radial-gradient(closest-side, rgb(125 104 236 / .34), rgb(125 104 236 / .16) 58%, rgb(125 104 236 / 0))`
    this.el.append(drop)
    const goes = drop.animate(
      [
        { transform: 'scale(.12)', opacity: 1 },
        { transform: 'scale(1)', opacity: 0 },
      ],
      { duration: 620, easing: 'cubic-bezier(.2,.7,.3,1)' },
    )
    goes.addEventListener('finish', () => drop.remove())
  }
}

const pages = new Map<string, Seen>()
const a: Going = { over: false, cut: false }
/** What each word she says does: to that place of that page. */
type Cues = Readonly<Record<string, readonly [id: string, x: number, y: number]>>
const to = (id: string, x: number, y: number) => herTo(() => pages.get(id)?.at(x, y) ?? null)

/** What whoever drives the real browser can say here. */
export const outside = {
  told: (() => undefined) as Told,
  room: () => {
    const r = opensBrowser().piece('view').getBoundingClientRect()
    return { w: r.width, h: r.height }
  },
  opens(page: Pick<PageOut, 'id' | 'title' | 'address'>, isBehind = false): void {
    const is = pages.get(page.id) ?? new Seen(page, (...all) => outside.told(...all))
    pages.set(page.id, is)
    opensBrowser().opens(is, isBehind)
  },
  frame: (id: string, jpeg: string, w: number, h: number) => pages.get(id)?.shows(jpeg, w, h),
  shows: (id: string) => opensBrowser().shows(id),
  stands: (ids: readonly string[]) => opensBrowser().stands(ids),
  shuts: (id: string) => opensBrowser().shuts(id),
  notes: (id: string, says: string) => opensBrowser().notes(id, says),
  address: (text: string) => opensBrowser().types(text),
  /** Where a tab, or the address, is: for her to go to. */
  at(what: string): void {
    const browser = opensBrowser()
    const el = what === 'address' ? browser.piece('address') : browser.tabOf(what)
    herTo(() => {
      const r = el?.getBoundingClientRect()
      return r && r.width > 0 ? { x: r.left + Math.min(90, r.width / 2), y: r.top + r.height / 2 } : null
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
  presses: (id: string, x: number, y: number) => pages.get(id)?.presses(x, y),
  yours(name: string, short: string, label: string | null): void {
    opensBrowser().isYours(true)
    const acts = label === null ? [] : [{ label, run: () => outside.told('key', 'goes-on', label, 0) }]
    hers('wait', '', { name, short, acts })
  },
  hers: () => opensBrowser().isYours(false),
  hears: (id: LineId) => hears(id, a),
  tells: (id: LineId, cues: Cues = {}) =>
    tells(id, a, Object.fromEntries(Object.entries(cues).map(([word, at]) => [word, () => to(...at)]))),
  writes: (text: string) => writes(text, a),
  listens: () => hers('listen', 'is listening'),
  notesDown: note,
  closes,
}
