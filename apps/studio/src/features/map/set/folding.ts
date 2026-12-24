// A leaf of a book on the board, on its way over the spine (ink.ts): in strips from the spine out, each a little behind the one before it, so
// that it bends as paper does and stands up to whoever reads. Where each strip is is pure.
import type { Fold } from './ink.ts'

export interface Strip {
  /** From the spine out: where it begins and ends, as parts of a page, to the right and else to the left of it. */
  x: number
  to: number
  /** How much taller it is drawn, for it is nearer. */
  tall: number
  /** One sees the side that was read, and not yet the one behind it. */
  front: boolean
  /** How much of the light it has lost, 0…1. */
  dark: number
}

const STRIPS = 18
/** How far its free edge is behind the spine, and how much nearer it comes as it stands up. */
const BEND = 1.15
const NEAR = 0.17

/** All of its strips, `t` of the way over. */
export function stripsAt(t: number): readonly Strip[] {
  const all: Strip[] = []
  let [x, up] = [0, 0]
  for (let i = 0; i < STRIPS; i++) {
    const along = (i + 0.5) / STRIPS
    const turned = Math.PI * t - BEND * Math.sin(Math.PI * t) * (along - 0.35)
    const angle = Math.min(Math.PI, Math.max(0, turned))
    const to = x + Math.cos(angle) / STRIPS
    up += Math.sin(angle) / STRIPS
    all.push({ x, to, tall: 1 + NEAR * up, front: Math.cos(angle) >= 0, dark: 0.34 * Math.sin(angle) ** 1.4 })
    x = to
  }
  return all
}

const wideOf = (is: CanvasImageSource) =>
  is instanceof HTMLImageElement ? { w: is.naturalWidth, h: is.naturalHeight } : { w: 0, h: 0 }

export function drawFold(
  on: CanvasRenderingContext2D,
  { front, back, t, on: reads, spine, y, w, h }: Fold,
  looks: ReadonlyMap<string, CanvasImageSource>,
): void {
  const [seen, behind] = [looks.get(front), looks.get(back)]
  if (!seen || !behind) return
  // Turned back it goes the other way over the spine.
  const side = reads ? 1 : -1
  stripsAt(t).forEach((strip, i) => {
    const of = strip.front ? seen : behind
    const { w: wide, h: tall } = wideOf(of)
    const [a, b] = [spine + side * strip.x * w, spine + side * strip.to * w]
    const [left, width] = [Math.min(a, b), Math.abs(b - a)]
    if (width < 0.05 || wide === 0) return
    // What is at the spine of the right page is its left, and of the left page its right.
    const fromLeft = reads === strip.front
    const from = fromLeft ? i / STRIPS : 1 - (i + 1) / STRIPS
    const high = h * strip.tall
    const at = [left - 0.3, y + (h - high) / 2, width + 0.6, high] as const
    on.drawImage(of, from * wide, 0, wide / STRIPS, tall, ...at)
    on.fillStyle = `rgb(30 24 44 / ${strip.dark.toFixed(3)})`
    on.fillRect(...at)
  })
}
