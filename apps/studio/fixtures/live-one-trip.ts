// One trip, kept once. What they said, chose and found stands here a single time, to the minute; every hour that follows from it is reckoned,
// and the day, the map, the week and Google's calendar only show it. It changes by small, named changes and by nothing else: what a change
// doesn't name stays as it is, and what can't be is not done at all. Pure: which changes somebody's words ask for is decided elsewhere.

import type { PlanBlock } from './live-ask.ts'

/** Minutes from midnight of that day; what comes after midnight goes on counting, so half past twelve in the night after is 1470. */
export type Minute = number
const HOUR = 60
export const DAY = 24 * HOUR
/** From here on it is the next day, and no longer the night. */
const MORNING = DAY + 6 * HOUR
/** Whose word it is: theirs, that of a page, or only reckoned or guessed here. */
export type Whose = 'theirs' | 'found' | 'guessed'

export interface Stop {
  id: string
  kind: 'stop'
  way: 'there' | 'back'
  name: string
  /** Empty as long as they chose none: then it only makes the way longer. */
  place: string
  /** How a map finds it. */
  town: string
  source: string
  /** So long after they set off, driving only; null where nobody has reckoned it yet. */
  after: Minute | null
  /** So much further it makes the drive. */
  adds: Minute
  len: Minute
}
/** What else is known of it, only to be shown: a program for the day has more of that than a dinner at somebody's home. */
export type Shown = Pick<PlanBlock, 'look' | 'note' | 'place' | 'state' | 'open'>
export interface Thing {
  id: string
  kind: 'thing'
  name: string
  place: string
  source: string
  /** When THEY are there. */
  from: Minute
  fromIs: Whose
  len: Minute
  lenIs: Whose
  /** When it begins and ends by itself, such as a festival they only join at midnight. */
  own: { from: Minute; until: Minute | null } | null
  /** At somebody's home: no place that could be looked up. */
  isHome: boolean
  shown: Shown | null
}
export type Part = Stop | Thing
/** At that hour, or not before it. */
export interface Sets {
  at: Minute
  isExact: boolean
}
/** A train that was looked up, with the walk to it and from it. */
export interface Train {
  id: string
  from: Minute
  until: Minute
  before: Minute
  after: Minute
}
export interface OneTrip {
  home: string
  where: string
  /** For what they go there for and nothing else, or for a day that was planned there. */
  size: 'only' | 'day'
  by: PlanBlock['by']
  /** How long the way takes without a stop; null where nobody has found out. */
  drive: { there: Minute | null; back: Minute | null }
  /** The trains that go, for who doesn't drive. */
  trains: { there: readonly Train[]; back: readonly Train[] } | null
  leave: Sets | null
  /** By when they want to be there. */
  arrive: Minute | null
  night: 'stays' | 'home' | 'open'
  /** When they set off for home; on the next day it goes on counting. */
  homeFrom: Sets | null
  /** By when they want to be home. */
  homeBy: Minute | null
  parts: readonly Part[]
  /** It stands in their calendar here, always as it is now. */
  inWeek: boolean
}

/* ── What follows from it ── */
const endOf = ({ from, len }: Pick<Thing, 'from' | 'len'>): Minute => from + len
/** Whoever is there before the hour has time to park; a day of their own begins when they get there. */
const before = ({ size }: OneTrip): Minute => (size === 'only' ? 15 : 0)
const written = ({ parts }: OneTrip): Thing[] =>
  parts.filter((p) => p.kind === 'thing').toSorted((a, b) => a.from - b.from)
export const stopsOn = ({ parts }: OneTrip, way: Stop['way']): Stop[] =>
  parts
    .filter((p) => p.kind === 'stop')
    .filter((p) => p.way === way)
    .toSorted((a, b) => (a.after ?? Infinity) - (b.after ?? Infinity))
/** All of that way, driving and stopping. */
const lenOf = (drive: Minute, stops: readonly Stop[]): Minute =>
  stops.reduce((all, { len, adds }) => all + len + adds, drive)
/** By then they have to be on their way home. */
function mustGo(trip: OneTrip): Minute {
  const { homeFrom, homeBy, drive, trains } = trip
  const latest =
    homeBy === null || trains || drive.back === null ? Infinity : homeBy - lenOf(drive.back, stopsOn(trip, 'back'))
  return homeFrom?.isExact ? Math.min(homeFrom.at, latest) : latest
}
/** So much of something is left at least, where it has to make room. */
const LEAST = 30
/** What they do there, one after another. A length that nobody gave makes room for what comes next. */
export function things(trip: OneTrip): Thing[] {
  const goes = mustGo(trip)
  return written(trip).map((one, i, all) => {
    const until = Math.min(all[i + 1]?.from ?? Infinity, goes)
    const isFree = one.lenIs !== 'theirs' && until - one.from >= LEAST
    return isFree && endOf(one) > until ? { ...one, len: until - one.from } : one
  })
}

export interface Way {
  from: Minute
  until: Minute
  stops: readonly { stop: Stop; from: Minute }[]
  /** Which train it is. */
  train?: string
}
/** The way as it is driven from that hour on, with each stop where they come to it. */
function driven(from: Minute, drive: Minute, stops: readonly Stop[]): Way {
  let stood = 0
  const its = stops.map((stop, i) => {
    // Where nobody has found out where it is, the stops are spread over the way.
    const at = from + (stop.after ?? Math.round((drive * (i + 1)) / (stops.length + 1))) + stood
    stood += stop.len
    return { stop, from: at }
  })
  return { from, until: from + lenOf(drive, stops), stops: its }
}
const ridden = (it: Train | undefined): Way | null =>
  it ? { from: it.from, until: it.until, stops: [], train: it.id } : null
const nearest = (all: readonly Train[], at: Minute): Train | undefined =>
  all.toSorted((a, b) => Math.abs(a.from - at) - Math.abs(b.from - at))[0]
/** The last one that is there in time, or the first that goes once they can. */
function trainFor(all: readonly Train[], { from, by }: { from: Minute; by: Minute | null }): Train | undefined {
  const some = all.filter((t) => t.from - t.before >= from).toSorted((a, b) => a.from - b.from)
  return (by === null ? undefined : some.findLast((t) => t.until + t.after <= by)) ?? some[0]
}
/** When they have to be there: as they said, or in time for what comes first. */
function targetOf(trip: OneTrip): Minute | null {
  const [first] = written(trip)
  return trip.arrive ?? (first ? first.from - before(trip) : null)
}
const rodeThere = ({ leave }: OneTrip, trains: readonly Train[], by: Minute | null): Train | undefined =>
  leave?.isExact ? nearest(trains, leave.at) : trainFor(trains, { from: leave?.at ?? 0, by })
export function thereOf(trip: OneTrip): Way | null {
  const { drive, trains, leave } = trip
  const target = targetOf(trip)
  if (trains) return ridden(rodeThere(trip, trains.there, target))
  if (drive.there === null) return null
  const stops = stopsOn(trip, 'there')
  if (leave?.isExact || target === null) return driven(leave?.at ?? 9 * HOUR, drive.there, stops)
  return driven(Math.max(target - lenOf(drive.there, stops), leave?.at ?? 0), drive.there, stops)
}
const isHomeKnown = ({ night, homeFrom, homeBy }: OneTrip): boolean =>
  night === 'home' || homeFrom !== null || homeBy !== null
const rodeHome = ({ homeFrom, homeBy }: OneTrip, trains: readonly Train[], from: Minute): Train | undefined =>
  homeFrom?.isExact ? nearest(trains, homeFrom.at) : trainFor(trains, { from, by: homeBy })
/** The way home, where it is known how and when; nobody makes one up. */
export function homeOf(trip: OneTrip): Way | null {
  const { drive, trains, homeFrom, homeBy } = trip
  if (!isHomeKnown(trip)) return null
  const ends = Math.max(0, ...things(trip).map(endOf), thereOf(trip)?.until ?? 0)
  const from = Math.max(ends, homeFrom?.at ?? 0)
  if (trains) return ridden(rodeHome(trip, trains.back, from))
  if (drive.back === null) return null
  const stops = stopsOn(trip, 'back')
  if (homeFrom?.isExact) return driven(homeFrom.at, drive.back, stops)
  return driven(homeBy === null ? from : Math.max(from, homeBy - lenOf(drive.back, stops)), drive.back, stops)
}

/* ── What can't be ── */
export const clock = (at: Minute): string =>
  `${String(Math.floor((((at % DAY) + DAY) % DAY) / HOUR))}:${String(((at % HOUR) + HOUR) % HOUR).padStart(2, '0')}`
/** «0:30 in the night after», «10:00 the next day». */
export const whenOf = (at: Minute): string =>
  `${clock(at)}${at >= MORNING ? ' the next day' : at >= DAY ? ' in the night after' : ''}`
const EARLIEST = 3 * HOUR
/** How long a way takes is known no better than this: nobody is late by a few minutes that may as well not be. */
const ROUGH = 5
/** What doesn't go together: which it is, however its hours change, and the same in a sentence. */
export interface Wrong {
  key: string
  says: string
}
function wrongOnWay({ arrive }: OneTrip, there: Way, first: Thing | undefined): Wrong[] {
  const { from, until } = there
  const isLate = arrive !== null && until > arrive + ROUGH
  const isBefore = first !== undefined && first.from < until
  return [
    ...(from < EARLIEST ? [{ key: 'early', says: `They would set off at ${clock(from)}.` }] : []),
    ...(isLate
      ? [
          {
            key: 'late',
            says: `Setting off at ${clock(from)}, they are there at ${whenOf(until)}, and not by ${whenOf(arrive)}.`,
          },
        ]
      : []),
    ...(isBefore
      ? [
          {
            key: `before ${first.id}`,
            says: `“${first.name}” at ${whenOf(first.from)} is before they are there, at ${whenOf(until)}.`,
          },
        ]
      : []),
  ]
}
/** It goes on into the next one, or they come when it isn't on. */
function wrongWithin(one: Thing, next: Thing | undefined): Wrong[] {
  const { id, name, from, own } = one
  const isOver = next !== undefined && endOf(one) > next.from
  const isOff = own !== null && (from < own.from || (own.until !== null && from >= own.until))
  return [
    ...(isOver
      ? [
          {
            key: `both ${id} ${next.id}`,
            says: `“${name}” goes on until ${whenOf(endOf(one))}, and “${next.name}” is at ${whenOf(next.from)}.`,
          },
        ]
      : []),
    ...(isOff
      ? [
          {
            key: `off ${id}`,
            says: `“${name}” is from ${whenOf(own.from)}${own.until === null ? '' : ` to ${whenOf(own.until)}`}, and not at ${whenOf(from)}.`,
          },
        ]
      : []),
  ]
}
function wrongOnWayHome(trip: OneTrip, home: Way, last: Thing | undefined): Wrong[] {
  const { homeBy } = trip
  const isBefore = last !== undefined && home.from < endOf(last)
  return [
    ...(isBefore
      ? [
          {
            key: 'home',
            says: `They would set off for home at ${whenOf(home.from)}, and “${last.name}” goes on until ${whenOf(endOf(last))}.`,
          },
        ]
      : []),
    ...(homeBy !== null && home.until > homeBy + ROUGH
      ? [{ key: 'home late', says: `They are home at ${whenOf(home.until)}, and not by ${whenOf(homeBy)}.` }]
      : []),
  ]
}
/** All that can't be so; none where everything goes together. */
export function wrongWith(trip: OneTrip): Wrong[] {
  const [there, home, its] = [thereOf(trip), homeOf(trip), things(trip)]
  return [
    ...(there ? wrongOnWay(trip, there, its[0]) : []),
    ...(trip.trains && !there ? [{ key: 'train there', says: 'There is no train there at that hour.' }] : []),
    ...its.flatMap((one, i) => wrongWithin(one, its[i + 1])),
    ...(home ? wrongOnWayHome(trip, home, its.at(-1)) : []),
    ...(trip.trains && !home && isHomeKnown(trip)
      ? [{ key: 'train home', says: 'There is no train home at that hour.' }]
      : []),
  ]
}
/** What would not go together in it now, and did before. */
export function newlyWrong(was: OneTrip, is: OneTrip): string[] {
  const stood = new Set(wrongWith(was).map(({ key }) => key))
  return wrongWith(is).flatMap(({ key, says }) => (stood.has(key) ? [] : [says]))
}

/* ── How it changes ── */
/** Something they were shown and may take: a stop on the way, or something to go to, with its own hours and those that fit what they asked for. */
export interface Taken {
  name: string
  /** Where something to go to is. */
  place: string
  town: string
  source: string
  after?: Minute | null
  adds?: Minute | null
  own?: Thing['own']
  /** The part of it they asked for, such as what goes on after midnight. */
  fits?: { from: Minute; until: Minute | null } | null
}
/** Every way in which a trip can become another one. */
interface Changes {
  leave: { is: Sets | null }
  arrive: { by: Minute | null }
  /** So much later than it stands there, or earlier. */
  shift: { id: string; by: Minute }
  start: { id: string; at: Minute }
  length: { id: string; len: Minute }
  /** It is over then, whenever it begins. */
  end: { id: string; at: Minute }
  place: { id: string; to: Taken | null; name?: string }
  name: { id: string; name: string }
  stop: { way: Stop['way']; name: string; len: Minute | null; at: Taken | null }
  thing: { name: string; from: Minute | null; len: Minute | null; at: Taken | null }
  remove: { id: string }
  night: { is: OneTrip['night'] }
  home: { is: Sets | null }
  homeBy: { by: Minute | null }
  week: object
}
export type Change<K extends keyof Changes = keyof Changes> = { [P in K]: { do: P } & Changes[P] }[K]
/** What it is called where the way itself is meant, and the way home. */
export const WAY = 'way'
export const HOME = 'home'
const USUAL = { stop: 30, meal: 45, thing: 3 * HOUR }
const MEAL = /\b(?:lunch|dinner|supper|breakfast|brunch|eat|meal|pizza)\b/iu
const nextId = ({ parts }: OneTrip, letter: 's' | 't'): string =>
  `${letter}${String(1 + Math.max(0, ...parts.filter(({ id }) => id.startsWith(letter)).map(({ id }) => Number(id.slice(1)))))}`
const withPart = (trip: OneTrip, part: Part): OneTrip => {
  const isThere = trip.parts.some(({ id }) => id === part.id)
  return { ...trip, parts: isThere ? trip.parts.map((p) => (p.id === part.id ? part : p)) : [...trip.parts, part] }
}
const taken = (at: Taken): Pick<Stop, 'place' | 'town' | 'source' | 'after' | 'adds'> => ({
  place: at.name,
  town: at.town,
  source: at.source,
  after: at.after ?? null,
  adds: at.adds ?? 0,
})
const NOWHERE = { place: '', town: '', source: '', after: null, adds: 0 }
/** A break they spoke of, and the place they then choose for it, are one and the same. */
function withStop(trip: OneTrip, { way, name, len, at }: Change<'stop'>): OneTrip | string {
  if (trip.trains) return 'They go by train, and stop nowhere on the way.'
  const stops = stopsOn(trip, way)
  const same =
    stops.find(({ place }) => place === (at?.name ?? '')) ?? (at ? stops.find(({ place }) => place === '') : null)
  const usual = MEAL.test(name) ? USUAL.meal : USUAL.stop
  return withPart(trip, {
    id: same?.id ?? nextId(trip, 's'),
    kind: 'stop',
    way,
    name,
    len: len ?? same?.len ?? usual,
    ...(at ? taken(at) : NOWHERE),
  })
}
type NewThing = Change<'thing'>
/** When they are there: as they say, or what of it fits what they asked for, or as it stood. */
const startOf = ({ from, at }: NewThing, same: Thing | undefined): Minute | null =>
  from ?? at?.fits?.from ?? same?.from ?? at?.own?.from ?? null
/** How long: as they say, or until it is over, or as it stood. */
function lengthOf({ len, at }: NewThing, from: Minute, same: Thing | undefined): Pick<Thing, 'len' | 'lenIs'> {
  if (len !== null) return { len, lenIs: 'theirs' }
  const until = at?.fits?.until ?? at?.own?.until ?? null
  if (until !== null && until > from) return { len: until - from, lenIs: 'found' }
  return same ? { len: same.len, lenIs: same.lenIs } : { len: USUAL.thing, lenIs: 'guessed' }
}
const PLAIN = { place: '', source: '', own: null, isHome: false, shown: null }
const saidBy = ({ from, at }: NewThing, same: Thing | undefined): Whose =>
  from === null ? (at?.fits ? 'found' : (same?.fromIs ?? 'found')) : 'theirs'
/** Taken once more, it is still the same one: at the hour they say now. */
function withThing(trip: OneTrip, change: NewThing): OneTrip | string {
  const { at } = change
  const name = at?.name ?? change.name
  const same = written(trip).find((t) => t.name.toLowerCase() === name.toLowerCase())
  const from = startOf(change, same)
  if (from === null) return `Nobody has said when “${name}” is.`
  return withPart(trip, {
    ...PLAIN,
    ...same,
    ...(at && { place: at.place, source: at.source, own: at.own ?? null }),
    id: same?.id ?? nextId(trip, 't'),
    kind: 'thing',
    name,
    from,
    fromIs: saidBy(change, same),
    ...lengthOf(change, from, same),
  })
}
/** That way at another hour: a train is the next one that goes in that direction. */
function setsAt({ trains }: OneTrip, is: Way, way: Stop['way'], at: Minute): Sets | string {
  if (!trains || at === is.from) return { at, isExact: true }
  const it = nearest(
    trains[way].filter(({ from }) => (at < is.from ? from < is.from : from > is.from)),
    at,
  )
  return it ? { at: it.from, isExact: true } : `There is no ${at < is.from ? 'earlier' : 'later'} train.`
}
const stopAt = (trip: OneTrip, id: string): Minute | undefined =>
  [thereOf(trip), homeOf(trip)].flatMap((is) => is?.stops ?? []).find(({ stop }) => stop.id === id)?.from
function movedWay(trip: OneTrip, way: Stop['way'], to: (from: Minute) => Minute): OneTrip | string {
  const is = way === 'there' ? thereOf(trip) : homeOf(trip)
  if (!is)
    return way === 'there' ? 'Nobody knows yet how long the way takes.' : 'Nobody has said yet when they go home.'
  const sets = setsAt(trip, is, way, to(is.from))
  if (typeof sets === 'string') return sets
  return way === 'there' ? { ...trip, leave: sets } : { ...trip, homeFrom: sets }
}
/** They come to a stop when the way brings them there: another hour for it is another hour for setting off, unless it is open where it is. */
function movedStop(trip: OneTrip, stop: Stop, to: (from: Minute) => Minute): OneTrip | string {
  const is = stop.way === 'there' ? thereOf(trip) : homeOf(trip)
  const at = is?.stops.find((one) => one.stop.id === stop.id)
  if (!is || !at) return 'Nobody knows yet when they are there.'
  const by = to(at.from) - at.from
  if (stop.place !== '') return movedWay(trip, stop.way, (from) => from + by)
  const after = (stop.after ?? at.from - is.from) + by
  const drive = trip.drive[stop.way] ?? 0
  return after > 0 && after < drive ? withPart(trip, { ...stop, after }) : 'They are not on the way then.'
}
function moved(trip: OneTrip, id: string, to: (from: Minute) => Minute): OneTrip | string {
  if (id === WAY) return movedWay(trip, 'there', to)
  if (id === HOME) return movedWay(trip, 'back', to)
  const part = trip.parts.find((p) => p.id === id)
  if (!part) return `There is no “${id}” in it.`
  return part.kind === 'stop'
    ? movedStop(trip, part, to)
    : withPart(trip, { ...part, from: to(part.from), fromIs: 'theirs' })
}
/** Who says when a stop is over means the one that begins as it stands there: then the way begins as it does now, too. */
function setsOffAsNow(trip: OneTrip, way: Stop['way']): OneTrip {
  const is = way === 'there' ? thereOf(trip) : homeOf(trip)
  if (!is) return trip
  const sets = { at: is.from, isExact: true }
  return way === 'there' ? { ...trip, leave: sets } : { ...trip, homeFrom: sets }
}
type Does = { [K in keyof Changes]: (trip: OneTrip, change: Change<K>) => OneTrip | string }
/** That one part another way, where there is one. */
function within(trip: OneTrip, id: string, is: (part: Part) => Part): OneTrip | string {
  const part = trip.parts.find((p) => p.id === id)
  return part ? withPart(trip, is(part)) : `There is no “${id}” in it.`
}
const elsewhere = (part: Part, { to, name = part.name }: Change<'place'>): Part =>
  part.kind === 'stop'
    ? { ...part, name, ...(to ? taken(to) : NOWHERE) }
    : { ...part, name, place: to?.place ?? '', source: to?.source ?? '', own: to?.own ?? null, shown: null }
const does: Does = {
  leave: (trip, { is }) => ({ ...trip, leave: is }),
  // The newer word counts: an hour for setting off that was said before gives way to it.
  arrive: (trip, { by }) => ({ ...trip, arrive: by, leave: by !== null && trip.leave?.isExact ? null : trip.leave }),
  shift: (trip, { id, by }) => moved(trip, id, (from) => from + by),
  start: (trip, { id, at }) => moved(trip, id, () => at),
  length: (trip, { id, len }) =>
    len > 0
      ? within(trip, id, (part) => (part.kind === 'stop' ? { ...part, len } : { ...part, len, lenIs: 'theirs' }))
      : 'Nothing takes no time at all.',
  end: (trip, { id, at }) => {
    const part = trip.parts.find((p) => p.id === id)
    if (part?.kind === 'thing') return does.length(trip, { do: 'length', id, len: at - part.from })
    const from = stopAt(trip, id)
    return part && from !== undefined
      ? does.length(setsOffAsNow(trip, part.way), { do: 'length', id, len: at - from })
      : `There is no “${id}” in it.`
  },
  place: (trip, change) => within(trip, change.id, (part) => elsewhere(part, change)),
  name: (trip, { id, name }) => within(trip, id, (part) => ({ ...part, name })),
  stop: withStop,
  thing: withThing,
  remove: (trip, { id }) =>
    trip.parts.some((p) => p.id === id)
      ? { ...trip, parts: trip.parts.filter((p) => p.id !== id) }
      : `There is no “${id}” in it.`,
  night: (trip, { is }) => (is === trip.night ? trip : { ...trip, night: is, homeFrom: null, homeBy: null }),
  // Again the newer word: by when they wanted to be home gives way to when they set off, and the other way round.
  home: (trip, { is }) => ({
    ...trip,
    homeFrom: is,
    homeBy: is?.isExact ? null : trip.homeBy,
    night: is === null ? trip.night : is.at >= MORNING ? 'stays' : 'home',
  }),
  homeBy: (trip, { by }) => ({
    ...trip,
    homeBy: by,
    homeFrom: by !== null && trip.homeFrom?.isExact ? null : trip.homeFrom,
    night: by === null ? trip.night : by >= MORNING + HOUR ? 'stays' : 'home',
  }),
  week: (trip) => ({ ...trip, inWeek: true }),
}
/** One change, or why it can't be done. */
const once = <K extends keyof Changes>(trip: OneTrip, change: Change<K>): OneTrip | string =>
  does[change.do](trip, change)
/** All of them, or none: what would not go together afterwards, and did before, is told and not done. */
export function changed(trip: OneTrip, changes: readonly Change[]): { trip: OneTrip } | { wrong: readonly string[] } {
  let is = trip
  for (const one of changes) {
    const next = once(is, one)
    if (typeof next === 'string') return { wrong: [next] }
    is = next
  }
  const wrong = newlyWrong(trip, is)
  return wrong.length > 0 ? { wrong } : { trip: is }
}

/* ── What was done ── */
export interface Done {
  words: string
  before: OneTrip
  after: OneTrip
}
const placed = ({ name, place }: Part): string => (place === '' || name === place ? name : `${name} at ${place}`)
/** Each part with the hour it has in that trip: a stop has the one at which the way brings them there. */
interface SeenAt {
  part: Part
  from: Minute | null
}
const seenIn = (one: OneTrip): ReadonlyMap<string, SeenAt> =>
  new Map<string, SeenAt>([
    ...things(one).map((part) => [part.id, { part, from: part.from }] as const),
    ...stopsOn(one, 'there').map((part) => [part.id, { part, from: stopAt(one, part.id) ?? null }] as const),
    ...stopsOn(one, 'back').map((part) => [part.id, { part, from: stopAt(one, part.id) ?? null }] as const),
  ])
function partNews(was: SeenAt | undefined, is: SeenAt | undefined): string[] {
  if (!is) return was ? [`${placed(was.part)} is out.`] : []
  const { part, from } = is
  if (!was) return [`${placed(part)} is new${from === null ? '' : `, at ${whenOf(from)}`}.`]
  const isElsewhen = from !== null && was.from !== null && was.from !== from
  return [
    placed(was.part) === placed(part) ? '' : `${placed(was.part)} is ${placed(part)} now.`,
    isElsewhen ? `${part.name} is at ${whenOf(from)} now, and was at ${whenOf(was.from ?? 0)}.` : '',
    was.part.len === part.len
      ? ''
      : `${part.name} takes ${String(part.len)} minutes now, and took ${String(was.part.len)}.`,
  ].filter((one) => one !== '')
}
const wayNews = (was: Way | null, is: Way | null, what: string): string[] => {
  if (!was || !is) return was === is ? [] : [is ? `${what} at ${whenOf(is.from)}.` : `${what} at no hour any more.`]
  return [
    was.from === is.from ? '' : `${what} at ${whenOf(is.from)} now, and not at ${whenOf(was.from)}.`,
    was.until === is.until ? '' : `They are there at ${whenOf(is.until)} now, and not at ${whenOf(was.until)}.`,
  ].filter((one) => one !== '')
}
/** Everything that is another way than before, with how it was: for her, and for whoever has to know what was done already. */
export function newsOf({ before: was, after: is }: Pick<Done, 'before' | 'after'>): string[] {
  const [old, now] = [seenIn(was), seenIn(is)]
  return [
    ...wayNews(thereOf(was), thereOf(is), 'They set off'),
    ...[...new Set([...old.keys(), ...now.keys()])].flatMap((id) => partNews(old.get(id), now.get(id))),
    ...wayNews(homeOf(was), homeOf(is), 'They set off for home').map((one) =>
      one.replace('They are there', 'They are home'),
    ),
    ...(was.inWeek || !is.inWeek ? [] : ['It is in their calendar here.']),
  ]
}
