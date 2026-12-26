// What a figure does when its person does something (docs/plans/studio-room.md): a reaction, a message, a question. It says
// it with its hands, its head, its face and its whole body. Nothing here happens by itself: each is one thing that
// person did, and lasts as long as it takes to be seen. Pure.
import type { ReactionEmoji } from '../voice/reactions.ts'
import type { Arms, Pose } from './alive.ts'

export type Gesture = 'hello' | 'nod' | 'sway' | 'laugh' | 'leap' | 'clap' | 'start' | 'says' | 'asks' | 'points'

export const GESTURE_OF: Record<ReactionEmoji, Gesture> = {
  '👍': 'nod',
  '❤️': 'sway',
  '😂': 'laugh',
  '🎉': 'leap',
  '👏': 'clap',
  '😮': 'start',
}

/** How long each takes, in milliseconds. */
export const LASTS: Record<Gesture, number> = {
  hello: 1700,
  nod: 1300,
  sway: 1900,
  laugh: 1900,
  leap: 1250,
  clap: 1800,
  start: 1500,
  says: 700,
  asks: 2400,
  points: 2600,
}

/** What it adds to how one is at that moment; and how far the body goes up, in parts of its size, and how much it gives. */
export interface Moved {
  pose: Partial<Pose>
  hop: number
  /** Over 0 it is drawn taller, under it wider. */
  stretch: number
}

const wave = (u: number, times: number) => Math.sin(u * times * 2 * Math.PI)
const beat = (u: number, times: number) => Math.abs(Math.sin(u * times * Math.PI))
/** In and out of it: all of it is there for most of the time. */
const swell = (u: number) => Math.min(1, 1.5 * Math.sin(Math.PI * u) ** 0.8)

/** A jump: down first, up, and a little give as it lands. */
function leapt(u: number): Pick<Moved, 'hop' | 'stretch'> {
  const [from, to] = [0.16, 0.66]
  if (u < from) return { hop: 0, stretch: -0.09 * Math.sin((u / from) * Math.PI) }
  if (u > to) return { hop: 0, stretch: -0.07 * Math.sin(((u - to) / (1 - to)) * 2 * Math.PI) * (1 - u) * 3 }
  const air = (u - from) / (to - from)
  return { hop: 0.2 * 4 * air * (1 - air), stretch: 0.05 * Math.sin(air * Math.PI) }
}

/** Up soon, and down at the end. */
const held = (u: number) => Math.min(1, u / 0.14) * Math.min(1, (1 - u) / 0.16)
const both = (up: number, out: number, before = 0) => ({
  upL: up,
  outL: out,
  inL: before,
  upR: up,
  outR: out,
  inR: before,
})

const DOES: Record<Gesture, (u: number) => Moved> = {
  hello: (u) => ({
    pose: {
      upR: held(u),
      outR: 0.9 * wave(u, 4) * swell(u),
      smile: 0.8 * swell(u),
      roll: 0.05 * wave(u, 2) * swell(u),
    },
    hop: 0.02 * swell(u),
    stretch: 0,
  }),
  nod: (u) => ({ pose: { pitch: 0.2 * beat(u, 3) * swell(u), smile: 0.6 * swell(u) }, hop: 0, stretch: 0 }),
  sway: (u) => ({
    pose: {
      ...both(held(u), 0, 1),
      roll: 0.17 * wave(u, 1.5) * swell(u),
      smile: 0.8 * swell(u),
      blink: 0.8 * beat(u, 2) ** 6,
    },
    hop: 0.015 * beat(u, 3) * swell(u),
    stretch: 0,
  }),
  laugh: (u) => ({
    pose: {
      pitch: -0.17 * swell(u),
      roll: 0.05 * wave(u, 3) * swell(u),
      blink: 0.88 * swell(u),
      mouth: (0.62 + 0.3 * beat(u, 9)) * swell(u),
      smile: 0.7 * swell(u),
    },
    hop: 0.034 * beat(u, 9) * swell(u),
    stretch: 0.02 * wave(u, 9) * swell(u),
  }),
  leap: (u) => ({
    pose: {
      ...both(held(u), 0.8 * wave(u, 3)),
      pitch: -0.12 * swell(u),
      mouth: 0.72 * swell(u),
      brow: 0.02 * swell(u),
      smile: 0.8 * swell(u),
    },
    ...leapt(u),
  }),
  clap: (u) => ({
    pose: {
      ...both(held(u), beat(u, 8), 1),
      pitch: 0.07 * beat(u, 8) * swell(u),
      roll: 0.045 * wave(u, 4) * swell(u),
      smile: 0.7 * swell(u),
    },
    hop: 0.03 * beat(u, 8) * swell(u),
    stretch: 0,
  }),
  start: (u) => ({
    pose: {
      pitch: -0.13 * swell(u),
      brow: 0.036 * swell(u),
      mouth: 0.85 * swell(u),
      smile: -0.7 * swell(u),
    },
    hop: u < 0.2 ? 0.05 * Math.sin((u / 0.2) * Math.PI) : 0,
    stretch: 0.03 * swell(u) * (1 - u),
  }),
  /** An arm out and up, and held there: at the board, which is behind them. */
  points: (u) => ({
    pose: {
      upR: 0.82 * held(u),
      outR: 0.55 * held(u),
      pitch: -0.08 * swell(u),
      brow: 0.014 * swell(u),
      smile: 0.35 * swell(u),
    },
    hop: 0.02 * swell(u),
    stretch: 0,
  }),
  says: (u) => ({ pose: { brow: 0.012 * swell(u) }, hop: 0.028 * Math.sin(Math.PI * u), stretch: 0 }),
  asks: (u) => ({
    pose: { roll: 0.12 * swell(u), pitch: -0.05 * swell(u), brow: 0.026 * swell(u) },
    hop: 0,
    stretch: 0,
  }),
}

const STILL: Moved = { pose: {}, hop: 0, stretch: 0 }

/** What a gesture does `t` milliseconds after it began; nothing before it, nor once it is over. */
export const moved = (gesture: Gesture, t: number): Moved =>
  t < 0 || t >= LASTS[gesture] ? STILL : DOES[gesture](t / LASTS[gesture])

/** Someone's pose with what they do in it: no more than a face can. */
export function posed(is: Pose, { pose }: Moved, side: -1 | 1 = 1): Pose {
  const add = (part: keyof Pose) => is[part] + (pose[part] ?? 0)
  return {
    yaw: add('yaw'),
    pitch: Math.max(-0.32, Math.min(0.3, add('pitch'))),
    roll: add('roll'),
    body: is.body,
    blink: Math.min(1, add('blink')),
    mouth: Math.min(1, add('mouth')),
    brow: Math.min(0.045, add('brow')),
    smile: add('smile'),
    voice: is.voice,
    ...armsOf(is, side < 0 ? mirrored(pose) : pose),
  }
}

/** With the other hand. */
const mirrored = ({ upL = 0, outL = 0, inL = 0, upR = 0, outR = 0, inR = 0 }: Partial<Pose>): Arms => ({
  upL: upR,
  outL: outR,
  inL: inR,
  upR: upL,
  outR: outL,
  inR: inL,
})

/** An arm that is up already stays up, and does what this asks of it. */
function armsOf(is: Pose, { upL = 0, outL = 0, inL = 0, upR = 0, outR = 0, inR = 0 }: Partial<Pose>): Arms {
  return {
    upL: Math.max(is.upL, upL),
    outL: is.outL + outL,
    inL,
    upR: Math.max(is.upR, upR),
    outR: is.outR + outR,
    inR,
  }
}
