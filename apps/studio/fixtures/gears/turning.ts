// How the two gears turn (figure.ts). What is counted is the teeth that went by where the two touch: from that each of them is as far round as it has to
// be, whichever is turned, and another small one can take the place of the first with the big one just where it was.
import { Spring } from '../../src/next/self/spring.ts'
import { BIG, pairOf, type Pair } from './shape.ts'
import { smooth } from './stands.ts'

const ROUND = 2 * Math.PI
export class Turning {
  teeth: number
  /** How many teeth went by, in all, and since it is counted. */
  private passed = 0
  private from = 0
  /** How fast the small one goes, in radians a second. */
  speed = 0
  /** So fast by itself, turns a second; null while nothing turns it. */
  drives: number | null = null
  /** Held by a hand: it goes with that and nothing else. */
  held = false
  /** Its teeth are too wide: it wants to turn, and can’t. */
  sticks = false
  private round: { from: number; by: number; k: number; s: number } | null = null
  /** The small one that takes the place of this one, once this one has gone. */
  private next: number | null = null
  private readonly grown = new Spring(1, 210, 24)
  private readonly small: Spring
  private readonly big: Spring
  private t = 0

  constructor(teeth: number) {
    this.teeth = teeth
    const { small, big } = pairOf(teeth)
    this.small = new Spring(small.x, 70, 16)
    this.big = new Spring(big.x, 70, 16)
  }
  /** How far the small one was turned. */
  get turn(): number {
    return (this.passed / this.teeth) * ROUND
  }
  set turn(to: number) {
    this.passed = (to / ROUND) * this.teeth
  }
  /** How far each is round, one’s teeth in the other’s gaps. */
  get angles(): { small: number; big: number } {
    return { small: this.turn + Math.PI / this.teeth, big: (-this.passed / BIG) * ROUND }
  }
  /** How many times each went round, since it is counted. */
  get turns(): { small: number; big: number } {
    const passed = this.passed - this.from
    return { small: passed / this.teeth, big: passed / BIG }
  }
  /** It is counted from here: nothing of it moves. */
  counts(): void {
    this.from = this.passed
  }
  get pair(): Pair {
    return { small: { x: this.small.x, y: 0 }, big: { x: this.big.x, y: 0 } }
  }
  /** How large the small one is: it goes, and another comes. */
  get size(): number {
    return Math.max(0.001, this.grown.x)
  }

  /** The same as another one, as far as it went. */
  like(other: Turning): void {
    this.teeth = other.teeth
    this.passed = other.passed
    this.from = other.from
    this.speed = other.speed
    this.next = null
    this.grown.at(1)
    const { small, big } = pairOf(this.teeth)
    this.small.at(small.x)
    this.big.at(big.x)
  }
  hasTeeth(teeth: number, still = false): void {
    if (teeth === (this.next ?? this.teeth)) return
    if (still) {
      const { passed } = this
      this.teeth = teeth
      this.passed = passed
      const { small, big } = pairOf(teeth)
      this.small.at(small.x)
      this.big.at(big.x)
      return
    }
    this.next = teeth
    this.grown.to(0)
  }
  /** It goes round so many times, and is still again. */
  goesRound(by: number, seconds: number): void {
    this.drives = null
    this.speed = 0
    this.round = { from: this.passed, by: by * (this.next ?? this.teeth), k: 0, s: seconds }
  }
  /** It is as wide as it should be, or a little more. */
  cutWider(on: boolean): void {
    this.sticks = on
    if (on) this.grown.at(1.06)
    else this.grown.to(1)
  }

  step(dt: number): void {
    this.t += dt
    const { small, big } = pairOf(this.next ?? this.teeth)
    this.small.to(small.x).step(dt)
    this.big.to(big.x).step(dt)
    this.grown.step(dt)
    if (this.next !== null && this.grown.x < 0.05) {
      this.teeth = this.next
      this.next = null
      this.grown.to(1)
    }
    this.goes(dt)
  }
  private goes(dt: number): void {
    if (this.held) {
      this.round = null
      return
    }
    if (this.round) {
      const { from, by, s } = this.round
      const k = Math.min(1, this.round.k + dt / s)
      this.passed = from + by * smooth(k)
      this.round = k < 1 ? { from, by, k, s } : null
      return
    }
    if (this.sticks) this.speed = this.drives === null ? 0 : 0.5 * Math.sin(this.t * 31) + 0.32 * Math.sin(this.t * 47)
    else if (this.drives === null) this.speed *= Math.exp(-dt * 1.7)
    else this.speed += (this.drives * ROUND - this.speed) * (1 - Math.exp(-dt * 3.4))
    if (Math.abs(this.speed) > 0.002) this.turn += this.speed * dt
  }
}
