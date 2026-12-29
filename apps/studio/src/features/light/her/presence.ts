// How she is, wherever she is seen (next/self/stage.ts in the person's own space, next/home/talk on Home, HerOrb.tsx everywhere else): what she feels, in her light; how she stands and breathes;
// and how near she is. Where she is on the page is told by whoever draws it.
import { Springs } from '../../../app/spring.ts'
import { calm } from '../../home/moves.ts'
import type { Near } from '../../personal/face/told.ts'
import { FELT, feelingOf, gestureOf, type Feeling, type Gesture, type Mode, type Runs } from './feels.ts'
import { BALL, Orb, type Mood } from './orb.ts'

/** What of what goes on is seen in her. */
export interface Lives {
  mode: Mode
  near: Near
  loud: () => number
  /** How many times it was tried to reach her again, by itself or by a press. */
  tried: number
  /** One's microphone is off, by one's own hand. */
  muted: boolean
  /** How many things went well that she had a hand in. */
  glad: number
  /** How much runs just now, whatever else she does: nothing, a thought, or work. */
  works: number
  /** And what of: its colour is seen in her. */
  runs: Runs
}
export interface Stands {
  x: number
  y: number
  r: number
}

const MOVES: Readonly<Record<Mode, Partial<Mood>>> = {
  rest: {},
  listen: { listen: 1 },
  think: { think: 1, work: 0.7 },
  speak: { speak: 1 },
  write: { work: 1 },
  check: { work: 1, think: 0.5 },
  wait: { listen: 0.5 },
  stuck: { pale: 0.12 },
  offline: { pale: 0.6 },
  stopped: {},
  yours: { listen: 0.5 },
}
/** As large as she is seen: out of reach she is far, and tried again she comes nearer for a moment. */
const FAR = 0.56
const NEARER = 0.7
/** By what is said she is large enough; by a card she is small. */
const SMALL = 34
const AT_WORK = 0.32
const TRIES = 700
/** Something got to her: her light takes it in. */
const TAKES = 620
/** For so long what went well is seen in her. */
const GLAD = 2200
/** What each does to how she stands, at once: how fast it moves and swells her. */
const GESTURES: Readonly<Record<Gesture, { y?: number; r?: number; shivers?: boolean }>> = {
  startles: { r: -0.95, y: -34, shivers: true },
  sinks: { y: 70, r: -0.3 },
  lifts: { y: -60, r: 0.35 },
  leaves: { y: -30, r: -0.25 },
  returns: { r: 0.8 },
  takes: { r: 0.42 },
  blooms: { r: 0.62 },
}
const SHIVERS = 620
const WRONG: ReadonlySet<Feeling> = new Set<Feeling>(['troubled', 'startled', 'faint', 'gone'])
const SINKS: ReadonlySet<Feeling> = new Set<Feeling>(['troubled', 'gone', 'hushed'])

/** How far she gives way to a finger; and how many of them, within how long, are company. */
const COMPANY = { gives: 1.7, many: 4, within: 2200 }

export class Presence {
  readonly light: Orb
  private live: Lives
  private tried = -Infinity
  private took = -Infinity
  private well = -Infinity
  private shook = -Infinity
  private feeling: Feeling = 'calm'
  private runs: Runs = null
  private touches: number[] = []
  /** How she stands: a little lower, or larger, than where she is; it goes back by itself. */
  private readonly stands = new Springs({ y: 0, r: 0 }, 62, 9.5)
  private breath = 0

  private readonly canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement, live: Lives) {
    this.canvas = canvas
    this.canvas.dataset['feels'] = this.feeling
    this.light = new Orb(canvas)
    this.live = live
  }
  tells(live: Lives): void {
    if (live.tried > this.live.tried) this.tried = performance.now()
    if (live.glad > this.live.glad) this.well = performance.now()
    this.live = live
    Object.assign(this.light.wants, { listen: 0, think: 0, speak: 0, work: 0, pale: 0 }, MOVES[live.mode])
    // It is seen also while either of them speaks: what runs doesn't wait for that.
    this.light.wants.work = Math.max(this.light.wants.work, live.works)
  }
  /** At work she is a little larger, where she is small. */
  largerAt(r: number): number {
    return r * (1 + AT_WORK * this.light.atWork * Math.min(1, Math.max(0, (SMALL - r) / 12)))
  }
  /** Something got to her: her light takes it in. */
  takes(): void {
    this.took = performance.now()
    this.does('takes')
  }
  /** What she feels, and her light with whoever speaks; how loud that is. */
  goes(now: number): number {
    const loud = this.live.loud()
    this.feels(now)
    this.lights(loud, now)
    return loud
  }
  /** A finger on her: she gives way and comes back, and after some of them she is glad of the company. */
  touched(): void {
    const now = performance.now()
    this.touches = [...this.touches.filter((at) => now - at < COMPANY.within), now]
    this.took = now
    if (calm()) return
    this.stands.one('r').v -= COMPANY.gives
    if (this.touches.length < COMPANY.many) return
    this.touches = []
    this.well = now
    this.shook = now
  }
  /** What she feels now, and what that does to her. */
  private feels(now: number): void {
    const { mode, near, muted, runs } = this.live
    const is = feelingOf(mode, near, muted, runs)
    // What went well is seen before she goes on, unless something is wrong by then.
    const feeling = now - this.well < GLAD && !WRONG.has(is) ? 'glad' : is
    if (feeling === this.feeling && runs === this.runs) return
    const gesture = gestureOf(this.feeling, feeling)
    this.feeling = feeling
    this.runs = runs
    this.canvas.dataset['feels'] = feeling
    this.light.feels(feeling, runs, calm())
    if (gesture) this.does(gesture)
  }
  private does(gesture: Gesture): void {
    if (calm()) return
    const { y = 0, r = 0, shivers = false } = GESTURES[gesture]
    this.stands.one('y').v += y
    this.stands.one('r').v += r
    if (shivers) this.shook = performance.now()
  }
  /** Where she is seen, with how she stands and breathes: a little, always, and never the same as anything about her. */
  standsAt({ x, y, r }: Stands, dt: number, now: number): Stands {
    if (calm()) return { x, y, r }
    const [seconds, deep] = FELT[this.feeling].breath
    this.breath = (this.breath + dt / seconds) % 1
    this.stands.one('y').to(SINKS.has(this.feeling) ? 7 : 0)
    this.stands.step(dt)
    const shook = now - this.shook
    const shivers = shook < SHIVERS ? Math.sin(shook / 17) * 3.4 * (1 - shook / SHIVERS) ** 2 : 0
    // In as one breathes in, sooner than out.
    const turn = this.breath * 2 * Math.PI
    const breath = Math.sin(turn + 0.5 * Math.sin(turn)) * deep
    const of = r / BALL
    return { x: x + shivers * of, y: y + this.stands.get('y') * of, r: r * (1 + breath + this.stands.get('r')) }
  }
  /** Her light with whoever speaks, with what gets to her, and with how well she is reached. */
  private lights(loud: number, now: number): void {
    const { wants } = this.light
    const [took, tries] = [(now - this.took) / TAKES, now - this.tried < TRIES]
    const takes = took < 1 ? Math.sin(took * Math.PI) : 0
    wants.amp = Math.max(loud, takes)
    if (takes > 0) wants.listen = 1
    else if (this.live.mode === 'think') wants.listen = 0
    if (this.live.near === 'far') wants.pale = tries ? 0 : 0.6
    // It comes and goes, slowly and never evenly: that is how it is heard too.
    if (this.live.near === 'weak')
      wants.pale = tries ? 0 : calm() ? 0.5 : 0.45 + 0.4 * Math.sin(now / 310) * Math.sin(now / 137)
  }
  /** How large she is seen, of what there is room for. */
  seenAs(now: number): number {
    const { near } = this.live
    if (near === 'far') return now - this.tried < TRIES ? NEARER : FAR
    if (near === 'comes') return calm() ? NEARER : NEARER + 0.06 * Math.sin(now / 420)
    return 1
  }
}
