// How a figure is alive (docs/plans/table-figures.md): it turns to who speaks, blinks, and says with its mouth and its light
// how loud its person is. It is still otherwise, so a table where nobody speaks costs nothing. Pure: time and chance are
// given.
import { envelope } from '../light/motion.ts'
import type { Gesture } from './gestures.ts'

export interface Pose {
  /** To its left or right, and up under 0 or down, in radians. */
  yaw: number
  pitch: number
  /** To a shoulder. */
  roll: number
  blink: number
  mouth: number
  brow: number
  /** All of them turned round, in radians: to what is behind them. */
  body: number
  /** More than they always do, or less. */
  smile: number
  voice: number
}

export const AT_REST: Pose = { yaw: 0, pitch: 0, roll: 0, body: 0, blink: 0, mouth: 0, brow: 0, smile: 0, voice: 0 }

export interface Living {
  pose: Pose
  /** When it blinks next. */
  blinks: number
}

/** What there is for it to attend to: where to, how loud its person is, and whether they ask for a turn. */
export interface Attends {
  yaw: number
  pitch: number
  /** 0…1; null while they don't speak. */
  loud: number | null
  hand: boolean
  /** All of them turned to what is behind them. */
  body?: number
  /** What its person did a moment ago, and when. */
  doing?: { gesture: Gesture; since: number } | null
}

const TURNS = 210
/** All of someone turns slower than their head. */
const TURNS_ROUND = 330
const BLINK = { takes: 150, least: 2400, more: 4200 }
/** Nearer than this it is there. */
const NEAR = 0.0015

export const born = (now: number, chance: () => number): Living => ({
  pose: AT_REST,
  blinks: now + BLINK.least + chance() * BLINK.more,
})

const towards = (from: number, to: number, by: number) => (Math.abs(to - from) < NEAR ? to : from + (to - from) * by)

/** It `dt` milliseconds later. */
export function live({ pose, blinks }: Living, to: Attends, now: number, dt: number, chance: () => number): Living {
  const by = 1 - Math.exp(-dt / TURNS)
  const heard = envelope(pose.voice, to.loud ?? 0, dt / 1000)
  const voice = heard < NEAR ? 0 : heard
  const into = (now - blinks) / BLINK.takes
  return {
    pose: {
      yaw: towards(pose.yaw, to.yaw, by),
      pitch: towards(pose.pitch, to.pitch, by),
      roll: 0,
      body: towards(pose.body, to.body ?? 0, 1 - Math.exp(-dt / TURNS_ROUND)),
      blink: into > 0 && into < 1 ? Math.sin(into * Math.PI) : 0,
      mouth: Math.min(1, voice * 1.2),
      brow: towards(pose.brow, to.hand ? 0.02 : voice * 0.012, by),
      smile: 0,
      voice,
    },
    blinks: into >= 1 ? now + BLINK.least + chance() * BLINK.more : blinks,
  }
}

const PARTS = ['yaw', 'pitch', 'roll', 'body', 'blink', 'mouth', 'brow', 'smile', 'voice'] as const
export const samePose = (a: Pose, b: Pose) => PARTS.every((p) => a[p] === b[p])

/** Turned as far as this to someone beside it, and as far again for each one farther. */
const BESIDE = { first: 0.34, each: 0.09, most: 0.64 }
/** Which way one looks at who speaks: `by` places to the right of it, or under 0 to the left. */
export const lookBeside = (by: number) =>
  by === 0 ? 0 : Math.sign(by) * Math.min(BESIDE.most, BESIDE.first + BESIDE.each * (Math.abs(by) - 1))

interface At {
  x: number
  y: number
}

/** Turned at least this to anyone not right before it, and no more than that, however far they are. */
const ACROSS = { least: 0.16, by: 0.52, most: 0.66 }
const UPWARD = { by: 0.3, up: -0.2, down: 0.12 }

/** Which way one at `from` looks at `to`, in a room `wide` across: both as they are seen. */
export function lookAcross(from: At, to: At, wide: number): Pick<Pose, 'yaw' | 'pitch'> {
  const [dx, dy] = [(to.x - from.x) / wide, (to.y - from.y) / wide]
  const yaw = Math.abs(dx) < 0.02 ? 0 : Math.sign(dx) * Math.min(ACROSS.most, ACROSS.least + ACROSS.by * Math.abs(dx))
  return { yaw, pitch: Math.max(UPWARD.up, Math.min(UPWARD.down, dy * UPWARD.by)) }
}
