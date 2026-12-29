// A sheet that is laid out for another width has letters of another size, and its lines end elsewhere. That is never seen from one picture to the next: how it
// was stays over it, exactly as large as it was, and gives way to how it is now while both go where it goes (stage.ts).
import { calm } from '../../features/home/moves.ts'

interface Was {
  el: HTMLElement
  /** How wide it was laid out, and how much of it is gone, 0…1. */
  wide: number
  gone: number
  /** Without paper of its own what is under it would be seen through it: that comes as this goes. */
  bare: boolean
}
const LASTS = 0.3
/** Less than that isn't seen to be another size. */
const SAME = 0.03
const NAMES = ['data-id', 'data-open', 'data-key', 'data-wide', 'data-tall', 'data-grows', 'data-made']

/** As it is, with what is painted on it and where it was rolled to; nobody reads it, and nothing of it is pressed. */
export function copyOf(el: HTMLElement, wide: number, tall: number): HTMLElement | null {
  const copy = el.cloneNode(true)
  if (!(copy instanceof HTMLElement)) return null
  const from = el.querySelectorAll('canvas')
  for (const [i, one] of copy.querySelectorAll('canvas').entries()) {
    const is = from[i]
    if (is && is.width > 0 && is.height > 0) one.getContext('2d')?.drawImage(is, 0, 0)
  }
  for (const name of NAMES) copy.removeAttribute(name)
  for (const one of copy.querySelectorAll('[id]')) one.removeAttribute('id')
  for (const one of copy.children) if (one instanceof HTMLElement) one.style.scale = ''
  copy.classList.add('self-was')
  copy.inert = true
  copy.ariaHidden = 'true'
  Object.assign(copy.style, { width: `${String(wide)}px`, maxHeight: `${String(tall)}px` })
  return copy
}
/** It stands on the page itself. */
const isBare = (el: HTMLElement) => getComputedStyle(el).backgroundImage === 'none'

export class Dissolves {
  private readonly all = new Map<string, Was>()
  private readonly root: HTMLElement
  constructor(root: HTMLElement) {
    this.root = root
  }
  /** It was laid out so wide and so high, and isn't any more. */
  begins(key: string, el: HTMLElement, was: { wide: number; tall: number }): void {
    const is = this.all.get(key)
    // Another one while the last still goes: that one is what is seen, and goes on.
    if (calm() || (is && is.gone < 0.5) || Math.abs(el.offsetWidth / was.wide - 1) < SAME) return
    this.ends(key)
    const copy = copyOf(el, was.wide, was.tall)
    if (!copy) return
    el.after(copy)
    copy.scrollTop = el.scrollTop
    this.all.set(key, { el: copy, wide: was.wide, gone: 0, bare: isBare(el) })
  }
  /** It is drawn where that one is; and how much of that one is seen meanwhile. */
  draws(key: string, el: HTMLElement, at: { x: string; y: string; s: number; o: number }, dt: number): number {
    const is = this.all.get(key)
    if (!is) return 1
    is.gone += dt / LASTS
    if (is.gone >= 1) {
      this.ends(key)
      return 1
    }
    const k = is.gone * is.gone * (3 - 2 * is.gone)
    const s = (at.s * el.offsetWidth) / is.wide
    is.el.style.transform = `translate(${at.x},${at.y}) scale(${s.toFixed(4)})`
    is.el.style.opacity = String(at.o * (1 - k))
    return is.bare ? k : 1
  }
  ends(key: string): void {
    this.all.get(key)?.el.remove()
    this.all.delete(key)
  }
  stops(): void {
    for (const key of this.all.keys()) this.ends(key)
  }
}
