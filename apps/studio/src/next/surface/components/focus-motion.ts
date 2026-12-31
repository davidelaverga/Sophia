// How a focus view comes forward (design 02 section 1.5: pressing a card brings it to the centre, larger, with no page
// change). Pure: the move from where the card stood to where the view stands, as a transform the view starts from.

export interface Box {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

/** The transform that puts `view` over `card`: the view starts there and settles to itself. Null when there is no move to make. */
export function startFrom(card: Box | null, view: Box): string | null {
  if (!card || view.width <= 0 || view.height <= 0 || card.width <= 0) return null
  const dx = card.left + card.width / 2 - (view.left + view.width / 2)
  const dy = card.top + card.height / 2 - (view.top + view.height / 2)
  const scale = Math.min(1, card.width / view.width)
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && scale > 0.99) return null
  return `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(3)})`
}

/** A CSS time ("320ms", "0.3s") in milliseconds; 0 for anything else, so a missing token means no motion. */
export function msOf(value: string): number {
  const match = /^\s*([\d.]+)(ms|s)\s*$/.exec(value)
  if (!match) return 0
  const amount = Number(match[1])
  return Number.isFinite(amount) ? amount * (match[2] === 's' ? 1000 : 1) : 0
}

/** The next element to hold the focus when Tab would leave the view: it goes round inside it. Null leaves Tab alone. */
export function tabTarget<T>(items: readonly T[], active: T | null, back: boolean): T | null {
  if (items.length === 0) return null
  const first = items[0] ?? null
  const last = items.at(-1) ?? null
  if (back && (active === first || active === null || !items.includes(active))) return last
  if (!back && (active === last || (active !== null && !items.includes(active)))) return first
  return null
}

/**
 * How far the view moves for a finger that has moved `dy`: down, it follows the finger; up, it gives a little and
 * resists (a square root), so the hand feels there is nothing that way.
 */
export const dragBy = (dy: number): number => (dy >= 0 ? dy : -Math.round(Math.sqrt(-dy) * 3))

/** When a release lets the view go: dragged this part of its own height, or flicked this fast (px per ms) from a real drag. */
export const LET_GO = { part: 0.3, speed: 0.5, least: 24 } as const

/** What a release does: the view goes on down and closes, or settles back where it was. */
export function releaseOf(dy: number, speed: number, height: number): 'dismiss' | 'settle' {
  if (height <= 0) return 'settle'
  if (dy >= height * LET_GO.part) return 'dismiss'
  return speed >= LET_GO.speed && dy >= LET_GO.least ? 'dismiss' : 'settle'
}

/**
 * How long the rest of the way takes: at the speed the finger had, so the view leaves as it was thrown, never faster
 * than `least` nor slower than `most`. A finger that had stopped takes `most`.
 */
export const restMs = (distance: number, speed: number, least: number, most: number): number =>
  Math.round(Math.min(most, Math.max(least, speed > 0 ? distance / speed : most)))

/** The finger's speed down the screen between two moments, in px per ms; 0 when no time has passed. */
export const speedOf = (from: { y: number; t: number }, to: { y: number; t: number }): number =>
  to.t > from.t ? (to.y - from.y) / (to.t - from.t) : 0

/** How far back a release looks for the finger's speed: what it did in its last tenth of a second. */
export const SPEED_WINDOW_MS = 100

/**
 * The finger's speed as it let go: from the earliest of its moves within SPEED_WINDOW_MS of the release, to the
 * release itself. A finger that moved fast and then held still lets go at rest: its moves are older than the window,
 * so the speed is 0 and a short drag settles back (Codex P2 on #669).
 */
export function speedAt(moves: readonly { y: number; t: number }[], release: { y: number; t: number }): number {
  const recent = moves.find((move) => move.t >= release.t - SPEED_WINDOW_MS && move.t < release.t)
  return recent ? speedOf(recent, release) : 0
}
