// Where a stop is on its way: after how long they get there, and how long all of it takes then. That is reckoned (live/see.mjs), and what isn't
// found out has no hour. The place itself was chosen among some (live-options.ts), or named.
import { ask, type Break, type Compared, type Spot, type Wants } from './live-ask.ts'
import { optionCalled } from './live-options.ts'
import { full, type Facts, type WayAsked } from './live-route-rules.ts'

/** As a map finds it, by how it is called. */
const addresses = new Map<string, string>()
export const isAt = (place: string, address: string): void => {
  addresses.set(place.toLowerCase(), address)
}
function addressOf({ place, at }: Break): string {
  if (at) return full(place, at.town)
  const found = optionCalled(place)
  return addresses.get(place.toLowerCase()) ?? (found ? full(found.name, found.town) : place)
}
const townIn = (address: string): string => address.split(',').slice(1).join(',').trim()
/** So much longer with it, it is another place that is called the same. */
const TOO_FAR = 1.5

type Placed = Omit<Break, 'at'>
/** Each stop with its hour, one after another, as the parts of the way come. */
function placed(its: readonly Placed[], stops: readonly string[], facts: Facts, key: string): Break[] {
  let after = 0
  return its.map((b, i) => {
    after += facts.legs?.[i] ?? 0
    const source = optionCalled(b.place)?.source ?? ''
    return { ...b, at: { town: townIn(stops[i] ?? ''), source, after, of: facts.hours, km: facts.km, key } }
  })
}
interface Day {
  date: string
  /** When they set off as it is planned now. */
  sets: number | null
}
type OfWay = Day & { way: Break['way'] }
type Run = <T>(is: (signal: AbortSignal) => Promise<T>) => Promise<T>
/** That way as it is asked for, and when they set off on it. */
function wayWith({ wants, home }: Compared, spot: Spot, its: readonly Break[], { sets, way }: OfWay) {
  const ends = [home?.name ?? wants.home, full(spot.name, spot.town)]
  const [from = '', to = ''] = way === 'back' ? ends.toReversed() : ends
  const asked: WayAsked = { from, to, stops: its.map(addressOf), by: 'car', without: [] }
  return { asked, leaves: way === 'back' ? wants.homeFrom : (wants.leave ?? sets) }
}
async function reckons(compared: Compared, spot: Spot, day: OfWay, run: Run): Promise<readonly Break[]> {
  const { wants } = compared
  const its = wants.breaks.filter((b) => b.way === day.way && b.place !== '')
  const { asked, leaves } = wayWith(compared, spot, its, day)
  const { from, to, stops } = asked
  const key = [from, to, day.date, wants.leave, wants.homeFrom, ...its.map(({ place }) => place)].join('|')
  if (its.every(({ at }) => at?.key === key)) return its
  const { facts } = await run((signal) => ask('way', { way: asked, date: day.date, leaves }, signal))
  const bare = its.map(({ at: _at, ...b }) => b)
  const isOnIt = facts?.legs?.length === its.length + 1 && facts.hours - (spot.way?.hours ?? 0) < TOO_FAR
  return facts && isOnIt ? placed(bare, stops, facts, key) : bare
}
const hasStops = ({ by, breaks }: Wants): boolean => by === 'car' && breaks.some(({ place }) => place !== '')
/** The same with every stop where it is on the way to that place. */
export async function onTheWay(compared: Compared, spot: Spot, day: Day, run: Run): Promise<Compared> {
  const { wants } = compared
  if (!hasStops(wants)) return compared
  const all = await Promise.all(
    (['there', 'back'] as const).map((way) => reckons(compared, spot, { ...day, way }, run)),
  )
  const named = all.flat()
  const same = (b: Break) => named.find((one) => b.place !== '' && one.way === b.way && one.place === b.place)
  return { ...compared, wants: { ...wants, breaks: wants.breaks.map((b) => same(b) ?? b) } }
}
