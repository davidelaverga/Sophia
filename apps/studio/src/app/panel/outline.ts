// A panel's edge as it moves (docs/plans/panels-grow.md): a drop, whose sides bow the way they go, and which for a while is still held by what it
// came out of. Pure.
import type { Box } from './place.ts'

/** Its four sides, each where it is and how fast it goes. */
export interface Sides {
  left: number
  top: number
  right: number
  foot: number
}

/** A side bows out as it goes and, less, in as it stops: no more than this, nor than so much of its length. */
const [BOWS, OUT, IN, SHARE] = [0.014, 20, 9, 0.13]
const bow = (speed: number, long: number) => {
  const by = speed * BOWS
  const most = Math.min(by > 0 ? OUT : IN, long * SHARE)
  return Math.max(-most, Math.min(most, by))
}
const n = (x: number) => x.toFixed(2)
const still = (speed: Sides) =>
  Math.abs(speed.left) + Math.abs(speed.top) + Math.abs(speed.right) + Math.abs(speed.foot) < 8

/** Where it is still: its box, with a panel's corners. */
function boxed({ left: l, top: t, right: r, foot: f }: Sides, k: number): string {
  const c = k * 0.45
  return [
    `M${n(l + k)} ${n(t)}H${n(r - k)}`,
    `C${n(r - c)} ${n(t)} ${n(r)} ${n(t + c)} ${n(r)} ${n(t + k)}V${n(f - k)}`,
    `C${n(r)} ${n(f - c)} ${n(r - c)} ${n(f)} ${n(r - k)} ${n(f)}H${n(l + k)}`,
    `C${n(l + c)} ${n(f)} ${n(l)} ${n(f - c)} ${n(l)} ${n(f - k)}V${n(t + k)}`,
    `C${n(l)} ${n(t + c)} ${n(l + c)} ${n(t)} ${n(l + k)} ${n(t)}Z`,
  ].join('')
}

/** A point of its edge, and which way is out of it there. */
interface Edge {
  x: number
  y: number
  nx: number
  ny: number
}
const [IN_CORNER, IN_SIDE] = [10, 14]
/** All round it from its first corner on, as a box with round corners. */
function round({ left: l, top: t, right: r, foot: f }: Sides, k: number): Edge[] {
  const corners = [
    { x: r - k, y: t + k, from: -Math.PI / 2 },
    { x: r - k, y: f - k, from: 0 },
    { x: l + k, y: f - k, from: Math.PI / 2 },
    { x: l + k, y: t + k, from: Math.PI },
  ]
  return corners.flatMap(({ x, y, from }, i) => {
    const arc = Array.from({ length: IN_CORNER }, (_, j): Edge => {
      const a = from + (Math.PI / 2) * (j / (IN_CORNER - 1))
      const [nx, ny] = [Math.cos(a), Math.sin(a)]
      return { x: x + nx * k, y: y + ny * k, nx, ny }
    })
    const [last, next] = [arc.at(-1), corners[(i + 1) % 4]]
    if (!last || !next) return arc
    const [ex, ey] = [next.x + Math.cos(next.from) * k, next.y + Math.sin(next.from) * k]
    const side = Array.from({ length: IN_SIDE - 1 }, (_, j): Edge => {
      const by = (j + 1) / IN_SIDE
      return { x: last.x + (ex - last.x) * by, y: last.y + (ey - last.y) * by, nx: last.nx, ny: last.ny }
    })
    return [...arc, ...side]
  })
}

/** What there is of a side at so much of its length, -1…1: most in its middle, and none at its ends. */
const most = (u: number) => 1 - Math.min(1, u * u)

/** Its edge: one curve all round, that swells to where it goes. */
export function body(at: Sides, speed: Sides, corners: number): string {
  const { left: l, top: t, right: r, foot: f } = at
  const [wide, high] = [r - l, f - t]
  const k = Math.min(corners, wide / 2, high / 2)
  if (still(speed)) return boxed(at, k)
  const by = {
    up: bow(-speed.top, wide),
    right: bow(speed.right, high),
    down: bow(speed.foot, wide),
    left: bow(-speed.left, high),
  }
  const points = round(at, k).map(({ x, y, nx, ny }) => {
    const [across, along] = [most((2 * (x - l)) / wide - 1), most((2 * (y - t)) / high - 1)]
    const out = (nx > 0 ? by.right : by.left) * nx * nx * along + (ny > 0 ? by.down : by.up) * ny * ny * across
    return [x + nx * out, y + ny * out] as const
  })
  // Through the middle of each stretch, so it has no corner anywhere.
  const middle = (i: number) => {
    const [[ax, ay], [bx, by_]] = [points[i % points.length] ?? [0, 0], points[(i + 1) % points.length] ?? [0, 0]]
    return `${n((ax + bx) / 2)} ${n((ay + by_) / 2)}`
  }
  return `M${middle(points.length - 1)}${points.map(([x, y], i) => `Q${n(x)} ${n(y)} ${middle(i)}`).join('')}Z`
}

/** As far as it can be drawn out before it lets go, in pixels, and how much of the control's width holds it. */
const [REACH, HOLDS] = [64, 0.78]

/**
 * What still holds it to where it came from, over or under it: narrower the farther it is, until it lets go. Nothing where one is over the
 * other, or it has let go; `holds`: how much of it holds still, 1…0.
 */
export function neck(at: Sides, from: Box | null, holds = 1): string {
  if (!from) return ''
  const under = at.top >= from.y + from.h - 2
  const over = at.foot <= from.y + 2
  if (!under && !over) return ''
  const gap = under ? at.top - (from.y + from.h) : from.y - at.foot
  const held = (1 - gap / REACH) * holds
  if (held <= 0.02) return ''
  const x = from.x + from.w / 2
  const [near, far] = under ? [from.y + from.h * 0.5, at.top + 6] : [from.y + from.h * 0.5, at.foot - 6]
  const [a, b] = [(Math.min(from.w, 76) / 2) * HOLDS, (Math.min(from.w, 76) / 2) * (HOLDS + 0.9 * held)]
  const waist = a * held * held
  const mid = (near + far) / 2
  const wide = (w: number) => Math.min(at.right - 18, Math.max(at.left + 18, x + w))
  return [
    `M${n(x - a)} ${n(near)}`,
    `C${n(x - a)} ${n(mid)} ${n(x - waist)} ${n(mid)} ${n(x - waist)} ${n(mid)}`,
    `C${n(x - waist)} ${n(mid)} ${n(x - waist)} ${n(far)} ${n(wide(-b))} ${n(far)}`,
    `L${n(wide(b))} ${n(far)}`,
    `C${n(x + waist)} ${n(far)} ${n(x + waist)} ${n(mid)} ${n(x + waist)} ${n(mid)}`,
    `C${n(x + waist)} ${n(mid)} ${n(x + a)} ${n(mid)} ${n(x + a)} ${n(near)}Z`,
  ].join('')
}

/** How round it is on its way: a drop while it is small, and a panel's corners as it gets there. */
export const roundOf = (at: Sides, to: Box, begins: number): number => {
  const share = Math.min(1, ((at.right - at.left) * (at.foot - at.top)) / Math.max(1, to.w * to.h))
  const drop = Math.min(at.right - at.left, at.foot - at.top) / 2
  return to.r + (Math.min(drop, Math.max(begins, to.r * 2.4)) - to.r) * (1 - share) ** 1.4
}
