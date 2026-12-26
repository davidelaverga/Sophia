// The model under a hand (docs/plans/project-map.md): what stands on it rises a little towards the pointer and gives way
// under a press, and from a press, or from a piece that changed, a wave goes out through the pieces, as over water. It is
// one height for every place and moment, added to a piece and to what is written on it alike (scene/, words.ts), and it
// changes nothing of where anything is. With reduced motion there is none of it. Outside React.
import type { Point } from './map-layout.ts'

/** How high the pieces rise under the pointer, and how wide; and how a wave goes: how fast, how long, how far apart. */
const HAND = { high: 12, wide: 124 }
const WAVE = { fast: 1.35, fades: 430, wide: 84, lasts: 1500, most: 6 }
/** A piece this wide or wider takes all of it; on a model that is drawn small, less. */
const WHOLE = 170

interface Wave extends Point {
  began: number
  high: number
}

const hand = { x: 0, y: 0, there: 0 }
let waves: readonly Wave[] = []
const told = new Set<() => void>()

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Where the hand is over the model, and how much of it: 1 near it, under 0 while it presses, 0 when it is gone. */
export function handAt({ x, y }: Point, there: number): void {
  Object.assign(hand, { x, y, there })
}

const bell = (n: number) => Math.exp(-n * n)

const waveAt = ({ x, y, began, high }: Wave, at: Point, now: number): number => {
  const [t, far] = [now - began, Math.hypot(at.x - x, at.y - y)]
  if (t <= 0 || t >= WAVE.lasts) return 0
  return (high * bell((far - t * WAVE.fast) / WAVE.wide) * Math.exp(-t / WAVE.fades)) / (1 + far / 900)
}

/** How much higher what stands here is now, for something this wide. */
export function swellAt(at: Point, wide: number, now: number): number {
  const near =
    hand.there === 0 ? 0 : hand.there * HAND.high * bell(Math.hypot(at.x - hand.x, at.y - hand.y) / HAND.wide)
  return waves.reduce((sum, w) => sum + waveAt(w, at, now), near) * Math.min(1, wide / WHOLE)
}

/** Whether a wave is still going through it. */
export const stirred = (now: number): boolean => waves.some((w) => now < w.began + WAVE.lasts)

/** A wave from here. */
export function strike({ x, y }: Point, high: number): void {
  if (calm()) return
  const now = performance.now()
  waves = [...waves.filter((w) => now < w.began + WAVE.lasts), { x, y, began: now, high }].slice(-WAVE.most)
  for (const tell of told) tell()
}

/** Told when a wave sets out, to draw it. */
export function onStrike(tell: () => void): () => void {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}
