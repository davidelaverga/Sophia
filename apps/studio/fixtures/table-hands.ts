// The two gears under a hand (table-made.ts): turned by it, whichever of them it is on; and pointed at, for what is said of «this one» is said of what
// the hand is on. The one that is pointed at comes up a little, so that one sees which it is.
import type { Gears } from './gears/figure.ts'
import type { PartId } from './gears/finish.ts'
import { BIG } from './gears/shape.ts'

export const countOf = (n: number): string => {
  const all = Math.round(Math.abs(n) * 10) / 10
  return `${String(all)} ${all === 1 ? 'turn' : 'turns'}`
}

/** Which of them the hand is on, or was on last; for so long it is still the one that is meant. */
const MEANT = 30_000
let last: { part: PartId; at: number } | null = null
export const pointedNow = (): PartId | null => (last && performance.now() - last.at < MEANT ? last.part : null)
export const pointsAt = (part: PartId | null): void => {
  last = part ? { part, at: performance.now() } : null
}

const EIGHTH = Math.PI / 4
const KEYS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }
function byKeys({ turning, built }: Gears, el: HTMLElement): void {
  el.addEventListener('keydown', (e) => {
    const by = KEYS[e.key]
    if (by === undefined || built < 1) return
    e.preventDefault()
    turning.turn += by * EIGHTH
    el.ariaValueText = countOf(turning.turns.small)
  })
}
/** Goes with the pointer round its middle, and goes on a little once it is let go: the big one slowly, for it is the heavy one. */
function grabs(figure: Gears, el: HTMLElement, e: PointerEvent): void {
  const { turning } = figure
  const part = figure.under(e.clientX, e.clientY) ?? 'small'
  const round = figure.at(part)
  if (!round || e.button !== 0 || figure.built < 1) return
  e.preventDefault()
  el.setPointerCapture(e.pointerId)
  pointsAt(part)
  const by = part === 'big' ? -BIG / turning.teeth : 1
  const angle = (m: PointerEvent) => -Math.atan2(m.clientY - round.y, m.clientX - round.x)
  let [was, at] = [angle(e), performance.now()]
  turning.held = true
  el.toggleAttribute('data-held', true)
  const move = (m: PointerEvent) => {
    if (!turning.held) return
    const is = angle(m)
    const d = Math.atan2(Math.sin(is - was), Math.cos(is - was)) * by
    const t = performance.now()
    turning.turn += d
    turning.speed = turning.speed * 0.6 + (d / Math.max(0.008, (t - at) / 1000)) * 0.4
    ;[was, at] = [is, t]
  }
  const up = () => {
    turning.held = false
    el.removeAttribute('data-held')
    if (performance.now() - at > 90) turning.speed = 0
    for (const [type, run] of [
      ['pointermove', move],
      ['pointerup', up],
      ['pointercancel', up],
    ] as const)
      el.removeEventListener(type, run)
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)
}
export function byHand(figure: Gears, el: HTMLElement): void {
  el.toggleAttribute('data-turns', true)
  el.tabIndex = 0
  el.role = 'slider'
  el.ariaLabel = 'Turn the small gear'
  el.ariaValueText = countOf(0)
  byKeys(figure, el)
  el.addEventListener('pointerdown', (e) => grabs(figure, el, e))
  el.addEventListener('pointermove', (e) => {
    if (figure.turning.held || figure.built < 1) return
    figure.points = figure.under(e.clientX, e.clientY)
    if (figure.points) pointsAt(figure.points)
  })
  el.addEventListener('pointerleave', () => (figure.points = null))
}
