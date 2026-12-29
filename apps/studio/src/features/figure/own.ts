// One's own figure, large and by itself: it looks at the pointer and blinks; and on its person's Home it is with what happens there, does what they
// do, and dozes while they are away (attending.ts, dozing.ts, docs/plans/figure-at-home.md).
import { nightNow } from '../../app/night.ts'
import { AT_REST, born, live, samePose, type Living, type Pose } from './alive.ts'
import { attendsNow, doesIt, doesNow, type Spot } from './attending.ts'
import { asleep, dozes } from './dozing.ts'
import { LASTS, moved, posed, type Moved } from './gestures.ts'
import type { Look } from './look.ts'
import type { Studio } from './studio.ts'

/** How far it turns after the pointer, and how far away that is felt, in its own sizes. */
const FOLLOWS = { yaw: 0.55, pitch: 0.24 }
/** What is on the page is farther than a pointer beside it: it is felt over so many of its sizes. */
const ACROSS = 1.8
/** It hears someone out with a nod, once in so long. */
const NODS = 3400
/** Asleep as far as this it is startled as it wakes. */
const DEEP = 0.9

const within = (n: number) => Math.min(1, Math.max(-1, n))
type Turn = Pick<Pose, 'yaw' | 'pitch'>
const AHEAD: Turn = { yaw: 0, pitch: 0 }
const NOTHING = { at: null, loud: null, hears: false }

/** Which way it turns to a point of the page, felt over so many of its own sizes. */
function turned(canvas: HTMLElement, { x, y }: Spot, sizes: number): Turn {
  const { left, top, width } = canvas.getBoundingClientRect()
  return {
    yaw: within((x - left - width / 2) / (width * sizes)) * FOLLOWS.yaw,
    pitch: within((y - top - width * 0.45) / (width * sizes)) * FOLLOWS.pitch,
  }
}

export class Own {
  private readonly canvas: HTMLCanvasElement
  private readonly studio: Studio
  private readonly look: Look
  private readonly home: boolean
  private is: Living
  private drawn: Pose = AT_REST
  private pointer: Spot | null = null
  /** When its person last touched anything, and how much of it is asleep since. */
  private met: number
  private sleeps = 0
  private nodded = 0

  constructor(canvas: HTMLCanvasElement, studio: Studio, look: Look, home: boolean) {
    this.canvas = canvas
    this.studio = studio
    this.look = look
    this.home = home
    this.met = performance.now()
    this.is = born(this.met, Math.random)
    studio.draw(canvas, look, AT_REST)
  }
  /** Its person is there. */
  meets(e: Event): void {
    // That is all that is said of having been asleep.
    if (this.sleeps > DEEP) doesIt('start')
    else if (this.home && e.type === 'pointerdown' && e.target === this.canvas) doesIt('laugh')
    this.met = performance.now()
    if (e instanceof PointerEvent) this.pointer = { x: e.clientX, y: e.clientY }
  }
  step(now: number, dt: number): void {
    const { at, loud, hears } = this.home ? attendsNow(now) : NOTHING
    if (hears) this.hears(now)
    this.is = live(this.is, { ...this.turnsTo(at), loud, hand: false }, now, dt, Math.random)
    const does = this.home ? this.does(now) : null
    // With something to look at or to do nobody dozes.
    const alone = !this.home || at || does ? 0 : now - this.met
    this.sleeps = dozes(this.sleeps, alone, nightNow(), dt)
    this.draws(does, now)
  }
  private turnsTo(at: Spot | null): Turn {
    if (at) return turned(this.canvas, at, ACROSS)
    return this.pointer ? turned(this.canvas, this.pointer, 1) : AHEAD
  }
  private hears(now: number): void {
    if (now - this.nodded < NODS) return
    // Not at her first word.
    if (this.nodded > 0) doesIt('nod')
    this.nodded = now
  }
  private does(now: number): Moved | null {
    const act = doesNow(now)
    return act && now - act.since < LASTS[act.gesture] ? moved(act.gesture, now - act.since) : null
  }
  private draws(does: Moved | null, now: number): void {
    const { pose, up } = asleep(does ? posed(this.is.pose, does) : this.is.pose, this.sleeps, now)
    if (samePose(this.drawn, pose) && !does && this.sleeps === 0) return
    this.drawn = pose
    this.studio.draw(this.canvas, this.look, pose)
    const [high, tall] = [up + (does?.hop ?? 0), does?.stretch ?? 0]
    this.canvas.style.transform = `translateY(${(-high * 100).toFixed(2)}%) scale(${(1 - tall / 2).toFixed(4)}, ${(1 + tall).toFixed(4)})`
  }
}
