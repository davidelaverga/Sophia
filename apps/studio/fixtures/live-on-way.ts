// How long the way takes with the stops they want on it, and after how long they come to each: that is reckoned by a map (live/see.mjs), and
// written into the one trip (live-one-trip.ts). What isn't found out has no hour. The place itself was chosen among some (live-options.ts),
// or named.
import { ask } from './live-ask.ts'
import { homeOf, stopsOn, thereOf, type OneTrip, type Stop, type Way } from './live-one-trip.ts'
import { toFive, upToFive } from './live-one-view.ts'
import { optionCalled } from './live-options.ts'
import { full, type Facts, type WayAsked } from './live-route-rules.ts'

/** As a map finds it, by how it is called. */
const addresses = new Map<string, string>()
export const isAt = (place: string, address: string): void => {
  addresses.set(place.toLowerCase(), address)
}
function addressOf({ place, town }: Stop): string {
  if (town !== '') return full(place, town)
  const found = optionCalled(place)
  return addresses.get(place.toLowerCase()) ?? (found ? full(found.name, found.town) : place)
}
const townIn = (address: string): string => address.split(',').slice(1).join(',').trim()
/** So many minutes longer with it, it is another place that is called the same. */
const TOO_FAR = 90
const HOUR = 60

export interface Ends {
  home: string
  /** Where they go, as a map finds it. */
  there: string
  date: string
}
type Run = <T>(is: (signal: AbortSignal) => Promise<T>) => Promise<T>
/** The same way on the same day is asked once, whatever hour they leave: a trip that is moved by ten minutes stays as long as it is. */
const known = new Map<string, Facts>()
async function factsOf(way: WayAsked, date: string, leaves: number | null, run: Run): Promise<Facts | null> {
  const key = [way.from, way.to, date, ...way.stops].join('|')
  const was = known.get(key)
  if (was) return was
  const { facts } = await run((signal) => ask('way', { way, date, leaves }, signal))
  if (facts) known.set(key, facts)
  return facts
}
/** Each with its hour, one after another, as the parts of the way come. */
function placed(its: readonly Stop[], stops: readonly string[], { legs = [], hours }: Facts, drive: number): Stop[] {
  let after = 0
  // Going round to one of them makes the drive longer, and never shorter.
  const adds = Math.max(0, upToFive(hours * HOUR) - drive)
  return its.map((stop, i) => {
    after += legs[i] ?? 0
    const isLast = i === its.length - 1
    return { ...stop, town: townIn(stops[i] ?? ''), after: toFive(after * HOUR), adds: isLast ? adds : 0 }
  })
}
const leavesAt = (is: Way | null): number | null => (is ? is.from / HOUR : null)
async function reckons(one: OneTrip, way: Stop['way'], { home, there, date }: Ends, run: Run): Promise<Stop[]> {
  const its = stopsOn(one, way).filter(({ place }) => place !== '')
  const drive = one.drive[way]
  if (its.length === 0 || drive === null) return its
  const [from, to] = way === 'back' ? [there, home] : [home, there]
  const stops = its.map(addressOf)
  const leaves = leavesAt(way === 'back' ? homeOf(one) : thereOf(one))
  const facts = await factsOf({ from, to, stops, by: 'car', without: [] }, date, leaves, run)
  const isOnIt = facts?.legs?.length === its.length + 1 && facts.hours * HOUR - drive < TOO_FAR
  return facts && isOnIt ? placed(its, stops, facts, drive) : its
}
/** The same trip with every stop where it is on the way. */
export async function onTheWay(one: OneTrip, ends: Ends, run: Run): Promise<OneTrip> {
  if (one.trains) return one
  const all = await Promise.all((['there', 'back'] as const).map((way) => reckons(one, way, ends, run)))
  const its = new Map(all.flat().map((stop) => [stop.id, stop]))
  return { ...one, parts: one.parts.map((part) => its.get(part.id) ?? part) }
}
