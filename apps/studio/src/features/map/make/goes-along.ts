// What one takes from a place to another is seen on its way (docs/plans/one-table.md): a picture of it stays where it was as the one place goes and the next
// one comes, until that has it from there. Of this page and this moment, and outside React; nothing of it is kept.
import './goes-along.css'

export interface Along {
  /** What it is, for the place that has it by that. */
  of: string
  el: HTMLCanvasElement
  /** Where it was. */
  from: DOMRect
}
/** Where nobody has it by then, it goes. */
const MOST = 14_000
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

let along: Along | null = null
let waits: ReturnType<typeof setTimeout> | undefined
export function goesAlong(of: string, picture: HTMLCanvasElement): void {
  const from = picture.getBoundingClientRect()
  if (calm() || from.width === 0) return
  arrived()
  const el = document.createElement('canvas')
  Object.assign(el, { width: picture.width, height: picture.height, className: 'goes-along' })
  el.getContext('2d')?.drawImage(picture, 0, 0)
  Object.assign(el.style, { width: `${String(from.width)}px`, height: `${String(from.height)}px` })
  el.style.transform = `translate(${String(from.x)}px, ${String(from.y)}px)`
  el.ariaHidden = 'true'
  document.body.append(el)
  along = { of, el, from }
  waits = setTimeout(arrived, MOST)
  // One went back, or somewhere else: it was going nowhere then. Not as one sets out.
  setTimeout(() => window.addEventListener('popstate', arrived), 0)
}
export const alongNow = (): Along | null => along
/** The place has it now: what was on its way goes from over it. */
export function arrived(): void {
  clearTimeout(waits)
  window.removeEventListener('popstate', arrived)
  const is = along
  along = null
  if (!is) return
  is.el.dataset['there'] = ''
  is.el.addEventListener('transitionend', () => is.el.remove(), { once: true })
  setTimeout(() => is.el.remove(), 600)
}
