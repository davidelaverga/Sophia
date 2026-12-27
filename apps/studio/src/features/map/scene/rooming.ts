// The rooms seen from outside (docs/plans/studio-room.md): the Studio's own, as many times as a person has projects, about
// the one the eye would go into. How each is lit says who is in it: a light on the table for everyone there, and Sophia's.
// Going into one its front wall is whole again, and the others go. Pure but for the time it is given.
import type { Office } from '../set/office.ts'
import { lightOf } from '../set/place.ts'
import { headFor, moving, still, valueAt, type Going } from './tween.ts'

/** One of them: where, in metres, and who is in it. */
export interface Room3 {
  id: string
  x: number
  y: number
  /** How many people. */
  people: number
  sophia: boolean
  pointed: boolean
  office: Office
}
export interface Rooms3 {
  /** The one the eye is over, and goes into. */
  main: string
  all: readonly Room3[]
}

/** As it is drawn. */
export interface RoomShown {
  id: string
  office: Office
  /** From the main one, in metres. */
  x: number
  y: number
  /** How much of its lamps is on, 0…1, and of her light. */
  lit: number
  hers: number
  /** As HallShown has them. */
  voices: readonly number[]
}
export interface RoomsShown {
  /** How far they are seen from outside, 0…1. */
  apart: number
  /** And how far their front walls are down: never in the way of the eye. */
  cut: number
  all: readonly RoomShown[]
}

const TIMES = { apart: 1250, lit: 420, falls: 170, rises: 620 }
/** With people the lamps are on; pointed at, they come on; and otherwise it rests. */
const LIT = { people: 1, pointed: 0.72, rests: 0 }
const HERS = { there: 0.5, rests: 0.05 }
/** What each who is there gives to the table. */
const GIVES = 0.75
const PLACES = 8

const seatsOf = (people: number) =>
  Array.from({ length: Math.min(PLACES, people) }, (_, i) => ({
    side: i % 2 === 0 ? (-1 as const) : (1 as const),
    seat: Math.floor(i / 2),
  }))

/** What each has: its lamps, her light, and what everyone gives. */
const goalOf = ({ people, sophia, pointed }: Room3): readonly number[] => [
  people > 0 ? LIT.people : pointed ? LIT.pointed : LIT.rests,
  sophia ? HERS.there : HERS.rests,
  people > 0 ? GIVES : 0,
]

export function rooming() {
  let rooms: Rooms3 | null = null
  let apart = still([0])
  // Behind whoever sets out it is down at once, and up again only once they are in.
  let cut = still([0])
  const lights = new Map<string, Going>()
  const at = (id: string) => rooms?.all.find((r) => r.id === id)
  /** How far, in metres, the one the eye is over now is from the one it was over; null where it is the same. */
  const moved = (next: Rooms3): { x: number; y: number } | null => {
    if (!rooms || next.main === rooms.main) return null
    const [was, is] = [at(rooms.main), at(next.main)]
    return was && is ? { x: is.x - was.x, y: is.y - was.y } : null
  }
  return {
    /** Says how far the one the eye is over is from the one it was over, where that is another. */
    be: (next: Rooms3 | undefined, now: number, quick: boolean) => {
      apart = headFor(apart, [next ? 1 : 0], now, quick ? 0 : TIMES.apart)
      const [ms, wait] = quick ? [0, 0] : next ? [TIMES.falls, 0] : [TIMES.rises, TIMES.apart * 0.94]
      cut = headFor(cut, [next ? 1 : 0], now, ms, wait)
      if (!next) return null
      const by = moved(next)
      rooms = next
      for (const room of next.all)
        lights.set(
          room.id,
          headFor(lights.get(room.id) ?? still(goalOf(room)), goalOf(room), now, quick ? 0 : TIMES.lit),
        )
      return by
    },
    goes: (now: number) => [apart, cut, ...lights.values()].some((g) => moving(g, now) || g.began > now),
    shows: (now: number): RoomsShown | null => {
      const [is, down] = [valueAt(apart, now)[0] ?? 0, valueAt(cut, now)[0] ?? 0]
      const main = rooms && at(rooms.main)
      if (Math.max(is, down) <= 0.001 || !rooms || !main) return null
      return {
        apart: is,
        cut: Math.min(1, Math.max(0, down)),
        all: rooms.all.map((room) => {
          const [lit = 0, hers = 0, gives = 0] = valueAt(lights.get(room.id) ?? still(goalOf(room)), now)
          return {
            id: room.id,
            office: room.office,
            x: room.x - main.x,
            y: room.y - main.y,
            lit,
            hers,
            voices: seatsOf(room.people).flatMap(({ side, seat }) => {
              const { x, y } = lightOf('wide', side, seat)
              return [x, y, gives, 0]
            }),
          }
        }),
      }
    },
  }
}
