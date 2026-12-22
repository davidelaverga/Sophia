// The people who are in the project's room, as the room has them (docs/plans/project-map.md): each a small light on this
// side of the table. One who comes grows there and one who leaves goes out, the others move up, and as one speaks their
// light swells with their voice and falls on the floor before them. Outside React; the time is given.
import { envelope } from '../../light/motion.ts'
import { headFor, moving, still, valueAt, type Going } from './tween.ts'

/** Someone's place on the page, in its pixels, and how loud they are now, 0…1. */
export interface Person {
  id: string
  x: number
  y: number
  r: number
  voice: () => number
}

/** How they are at one moment: how much of them is there, and how much their voice lights. */
export interface Shining {
  x: number
  y: number
  r: number
  there: number
  voice: number
}

const TIMES = { comes: 620, moves: 520 }
/** Quieter than this there is nothing to draw of a voice. */
const HEARD = 0.015

interface One {
  going: Going
  voice: number
  /** Null for someone on their way out. */
  hear: (() => number) | null
}

export function crowdOn() {
  const all = new Map<string, One>()
  return {
    seat: (people: readonly Person[], now: number, calm: boolean) => {
      const ms = (n: number) => (calm ? 0 : n)
      const here = new Set(people.map((p) => p.id))
      for (const { id, x, y, r, voice } of people) {
        const was = all.get(id)
        const from = was?.going ?? still([x, y, r * 0.3, 0])
        const going = headFor(from, [x, y, r, 1], now, ms(was ? TIMES.moves : TIMES.comes))
        all.set(id, { going, voice: was?.voice ?? 0, hear: voice })
      }
      for (const [id, one] of all) {
        if (here.has(id)) continue
        const [x = 0, y = 0, r = 0] = one.going.to
        all.set(id, { ...one, going: headFor(one.going, [x, y, r, 0], now, ms(TIMES.moves)), hear: null })
      }
    },
    /** All of them `dt` seconds after they were last asked for. */
    shine: (now: number, dt: number): Shining[] => {
      for (const [id, one] of all) {
        if (!one.hear && !moving(one.going, now)) all.delete(id)
        else one.voice = envelope(one.voice, one.hear?.() ?? 0, dt)
      }
      return [...all.values()].map(({ going, voice }) => {
        const [x = 0, y = 0, r = 0, there = 0] = valueAt(going, now)
        return { x, y, r, there, voice }
      })
    },
    /** Whether anyone is on their way, or leaving. */
    goes: (now: number) => [...all.values()].some((o) => moving(o.going, now) || !o.hear),
    /** Whether anyone is heard: their light is alive for as long as that. */
    speaks: () => [...all.values()].some((o) => o.voice > HEARD || (o.hear?.() ?? 0) > HEARD),
  }
}

export type Crowd = ReturnType<typeof crowdOn>
