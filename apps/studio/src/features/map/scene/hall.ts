// The Studio's room in the world (docs/plans/studio-room.md): how much of it is there, how it lies about the map, how far
// Sophia has woken in it, who sits there, and whose light is on the table. Pure but for the time it is given.
import { ease, type Camera, type View } from '../camera.ts'
import { eye3In, lieBetween, sameLie, type Left, type Lie } from '../set/lie.ts'
import { lightOf, type Place3, type Which } from '../set/place.ts'
import { headFor, moving, still, valueAt, type Going } from './tween.ts'

export interface Hall {
  which: Which
  /** What is on the map is on its table, or on its board. */
  lie: Lie
  /** Her orb there is the page's own, as in the Studio: it isn't drawn a second time. */
  own: boolean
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

/** Someone on their seat: where that is in the room, how large they are, in metres, and the picture of them. */
export interface Seated3 {
  from: HTMLCanvasElement
  at: Place3
  size: number
  /** Which drawing of them it is now, and how far up they are and how much they give, in parts of their size. */
  is: () => { turn: number; up: number; tall: number }
}

/** The room at one moment, as it is drawn. */
export interface HallShown {
  lie: Lie
  /** It is on its way to lying otherwise: what flies from one to the other is before all of it. */
  swings: boolean
  own: boolean
  there: number
  /** How far out of focus it is, 0…1. */
  soft: number
  /** How far the lights are turned up, 0…1: where one reads, the evening is less dark than where one talks. */
  reads: number
  /** How strong her light is. */
  hers: number
  /** Of each light on the table: where, in metres from its middle, how much, and how far its wave has gone, 0…1. */
  voices: readonly number[]
  seats: readonly Seated3[]
}

/** As many lights as the table has at once. */
export const VOICES = 8
/** How long it takes to come, to go, for her to wake and for a voice to be seen. */
const TIMES = { comes: 1500, goes: 700, wakes: 2400, voice: 620, soft: 900, swings: 1250 }
/** One section leaves it a moment before the next has it. */
const HELD = 160
/** After the room she is in: her light comes up last. */
const AFTER = 420
/** Her light over the table: asleep, with people, and how much more at her loudest. */
const HERS = { asleep: 0.16, awake: 0.34, voice: 0.62 }

/** How often a voice sends a wave over the table; and how much of its light is there between two words. */
const WAVES = 1500
const BETWEEN = 0.5

const whole = (g: Going | undefined, now: number) => Math.min(1, Math.max(0, valueAt(g ?? still([0]), now)[0] ?? 0))
const nameOf = ({ side, seat }: Voice) => side * (seat + 1)

/** The room on its way to lying otherwise: one eye in it goes from where the last look had it to where the next has it. */
function lying() {
  let to: Lie | null = null
  let from: { left: Left; began: number } | null = null
  let last: Left | null = null
  return {
    be: (next: Lie, now: number, quick: boolean) => {
      if (to && sameLie(to, next)) return
      from = last && !quick ? { left: last, began: now } : null
      to = next
    },
    /** It isn't there: the next one it lies as, it is. */
    gone: () => {
      last = null
    },
    goes: (now: number) => from !== null && now - from.began < TIMES.swings,
    is: (now: number, look: { c: Camera; view: View }): Lie | null => {
      const t = from ? (now - from.began) / TIMES.swings : 1
      if (t >= 1) from = null
      const lie = to && from ? lieBetween(from.left, to, ease(Math.max(0, t)), look) : to
      last = lie && { eye: eye3In(lie, look.c, look.view), metre: lie.metre }
      return lie
    },
  }
}

/** What of it comes and goes by itself: all of it, her light, how far out of focus it is, and the light to read by. */
function coming() {
  let is = { there: still([0]), hers: still([0]), soft: still([0]), reads: still([0]) }
  return {
    now: () => is,
    gone: (now: number) => whole(is.there, now) < 0.01,
    go: (now: number, quick: boolean) => {
      is = { ...is, there: headFor(is.there, [0], now, quick ? 0 : TIMES.goes, quick ? 0 : HELD) }
    },
    come: ({ behind, own, awake }: Hall, now: number, quick: boolean) => {
      const ms = (n: number) => (quick ? 0 : n)
      const opens = whole(is.there, now) < 0.01
      const reads = [own ? 0 : 1]
      is = {
        there: headFor(is.there, [1], now, ms(TIMES.comes)),
        soft: headFor(is.soft, [behind ? 1 : 0], now, ms(TIMES.soft)),
        reads: opens ? still(reads) : headFor(is.reads, reads, now, ms(TIMES.swings)),
        hers: headFor(
          opens ? still([0]) : is.hers,
          [awake ? HERS.awake : HERS.asleep],
          now,
          ms(TIMES.wakes),
          opens ? ms(AFTER) : 0,
        ),
      }
    },
  }
}

export function hallOn() {
  let at: Hall | null = null
  const [lies, comes] = [lying(), coming()]
  let voices = new Map<number, Going>()
  let seats: readonly Seated3[] = []
  let louds = new Map<number, () => number>()
  return {
    /** Nobody asks for it: it goes from where it is. */
    be: (next: Hall | null, now: number, quick: boolean) => {
      if (!next) {
        voices = new Map()
        comes.go(now, quick)
        return
      }
      at = next
      if (comes.gone(now)) lies.gone()
      lies.be(next.lie, now, quick)
      comes.come(next, now, quick)
    },
    hear: (all: readonly Voice[], now: number, quick: boolean) => {
      const on = new Map(all.map((v) => [nameOf(v), v.gives]))
      louds = new Map(all.flatMap((v) => (v.loud && !quick ? [[nameOf(v), v.loud] as const] : [])))
      for (const name of new Set([...voices.keys(), ...on.keys()]))
        voices.set(name, headFor(voices.get(name) ?? still([0]), [on.get(name) ?? 0], now, quick ? 0 : TIMES.voice))
    },
    seat: (all: readonly Seated3[]) => {
      seats = all
    },
    /** Someone at the table is heard: their light goes on. */
    speaks: () => louds.size > 0,
    goes: (now: number) =>
      lies.goes(now) ||
      [...Object.values(comes.now()), ...voices.values()].some((g) => moving(g, now) || g.began > now),
    /** It covers the room behind it. */
    whole: (now: number) => at !== null && whole(comes.now().there, now) > 0.999,
    /** `loud` is how loud she is, 0…1; `look`, how the map is looked at. */
    shows: (now: number, loud: number, look: { c: Camera; view: View }): HallShown | null => {
      const { there, hers, soft, reads } = comes.now()
      const is = whole(there, now)
      if (!at || is <= 0.001) return null
      const { which, own } = at
      const lie = lies.is(now, look) ?? at.lie
      const lights = [...voices].flatMap(([name, g]) => {
        const { x, y } = lightOf(which, name < 0 ? -1 : 1, Math.abs(name) - 1)
        const says = louds.get(name)
        const lit = says ? BETWEEN + (1.35 - BETWEEN) * Math.min(1, says()) : 1
        return [x, y, whole(g, now) * lit, says ? ((now + name * 370) % WAVES) / WAVES : 0]
      })
      return {
        lie,
        swings: lies.goes(now),
        own,
        there: is,
        soft: whole(soft, now),
        reads: whole(reads, now),
        hers: (valueAt(hers, now)[0] ?? 0) + HERS.voice * loud * is,
        voices: lights.slice(0, VOICES * 4),
        seats,
      }
    },
  }
}

export type HallOn = ReturnType<typeof hallOn>
