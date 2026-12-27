// A panel's paper as something that flows (docs/plans/panels-grow.md): each of its sides is on a spring of its own, so what goes first pulls the
// rest; whatever interrupts it goes on from where it is and as fast as it was going. Outside React.
import { Spring } from '../spring.ts'
import { body, neck, roundOf, type Sides } from './outline.ts'
import type { Box } from './place.ts'

type Side = keyof Sides
const SIDES = ['left', 'top', 'right', 'foot'] as const
/** A side that goes far leads and the other comes after it; as it goes back, it is drawn in from its sides first. */
const LEADS = { k: 235, c: 24.5 }
const FOLLOWS = { k: 168, c: 22.5 }
const BACK = { across: { k: 330, c: 33 }, along: { k: 235, c: 29 } }
/** Nearer than this to where it goes, in pixels, and slower than so many a second, it is there. */
const [THERE, STILL] = [0.35, 9]
/** By the time that went by, in steps it is steady at: a screen that draws few frames sees it take as long. */
const [STEP, MOST] = [16, 120]

const sidesOf = ({ x, y, w, h }: Box): Sides => ({ left: x, top: y, right: x + w, foot: y + h })

export class Drop {
  private readonly on: Record<Side, Spring>
  to: Box
  /** Where it set out from. */
  private readonly from: Sides
  /** How round it was as it began. */
  readonly begins: number
  /** As much as there is of it when it is all there. */
  private readonly whole: number

  constructor(from: Box, to: Box, back = false) {
    const [was, is] = [sidesOf(from), sidesOf(to)]
    const far = (s: Side) => Math.abs(is[s] - was[s])
    const by = (s: Side, other: Side) => {
      if (back) return s === 'left' || s === 'right' ? BACK.across : BACK.along
      return far(s) >= far(other) ? LEADS : FOLLOWS
    }
    const spring = (s: Side, other: Side) => {
      const { k, c } = by(s, other)
      return new Spring(was[s], k, c).to(is[s])
    }
    this.on = {
      left: spring('left', 'right'),
      right: spring('right', 'left'),
      top: spring('top', 'foot'),
      foot: spring('foot', 'top'),
    }
    this.to = to
    this.from = was
    this.begins = from.r
    this.whole = Math.max(from.w * from.h, to.w * to.h)
  }
  get at(): Sides {
    const { left, top, right, foot } = this.on
    return { left: left.x, top: top.x, right: Math.max(left.x + 2, right.x), foot: Math.max(top.x + 2, foot.x) }
  }
  private get speed(): Sides {
    const { left, top, right, foot } = this.on
    return { left: left.v, top: top.v, right: right.v, foot: foot.v }
  }
  goes(to: Box): void {
    const is = sidesOf(to)
    for (const s of SIDES) this.on[s].to(is[s])
    this.to = to
  }
  /** Where it goes from now on, by other springs, as fast as it was going. */
  back(to: Box): Drop {
    const next = new Drop({ ...this.box, r: this.to.r }, to, true)
    for (const s of SIDES) next.on[s].v = this.on[s].v
    return next
  }
  is(to: Box): void {
    const at = sidesOf(to)
    for (const s of SIDES) this.on[s].at(at[s])
    this.to = to
  }
  step(ms: number): void {
    for (let rest = Math.min(MOST, Math.max(0, ms)); rest > 0; rest -= STEP)
      for (const s of SIDES) this.on[s].step(Math.min(STEP, rest) / 1000)
  }
  /** How much of its way it has gone, by the side that has farthest to go. */
  gone(): number {
    const far = (s: Side) => Math.abs(this.on[s].t - this.from[s])
    let most: Side = 'foot'
    for (const s of SIDES) if (far(s) > far(most)) most = s
    return far(most) < 1 ? 1 : Math.max(0, 1 - Math.abs(this.on[most].t - this.on[most].x) / far(most))
  }
  get there(): boolean {
    return SIDES.every((s) => Math.abs(this.on[s].t - this.on[s].x) < THERE && Math.abs(this.on[s].v) < STILL)
  }
  get box(): Box {
    const { left, top, right, foot } = this.at
    return { x: left, y: top, w: right - left, h: foot - top, r: this.round }
  }
  get round(): number {
    return roundOf(this.at, this.to, this.begins)
  }
  /** Its edge, against wherever it is drawn. */
  edge({ x, y }: { x: number; y: number }): string {
    const { left, top, right, foot } = this.at
    return body({ left: left - x, top: top - y, right: right - x, foot: foot - y }, this.speed, this.round)
  }
  held(from: Box | null, { x, y }: { x: number; y: number }): string {
    const { left, top, right, foot } = this.at
    const near = from && { ...from, x: from.x - x, y: from.y - y }
    // It lets go as it gets to be a panel, and is taken hold of again as it stops being one.
    const share = ((right - left) * (foot - top)) / Math.max(1, this.whole)
    return neck({ left: left - x, top: top - y, right: right - x, foot: foot - y }, near, Math.max(0, 1 - share * 1.25))
  }
}
