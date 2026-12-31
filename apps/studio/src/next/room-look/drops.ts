// A pill answers the pointer (drops.css): what fills it comes in where the pointer does, and goes out where it goes. Any button of the app that is a pill has
// it, whoever made it: it is told by its shape, so that a new one needs nothing of its own.

/** Rounder than a card, and no higher than one line of a press with its room. */
const [ROUND, HIGH, WIDE] = [11, 60, 460]
/** So much longer a pill may get while the pointer is on it. */
const SPARE = 48
const SPACE = '.places, .shell, .vh-home, .wi, .sheet-backdrop, .toast, .new-version, [data-rises]'
/** They answer in their own way: a sheet’s name comes up, a round one swells, what has a tip shows it; and a page in a page is not of this one. */
const OWN = [
  '.has-tip, .self-tab, .self-mic, .deep *, .stage *, [aria-disabled="true"], :disabled, [data-goes]',
  // What slides from one to the next, and what lies on the foot, which has a light of its own under the hand (voice/Ledge.tsx).
  '.view-nav *, .segmented *, .places-switch *, .bar-places *, .dock *, .panel-toggles *, .room-tools *, .map-as > *, .map-room *',
].join(', ')
export const isPill = (r: { width: number; height: number }, radius: number): boolean =>
  radius >= ROUND && r.height >= 24 && r.height <= HIGH && r.width <= WIDE && r.width > r.height * 1.15

/** How light it is, 0…1, of what the browser says of its colour; of what lets everything through, nothing is known. */
export function lightOf(colour: string): number | null {
  const [, red, green, blue, much = '1'] =
    /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/u.exec(colour) ?? []
  if (red !== undefined)
    return Number(much) < 0.2 ? null : 0.299 * Number(red) + 0.587 * Number(green) + 0.114 * Number(blue)
  const [r, g, b, a = 1] = (/^rgba?\(([^)]+)\)/u.exec(colour)?.[1] ?? '').split(/[\s,/]+/u).map(Number)
  if (r === undefined || g === undefined || b === undefined || a < 0.2) return null
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}
const DARK = 0.42

function pillAt(e: PointerEvent): HTMLElement | null {
  const el = e.target instanceof Element ? e.target.closest<HTMLElement>('button, a[href]') : null
  if (!el?.closest(SPACE) || el.matches(OWN)) return null
  if (el.dataset['drop'] !== undefined) return el
  const is = getComputedStyle(el)
  if (!isPill(el.getBoundingClientRect(), Number.parseFloat(is.borderTopLeftRadius)) || is.position === 'fixed')
    return null
  // With no ground of its own it is on the page's, which its words are told from.
  const words = lightOf(is.color)
  const light = lightOf(is.backgroundColor) ?? (words === null ? 1 : 1 - words)
  el.dataset['drop'] = light < DARK ? 'dark' : 'light'
  if (is.position === 'static') el.dataset['dropped'] = ''
  return el
}
/** Where the pointer is on it, and how large what fills it from there has to be. */
function from(el: HTMLElement, { clientX, clientY }: PointerEvent): void {
  const r = el.getBoundingClientRect()
  const [x, y] = [clientX - r.left, clientY - r.top]
  // What it says may change under the pointer, and take more room: it is filled then too.
  const far = Math.hypot(Math.max(x, r.width - x) + SPARE, Math.max(y, r.height - y))
  el.style.setProperty('--drop-x', `${x.toFixed(1)}px`)
  el.style.setProperty('--drop-y', `${y.toFixed(1)}px`)
  el.style.setProperty('--drop-r', `${far.toFixed(1)}px`)
}
export function drops(): () => void {
  const own = new AbortController()
  const { signal } = own
  const comes = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return
    const el = pillAt(e)
    if (!el || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) return
    from(el, e)
    // Where it begins is laid out first: from there it grows.
    el.getBoundingClientRect()
    el.dataset['dropping'] = ''
  }
  const goes = (e: PointerEvent) => {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-dropping]') : null
    if (!el || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) return
    from(el, e)
    delete el.dataset['dropping']
  }
  document.addEventListener('pointerover', comes, { signal, passive: true })
  document.addEventListener('pointerout', goes, { signal, passive: true })
  return () => own.abort()
}
