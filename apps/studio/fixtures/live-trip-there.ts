// The day in one place, as it is known: what they want of it is written down, the places are looked for, and the one trip (live-one-trip.ts)
// is made and reckoned with what services know: how long the way takes at that hour, which trains go, where the stops are on it, how the sky
// will be. A model only plans what one could do there; the hours of the way are never its own.
import {
  ask,
  asksLong,
  type Compared,
  type Found,
  type Planned,
  type Spot,
  type Tell,
  type Trip,
  type Wants,
} from './live-ask.ts'
import { lines } from './live-lines.ts'
import { onTheWay } from './live-on-way.ts'
import { thereOf, things, type Minute, type OneTrip, type Train } from './live-one-trip.ts'
import { goesBy, planOf, tripFrom, tripOf, wantsOf } from './live-one-view.ts'
import { choosable, chosenSoFar } from './live-options.ts'
import { pageOf } from './live-pages.ts'
import { full } from './live-route-rules.ts'
import type { LiveTrip } from './live-trip-card.ts'

/** What asks for something that takes a while: in the foreground it can be stopped, meanwhile it goes with what it is for. */
export type Run = <T>(is: (signal: AbortSignal) => Promise<T>) => Promise<T>
export type Came = (tell: Tell) => void
const HOUR = 60

/* ── What they want of it, as far as they have said it ── */
/** So much they had said when it was written down last. */
const heard = new WeakMap<LiveTrip, number>()
const saidSoFar = (): number => lines().filter(({ who }) => who === 'you').length
async function briefFor(trip: Trip, was: Wants | null, signal: AbortSignal): Promise<Wants> {
  // What stands there already may have been given up since: only what is new is told again.
  const chose = chosenSoFar(was !== null)
  const is = await ask('brief', { trip, lines: lines(), was, chose: chose.says }, signal)
  chose.isWritten()
  // What was found on a page is still from there once it is part of the day.
  const its = is.things.map((t) => {
    const source = t.isHome ? '' : pageOf(t.name, t.place)
    return source === '' ? t : { ...t, source }
  })
  return { ...is, things: its }
}
export const hears = (trip: Trip, was: Wants | null, run: Run): Promise<Wants> =>
  run((signal) => briefFor(trip, was, signal))
/** Said something more since: that counts as well, before the day is planned. */
async function stillSo(card: LiveTrip, compared: Compared, run: Run): Promise<Compared> {
  if (heard.get(card) === saidSoFar()) return compared
  heard.set(card, saidSoFar())
  const { home, by, where, isFixed } = compared.wants
  const wants = await hears(card.trip, compared.wants, run)
  // The places were compared for that start and that way of travelling: another one is a change of its own.
  return { ...compared, wants: { ...wants, home, by, where, isFixed } }
}
/** The places it could be, and what is so of each. */
export async function finds(card: LiveTrip, run: Run, came: Came, trip: Trip = card.trip): Promise<Compared> {
  heard.set(card, saidSoFar())
  return run((signal) => asksLong('spots', { trip, lines: lines(), wants: trip.wants ?? null }, came, signal))
}
/** The same places by other means, at other hours or on another day. */
export async function anew(card: LiveTrip, compared: Compared, run: Run): Promise<Compared> {
  const { wants, home, spots } = compared
  const is = await run((signal) => ask('ways', { trip: card.trip, wants, home, spots }, signal))
  return { ...compared, ...is }
}

/* ── The trip as it is known there ── */
export interface There {
  compared: Compared
  spot: Spot
  date: string
  /** As it is told to whoever looks something up for it. */
  trip: Trip
}
export const thereFor = ({ trip, date }: LiveTrip, compared: Compared, spot: Spot): There => {
  const { wants } = compared
  const { home: from, by, wishes } = wants
  return { compared, spot, date, trip: { ...trip, where: spot.name, isPlace: true, from, by, wishes, wants } }
}

/* ── Reckoned ── */
const goesAt = (all: readonly Train[], is: OneTrip['leave']): boolean =>
  is?.isExact === true && all.some(({ from }) => from === is.at)
const lastOf = (one: OneTrip): Minute => Math.max(0, ...things(one).map(({ from, len }) => from + len))
/** Trains are looked up for an hour: for another one others go, unless it is one of those that are known. */
const there = (one: OneTrip): string => JSON.stringify([one.leave, one.arrive, things(one)[0]?.from])
const back = (one: OneTrip): string => JSON.stringify([one.homeFrom, one.homeBy, one.night, lastOf(one)])
function isAnotherTrain(was: OneTrip, is: OneTrip, trains: NonNullable<OneTrip['trains']>): boolean {
  return (
    (there(was) !== there(is) && !goesAt(trains.there, is.leave)) ||
    (back(was) !== back(is) && !goesAt(trains.back, is.homeFrom))
  )
}
/** Until so late a sky is asked for at all. */
const DAWN = 29 * HOUR
/** What was looked up was for other hours than the trip has now: another train, the traffic of another time, or a longer evening. */
function isElsewhen(was: OneTrip, is: OneTrip, { sky }: Spot): boolean {
  const [ends, seen] = [Math.min(DAWN, lastOf(is)), ((sky?.hours.at(-1)?.hour ?? 99) + 1) * HOUR]
  if (ends > seen && lastOf(was) !== lastOf(is)) return true
  if (is.trains) return isAnotherTrain(was, is, is.trains)
  const [before, now] = [thereOf(was), thereOf(is)]
  return before !== null && now !== null && Math.abs(before.from - now.from) > HOUR
}
async function lookedUpFor({ compared, spot, trip }: There, one: OneTrip, run: Run): Promise<Spot> {
  const leaves = one.trains ? null : thereOf(one)
  const wants = { ...wantsOf(one, compared.wants), ...(leaves && { leave: leaves.from / HOUR }) }
  try {
    const { spots } = await run((signal) => ask('ways', { trip, wants, home: compared.home, spots: [spot] }, signal))
    const [now] = spots
    return now?.way ? { ...now, id: spot.id, sky: now.sky ?? spot.sky } : spot
  } catch (e) {
    // Stopped, it is over; anything else leaves the way as it is known.
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    return spot
  }
}
/** The place with its way and its sky, as they were when a trip was reckoned. */
const reckonedFor = new WeakMap<OneTrip, Spot>()
/** The same trip with everything that somebody else knows: the way at those hours, and each stop where it is on it. */
export async function reckons(at: There, is: OneTrip, was: OneTrip, run: Run): Promise<OneTrip> {
  const { compared, date } = at
  const spot = isElsewhen(was, is, at.spot) ? await lookedUpFor(at, is, run) : at.spot
  const ends = { home: compared.home?.name ?? compared.wants.home, there: full(spot.name, spot.town), date }
  const one = await onTheWay(spot === at.spot ? is : goesBy(is, spot), ends, run)
  reckonedFor.set(one, spot)
  return one
}
/** Everything that is seen of it, made from the trip as it is now. */
export function seenAs({ whole }: LiveTrip, at: There, one: OneTrip): Planned {
  const spot = reckonedFor.get(one) ?? at.spot
  const spots = at.compared.spots.map((s) => (s.id === spot.id ? spot : s))
  const compared = { ...at.compared, spots }
  const { ways: _ways, ...found } = whole.found
  const ways = spot.way && { ways: { ...spot.way, looked: compared.looked } }
  return planOf(one, { ...whole, found: { ...found, place: spot.name, spot, sky: spot.sky, compared, ...ways } })
}

/* ── Made ── */
/** What takes place at its hour was found with it. */
function withHours(one: OneTrip): OneTrip {
  const found = choosable()
  const parts = one.parts.map((p) => {
    const its = p.kind === 'thing' ? found.find(({ is }) => is.name === p.name)?.is : undefined
    return p.kind === 'thing' && its ? { ...p, own: its.own ?? null, source: p.source || its.source } : p
  })
  return { ...one, parts }
}
/** Only what they go there for, and the way: all of it is reckoned, and nothing thought out. */
async function onlyThat(card: LiveTrip, at: There, run: Run): Promise<Planned> {
  const { compared, spot } = at
  const { one, but } = tripFrom({ wants: compared.wants, place: spot.name, way: spot.way, isInWeek: false })
  const is = withHours(one)
  const plan = seenAs(card, at, await reckons(at, is, is, run))
  return but === '' ? plan : { ...plan, but }
}
/** What was found of each place there, on that day: gone back to, it isn't looked for again. */
const known = new WeakMap<LiveTrip, Map<string, Found>>()
async function foundThere(card: LiveTrip, { compared, spot, trip }: There, run: Run, came: Came): Promise<Found> {
  const all = known.get(card) ?? new Map<string, Found>()
  known.set(card, all)
  const key = `${card.date} ${spot.town}`
  const is = all.get(key) ?? (await run((signal) => asksLong('found', { trip, spot }, came, signal)))
  all.set(key, is)
  const { ways: _ways, ...others } = is
  const ways = spot.way && { ways: { ...spot.way, looked: compared.looked } }
  return { ...others, spot, sky: spot.sky, compared, ...ways }
}
/** From here on what they say no longer reaches the plan that is being made: until then it is made from the whole talk. */
const planning = new WeakSet<LiveTrip>()
export const isBeingPlanned = (card: LiveTrip): boolean => planning.has(card)
/** Where the stops are on the way has to be known before a day is planned round it. */
async function withStops(at: There, run: Run): Promise<There> {
  const { compared, spot, trip } = at
  const { wants } = compared
  const bare = tripOf({ wants, place: spot.name, way: spot.way, isInWeek: false }, { blocks: [] })
  const { breaks } = wantsOf(await reckons(at, bare, bare, run), wants)
  const is = { ...wants, breaks }
  return { ...at, compared: { ...compared, wants: is }, trip: { ...trip, wants: is } }
}
interface ThereBy {
  run: Run
  came: Came
  /** The trip as it stands, where there is one. */
  one?: OneTrip | null
  /** What they do there is thought out as a whole, for these words of theirs. */
  change?: string | null
}
/** What one could do there is thought out by a model; what comes of it is the one trip, and changes as any other from then on. */
async function wholeDay(card: LiveTrip, bare: There, { run, came, one = null, change = null }: ThereBy) {
  const at = await withStops(bare, run)
  const { compared, spot, trip } = at
  const found = await foundThere(card, at, run, came)
  const { one: _one, ...stands } = card.whole
  const isThere = change !== null && one?.size === 'day' && card.kept !== null
  planning.add(card)
  try {
    const plan = isThere
      ? await run((signal) =>
          asksLong('replan', { plan: { ...stands, found }, latest: change, lines: lines(), search: '' }, came, signal),
        )
      : await run((signal) => ask('plan', { trip, found, lines: lines() }, signal))
    const its = { wants: compared.wants, place: spot.name, way: spot.way, isInWeek: one?.inWeek ?? false }
    const is = withHours(tripOf(its, plan))
    return planOf(await reckons(at, is, is, run), plan)
  } finally {
    planning.delete(card)
  }
}
/** Another town: what they stop at on the way to the old one is not on this one. */
function goesThere(one: OneTrip, spot: Spot): OneTrip {
  const is = goesBy(one, spot)
  if (one.where === spot.name) return is
  const parts = is.parts.map((p) =>
    p.kind === 'stop' ? { ...p, place: '', town: '', source: '', after: null, adds: 0 } : p,
  )
  return { ...is, where: spot.name, parts }
}
/** The day there: the trip as it stands goes there, or it is made. */
export async function dayAt(card: LiveTrip, was: Compared, spot: Spot, by: ThereBy): Promise<Planned> {
  const { run, one = null, change = null } = by
  const compared = one ? { ...was, wants: wantsOf(one, was.wants) } : await stillSo(card, was, run)
  // What was planned for one place, or for one day, doesn't go for another; what they go for by themselves does.
  if (one && change === null && (one.size === 'only' || card.kept !== null)) {
    const [at, is] = [thereFor(card, compared, spot), goesThere({ ...one, home: compared.wants.home }, spot)]
    return seenAs(card, at, await reckons(at, is, is, run))
  }
  if (change === null && compared.wants.size === 'only') return onlyThat(card, thereFor(card, compared, spot), run)
  const wants = { ...compared.wants, size: 'day' as const }
  return wholeDay(card, thereFor(card, { ...compared, wants }, spot), by)
}
/** All they have said until now is in it. */
export const isHeard = (card: LiveTrip): void => {
  heard.set(card, saidSoFar())
}
