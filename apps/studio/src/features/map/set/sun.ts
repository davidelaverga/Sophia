// Where the sun is by the hour (docs/plans/room-alive.md): what it lights in the room goes on through the day as it does. The room's light is worked out
// beforehand (solid.ts) with the sun in five places. Pure.

/** The four besides noon's, which is the room's own. */
export type Low = 'early' | 'morning' | 'afternoon' | 'late'
export type Place = Low | 'noon'
export interface Sun {
  from: Place
  /** Where it goes next, and how much of that there is already: 0 while it is only `from`. */
  to: Place
  much: number
}

/** Each by the hour the sun is there. */
const AT: readonly { place: Place; hour: number }[] = [
  { place: 'early', hour: 7.5 },
  { place: 'morning', hour: 9.75 },
  { place: 'noon', hour: 12 },
  { place: 'afternoon', hour: 14.5 },
  { place: 'late', hour: 17 },
]
/** What it lights has an edge, and half way between two places it would be seen twice. So it is in one of them, and goes to the next in this many hours. */
const GOES = 0.5

const within = (n: number) => Math.min(1, Math.max(0, n))

const only = (place: Place): Sun => ({ from: place, to: place, much: 0 })

export function sunAt(hour: number): Sun {
  const [is, to] = [AT.findLast((one) => one.hour <= hour), AT.find((one) => one.hour > hour)]
  // Before the first of them, and from the last on.
  if (!is || !to) return only(is ? 'late' : 'early')
  const much = within((hour - (is.hour + to.hour) / 2) / GOES + 0.5)
  if (much === 0 || much === 1) return only(much === 0 ? is.place : to.place)
  return { from: is.place, to: to.place, much }
}

export const sunNow = (now = new Date()): Sun => sunAt(now.getHours() + now.getMinutes() / 60)
