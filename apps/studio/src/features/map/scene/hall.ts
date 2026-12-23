// The Studio's set in the room (docs/plans/studio-room.md): how much of it is there, how near the eye still is to her light
// as it opens, how far she has woken, and whose light is on the table. Pure but for the time it is given.
import { EYES, lightOf, TABLE, type SetPlace, type Which } from '../set/place.ts'
import { headFor, moving, still, valueAt, type Going } from './tween.ts'

export interface Hall {
  place: SetPlace
  /** The person is in the room, and she with them. */
  awake: boolean
  /** Something stands before it, as faces on video do: it is out of focus, as behind a camera's. */
  behind: boolean
}

/** Someone on a seat who is heard, or has the floor. */
export interface Voice {
  side: -1 | 1
  seat: number
  /** How much of a light they have on the table, 0…1. */
  gives: number
  /** How loud they are now, 0…1; left out, they only have the floor. */
  loud?: (() => number) | undefined
}

/** Where the person's eye is, from their seat (set/eye.ts), about a place of the window. */
export interface From {
  x: number
  y: number
  z: number
  at: { x: number; y: number }
}

/** The set at one moment, as it is drawn: in the window's pixels. */
export interface HallShown {
  which: Which
  box: readonly [number, number, number, number]
  eye: (typeof EYES)[Which]
  there: number
  /** How much nearer than its place the eye still is, 0…1. */
  near: number
  /** How far out of focus it is, 0…1. */
  soft: number
  /** How strong her light is. */
  hers: number
  /** Of each light on the table: where, in metres from its middle, how much, and how far its wave has gone, 0…1. */
  voices: readonly number[]
}

export const TABLE_AT = TABLE.z
/** As many lights as the table has at once. */
export const VOICES = 8
/** How long it takes to come, to go, for her to wake and for a voice to be seen. */
const TIMES = { comes: 1500, goes: 700, wakes: 2400, voice: 620, soft: 900 }
/** After the room she is in: her light comes up last. */
const AFTER = 420
/** Her light over the table: asleep, with people, and how much more at her loudest. */
const HERS = { asleep: 0.16, awake: 0.34, voice: 0.62 }

/** How often a voice sends a wave over the table; and how much of its light is there between two words. */
const WAVES = 1500
const BETWEEN = 0.5
const SEATED: From = { x: 0, y: 0, z: 1, at: { x: 0, y: 0 } }

const whole = (g: Going | undefined, now: number) => Math.min(1, Math.max(0, valueAt(g ?? still([0]), now)[0] ?? 0))
const nameOf = ({ side, seat }: Voice) => side * (seat + 1)

const seenBy = ({ x, y, z, at }: From, [l, t, w, h]: HallShown['box']): HallShown['box'] => [
  at.x + (l - at.x) * z + x,
  at.y + (t - at.y) * z + y,
  w * z,
  h * z,
]

export function hallOn() {
  let at: Hall | null = null
  let [there, near, hers, soft] = [still([0]), still([1]), still([0]), still([0])]
  let voices = new Map<number, Going>()
  let from = SEATED
  let louds = new Map<number, () => number>()
  return {
    /** Nobody asks for it: it goes from where it is. */
    be: (next: Hall | null, now: number, quick: boolean) => {
      const ms = (n: number) => (quick ? 0 : n)
      const opening = next !== null && whole(there, now) < 0.01
      if (next) at = next
      if (opening) [near, hers] = [still([1]), still([0])]
      there = headFor(there, [next ? 1 : 0], now, ms(next ? TIMES.comes : TIMES.goes))
      if (!next) voices = new Map()
      if (!next) return
      near = headFor(near, [0], now, ms(TIMES.comes * 1.4))
      soft = headFor(soft, [next.behind ? 1 : 0], now, ms(TIMES.soft))
      const wakes = next.awake ? HERS.awake : HERS.asleep
      hers = headFor(hers, [wakes], now, ms(TIMES.wakes), opening && !quick ? AFTER : 0)
    },
    hear: (all: readonly Voice[], now: number, quick: boolean) => {
      const on = new Map(all.map((v) => [nameOf(v), v.gives]))
      louds = new Map(all.flatMap((v) => (v.loud && !quick ? [[nameOf(v), v.loud] as const] : [])))
      for (const name of new Set([...voices.keys(), ...on.keys()]))
        voices.set(name, headFor(voices.get(name) ?? still([0]), [on.get(name) ?? 0], now, quick ? 0 : TIMES.voice))
    },
    look: (eye: From) => {
      from = eye
    },
    /** Someone at the table is heard: their light goes on. */
    speaks: () => louds.size > 0,
    goes: (now: number) => [there, near, hers, soft, ...voices.values()].some((g) => moving(g, now)),
    /** It covers the room behind it. */
    whole: (now: number) => at !== null && whole(there, now) > 0.999,
    /** `loud` is how loud she is, 0…1. */
    shows: (now: number, loud: number): HallShown | null => {
      const is = whole(there, now)
      if (!at || is <= 0.001) return null
      const { which, left, top, w, h, stage } = at.place
      const lights = [...voices].flatMap(([name, g]) => {
        const { x, y } = lightOf(which, name < 0 ? -1 : 1, Math.abs(name) - 1)
        const says = louds.get(name)
        const lit = says ? BETWEEN + (1.35 - BETWEEN) * Math.min(1, says()) : 1
        return [x, y, whole(g, now) * lit, says ? ((now + name * 370) % WAVES) / WAVES : 0]
      })
      return {
        which,
        box: seenBy(from, [stage.x + left, stage.y + top, w, h]),
        eye: EYES[which],
        there: is,
        near: whole(near, now),
        soft: whole(soft, now),
        hers: (valueAt(hers, now)[0] ?? 0) + HERS.voice * loud * is,
        voices: lights.slice(0, VOICES * 4),
      }
    },
  }
}

export type HallOn = ReturnType<typeof hallOn>
