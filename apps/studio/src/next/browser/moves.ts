// How the browser moves: the page falls out of where the address is, as a drop that lets go of it, and is drawn up into it again; what was written large goes up to be the
// address; and what is pressed gives way. All of it is only seen: where things are is places.ts.
import { isStill, make } from './el.ts'

const FALLS = 820
const FOLDS = 420
const between = (one: number, other: number, k: number) => one + (other - one) * k
const cut = (top: number, side: number, bottom: number, round: number) =>
  `inset(${top.toFixed(1)}px ${side.toFixed(1)}px ${bottom.toFixed(1)}px ${side.toFixed(1)}px round ${round.toFixed(0)}px)`

/** From as wide as the bar is, hanging from it, to all of the page. */
export function falls(sheet: HTMLElement, bar: HTMLElement): void {
  if (isStill()) return
  const [w, h] = [sheet.offsetWidth, sheet.offsetHeight]
  const side = Math.max(0, (w - Math.max(80, bar.offsetWidth)) / 2)
  sheet.animate(
    [
      { clipPath: cut(-14, w / 2 - 34, h + 6, 24), translate: '0 -14px' },
      { clipPath: cut(-14, between(side, w / 2, 0.4), h * 0.72, 60), translate: '0 -14px', offset: 0.24 },
      { clipPath: cut(-6, side * 0.52, h * 0.26, 90), translate: '0 -6px', offset: 0.52 },
      { clipPath: cut(0, 0, 0, 20), translate: '0 0' },
    ],
    { duration: FALLS, easing: 'cubic-bezier(.4,.02,.2,1)' },
  )
  for (const one of sheet.children)
    one.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1, offset: 0.8 }], { duration: FALLS })
}
export function folds(sheet: HTMLElement, bar: HTMLElement): void {
  if (isStill()) return
  const [w, h] = [sheet.offsetWidth, sheet.offsetHeight]
  const side = Math.max(0, (w - bar.offsetWidth) / 2)
  sheet.animate(
    [
      { clipPath: cut(0, 0, 0, 20), opacity: 1, visibility: 'visible' },
      { clipPath: cut(0, side * 0.7, h * 0.52, 70), opacity: 1, offset: 0.5, visibility: 'visible' },
      { clipPath: cut(-14, w / 2 - 40, h, 24), opacity: 0.6, visibility: 'visible', translate: '0 -14px' },
    ],
    { duration: FOLDS, easing: 'cubic-bezier(.5,0,.3,1)' },
  )
}

const RISES = 620
/** What was written large is the address now: it goes there. */
export function rises(from: HTMLElement, to: HTMLElement, { at: b, says }: { at: DOMRect; says: string }): void {
  const a = from.getBoundingClientRect()
  if (isStill() || a.width === 0 || b.width === 0) return
  const large = Number.parseFloat(getComputedStyle(from).fontSize)
  const small = Number.parseFloat(getComputedStyle(to).fontSize)
  const el = make('div', { class: 'br-rises', 'aria-hidden': 'true' }, says)
  Object.assign(el.style, { left: `${String(b.left)}px`, top: `${String(b.top)}px`, height: `${String(b.height)}px` })
  document.querySelector('.br')?.append(el)
  const k = large / small
  const goes = el.animate(
    [
      {
        transform: `translate(${String(a.left - b.left)}px, ${String(a.top + a.height / 2 - b.top - b.height / 2)}px) scale(${String(k)})`,
        opacity: 1,
      },
      { transform: 'none', opacity: 1, offset: 0.86 },
      { transform: 'none', opacity: 0 },
    ],
    { duration: RISES, easing: 'cubic-bezier(.35,.05,.15,1)' },
  )
  to.animate([{ opacity: 0 }, { opacity: 0, offset: 0.84 }, { opacity: 1 }], { duration: RISES })
  // It is the word itself that goes, and not another over it.
  from.animate([{ opacity: 0 }, { opacity: 0 }], { duration: RISES })
  goes.addEventListener('finish', () => el.remove())
}

const GROWS = 680
/** What was seen of a page, small, comes to be all of it: from where it was, and as much of it as was seen there. */
export function grows(pane: HTMLElement, from: DOMRect, to: DOMRect): void {
  if (isStill() || from.width === 0 || to.width === 0) return
  const s = Math.max(from.width / to.width, from.height / to.height)
  // The middle of it was seen there (start.ts).
  const [side, bottom] = [Math.max(0, (to.width - from.width / s) / 2), Math.max(0, to.height - from.height / s)]
  const at = `translate(${(from.left - to.left - side * s).toFixed(1)}px, ${(from.top - to.top).toFixed(1)}px) scale(${s.toFixed(4)})`
  const small = `inset(0 ${side.toFixed(1)}px ${bottom.toFixed(1)}px round ${(18 / s).toFixed(0)}px)`
  pane.animate(
    [
      { transform: at, clipPath: small },
      { transform: 'none', clipPath: 'inset(0 0 0 round 20px)' },
    ],
    { duration: GROWS, easing: 'cubic-bezier(.3,.05,.1,1)' },
  )
}
/** The words where the address is come down to be written large. */
export function comesDown(from: HTMLElement, to: HTMLElement): void {
  const [a, b] = [from.getBoundingClientRect(), to.getBoundingClientRect()]
  if (isStill() || a.width === 0 || b.width === 0) return
  const k = Number.parseFloat(getComputedStyle(from).fontSize) / Number.parseFloat(getComputedStyle(to).fontSize)
  const by = `translate(${String(a.left - b.left)}px, ${String(a.top + a.height / 2 - b.top - b.height / 2)}px) scale(${k.toFixed(3)})`
  to.animate(
    [
      { transform: by, opacity: 0 },
      { opacity: 1, offset: 0.3 },
      { transform: 'none', opacity: 1 },
    ],
    { duration: GROWS, easing: 'cubic-bezier(.3,.05,.1,1)' },
  )
}

const GIVES = 640
export function drop(on: HTMLElement, x: number, y: number): void {
  if (isStill()) return
  const el = make('i', { class: 'br-drop', 'aria-hidden': 'true' })
  Object.assign(el.style, { left: `${String(x)}px`, top: `${String(y)}px` })
  on.append(el)
  const steps = [
    { transform: 'scale(.1)', opacity: 1 },
    { transform: 'scale(1)', opacity: 0 },
  ]
  el.animate(steps, { duration: GIVES, easing: 'cubic-bezier(.2,.7,.3,1)' }).addEventListener('finish', () =>
    el.remove(),
  )
}
