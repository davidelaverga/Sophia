// What is seen of the one trip (live-one-trip.ts): the plan of that day with its hours, what they want of it, and what stands of it in
// their week. All of it is made from the trip each time, and nobody writes any of it by hand. The other way round only once: from what they
// said before there was a trip, or from a day that was planned there. Pure.
import type {
  Break,
  Compared,
  Connection,
  Fixed,
  Leg,
  OnWay,
  PlanBlock,
  Planned,
  Spot,
  Wants,
  Way as Looked,
} from './live-ask.ts'
import {
  DAY,
  homeOf,
  stopsOn,
  thereOf,
  things,
  whenOf,
  wrongWith,
  type Minute,
  type OneTrip,
  type Sets,
  type Shown,
  type Stop,
  type Thing,
  type Train,
  type Way,
} from './live-one-trip.ts'

const HOUR = 60
export const inMinutes = (hours: number): Minute => Math.round(hours * HOUR)
const inHours = (at: Minute): number => at / HOUR
const maybe = (hours: number | null): Minute | null => (hours === null ? null : inMinutes(hours))
/** Nobody drives to the minute: up to the next five, but not for a single one. */
export const upToFive = (at: Minute): Minute => Math.ceil((at - 1) / 5) * 5
export const toFive = (at: Minute): Minute => Math.round(at / 5) * 5

/* ── From what they said ── */
const NIGHT = { one: 'stays', none: 'home', unknown: 'open' } as const
const NIGHTS = { stays: 'one', home: 'none', open: 'unknown' } as const
const trainOf = ({ id, leaves, arrives, before, after }: Connection): Train => ({
  id,
  from: inMinutes(leaves),
  until: inMinutes(arrives),
  before: inMinutes(before),
  after: inMinutes(after),
})
/** How they get there, as it was looked up: how long the drive takes, or which trains go. */
function byWay(way: Looked | null | undefined): Pick<OneTrip, 'drive' | 'trains'> {
  if (way?.by === 'train') {
    const { there, back } = way.trains
    return { drive: { there: null, back: null }, trains: { there: there.map(trainOf), back: back.map(trainOf) } }
  }
  const drive = way ? upToFive(way.hours * HOUR) : null
  return { drive: { there: drive, back: drive }, trains: null }
}
/** The hours they said themselves, for the way there and back. */
function hoursIn({
  leave,
  isExact,
  arriveBy,
  nights,
  homeFrom,
  backBy,
}: Wants): Pick<OneTrip, 'leave' | 'arrive' | 'night' | 'homeFrom' | 'homeBy'> {
  // The hours of the day after go on from the day before.
  const next = nights === 'one' ? DAY : 0
  const isHome = nights === 'unknown' && (homeFrom !== null || backBy !== null)
  return {
    leave: leave === null ? null : { at: inMinutes(leave), isExact },
    arrive: maybe(arriveBy),
    night: isHome ? 'home' : NIGHT[nights],
    homeFrom: homeFrom === null ? null : { at: inMinutes(homeFrom) + next, isExact: true },
    homeBy: backBy === null ? null : inMinutes(backBy) + next,
  }
}
const stopFrom = ({ name, len, way, place, at }: Break, i: number): Stop => ({
  id: `s${String(i + 1)}`,
  kind: 'stop',
  way,
  name,
  place,
  town: at?.town ?? '',
  source: at?.source ?? '',
  after: at ? inMinutes(at.after) : null,
  adds: 0,
  len: inMinutes(len),
})
const thingFrom = (t: Fixed, i: number): Thing => ({
  id: `t${String(i + 1)}`,
  kind: 'thing',
  name: t.name,
  place: t.place,
  source: t.source ?? '',
  from: inMinutes(t.from ?? t.usual),
  fromIs: t.from === null ? 'guessed' : 'theirs',
  len: inMinutes(t.len ?? t.usualLen),
  lenIs: t.len === null ? 'guessed' : 'theirs',
  own: null,
  isHome: t.isHome,
  shown: null,
})
/** What has no hour of its own comes as soon as they are there, and as what was before it is over. */
function oneAfterAnother(all: readonly Thing[], arrives: Minute): Thing[] {
  let free = arrives
  return all.map((t) => {
    const from = t.fromIs === 'guessed' ? Math.max(t.from, Math.ceil(free / 15) * 15) : t.from
    free = from + t.len
    return { ...t, from }
  })
}
interface Known {
  wants: Wants
  /** How it is called there. */
  place: string
  way: Looked | null | undefined
  isInWeek: boolean
}
/** Going round to them makes the drive that much longer: it stands with the last one on that way. */
function withDetour(stops: readonly Stop[], { breaks }: Wants, drive: OneTrip['drive']): Stop[] {
  return stops.map((stop, i) => {
    const is = breaks[i]?.at
    const isLast = !breaks.slice(i + 1).some(({ way, at }) => way === stop.way && at)
    const len = drive[stop.way]
    return is && isLast && len !== null ? { ...stop, adds: Math.max(0, upToFive(is.of * HOUR) - len) } : stop
  })
}
function bare({ wants, place, way, isInWeek }: Known, size: OneTrip['size']): OneTrip {
  const known = byWay(way)
  return {
    home: wants.home,
    where: place,
    size,
    by: way?.by ?? wants.by,
    ...known,
    ...hoursIn(wants),
    parts: way?.by === 'train' ? [] : withDetour(wants.breaks.map(stopFrom), wants, known.drive),
    inWeek: isInWeek,
  }
}
/** For what they go there for and nothing else: the first of it, and what of their hours doesn't go together. */
export function tripFrom(known: Known): { one: OneTrip; but: string } {
  const trip = bare(known, 'only')
  const its = known.wants.things.map(thingFrom)
  const withIts = (one: OneTrip): OneTrip => ({ ...one, parts: [...one.parts, ...its] })
  const arrives = thereOf(withIts(trip))?.until ?? 0
  const is: OneTrip = { ...trip, parts: [...trip.parts, ...oneAfterAnother(its, arrives)] }
  const [first] = things(is)
  if (!first || !trip.leave?.isExact || arrives <= first.from) return { one: is, but: butOf(is) }
  // Nobody is hours late on purpose: what begins at its hour stays there, and that it doesn't go together is said.
  const inTime = { ...is, leave: null }
  const there = thereOf(inTime)
  return {
    one: inTime,
    but: there
      ? `Leaving at ${whenOf(trip.leave.at)} is too late for “${first.name}” at ${whenOf(first.from)}, for the way takes ${spelled(there.until - there.from)}. For now it stands there with leaving at ${whenOf(there.from)}.`
      : '',
  }
}
const spelled = (len: Minute): string => {
  const [hours, rest] = [Math.floor(len / HOUR), len % HOUR]
  const minutes = rest === 0 ? '' : `${String(rest)} minutes`
  return [hours === 0 ? '' : `${String(hours)} hour${hours === 1 ? '' : 's'}`, minutes].filter(Boolean).join(' ')
}
/** What doesn't go together in it, in a sentence; empty where all of it does. */
const butOf = (one: OneTrip): string => wrongWith(one)[0]?.says ?? ''

/* ── From a day that was planned there ── */
const wayIn = (blocks: readonly PlanBlock[], kind: 'there' | 'back'): { from: Minute; until: Minute } | null => {
  const b = blocks.find((one) => one.kind === kind)
  return b ? { from: inMinutes(b.from), until: inMinutes(b.from + b.len) } : null
}
const isNear = (a: Minute, b: Minute): boolean => Math.abs(a - b) < 15
function thingOf(b: PlanBlock, id: string, { things: fixed }: Wants): Thing {
  const from = inMinutes(b.from)
  const theirs = fixed.find((t) => t.name === b.name || (t.from !== null && inMinutes(t.from) === from))
  const own = b.open?.find((h) => h.day === b.day && h.from * HOUR <= from && h.until * HOUR > from)
  const { look, note, place, state, open } = b
  return {
    id,
    kind: 'thing',
    name: b.name,
    place: theirs?.place ?? '',
    source: b.source,
    from,
    fromIs: theirs && theirs.from !== null ? 'theirs' : 'guessed',
    len: inMinutes(b.len),
    lenIs: theirs && theirs.len !== null ? 'theirs' : 'guessed',
    own: own ? { from: inMinutes(own.from), until: inMinutes(own.until) } : null,
    isHome: theirs?.isHome ?? false,
    shown: { look, note, place, state, open },
  }
}
/** They leave when it was planned that they leave, where that doesn't follow from anything else. */
function leavesAs(one: OneTrip, planned: { from: Minute; until: Minute } | null): OneTrip {
  const is = thereOf(one)
  if (!planned || !is || one.leave?.isExact || isNear(is.until, planned.until)) return one
  return { ...one, leave: { at: planned.until - (is.until - is.from), isExact: true } }
}
function returnsAs(one: OneTrip, planned: { from: Minute; until: Minute } | null): OneTrip {
  if (!planned || one.homeFrom) return one
  const known: OneTrip = { ...one, night: planned.from >= DAY + 6 * HOUR ? 'stays' : 'home' }
  const is = homeOf(known)
  return is && isNear(is.from, planned.from) ? known : { ...known, homeFrom: { at: planned.from, isExact: false } }
}
/** A day there with a program: what was planned is what it is now, and from here on it changes as any other trip. */
export function tripOf(known: Known, { blocks }: Pick<Planned, 'blocks'>): OneTrip {
  const trip = bare(known, 'day')
  const [there, back] = [wayIn(blocks, 'there'), wayIn(blocks, 'back')]
  const kept = blocks.filter(({ kind }) => kind === 'thing')
  let free = Math.max(0, ...kept.map(({ id }) => (/^t\d+$/u.test(id) ? Number(id.slice(1)) : 0)))
  const its = kept.map((b) => thingOf(b, /^t\d+$/u.test(b.id) ? b.id : `t${String((free += 1))}`, known.wants))
  // Where nobody has looked the way up, it takes as long as it was planned.
  const drive = {
    there: trip.trains || trip.drive.there !== null || !there ? trip.drive.there : there.until - there.from,
    back: trip.trains || trip.drive.back !== null || !back ? trip.drive.back : back.until - back.from,
  }
  const by = known.way ? trip.by : (blocks.find(({ kind }) => kind === 'there')?.by ?? trip.by)
  return returnsAs(leavesAs({ ...trip, by, drive, parts: [...trip.parts, ...its] }, there), back)
}

/* ── What they want of it, as it is now ── */
const breakOf = (one: OneTrip, { name, len, way, place, town, source, after }: Stop): Break => {
  const drive = one.drive[way] ?? 0
  const adds = stopsOn(one, way).reduce((all, s) => all + s.adds, 0)
  const at =
    place === '' || after === null
      ? {}
      : { at: { town, source, after: inHours(after), of: inHours(drive + adds), km: 0, key: '' } }
  return { name, len: inHours(len), way, place, ...at }
}
const fixedOf = ({ name, from, fromIs, len, lenIs, isHome, place, source }: Thing): Fixed => ({
  name,
  from: fromIs === 'guessed' ? null : inHours(from),
  usual: inHours(from),
  len: lenIs === 'guessed' ? null : inHours(len),
  usualLen: inHours(len),
  isHome,
  place,
  ...(source !== '' && { source }),
})
/** The same as whoever looks something up or tells of it reads it. */
export function wantsOf(one: OneTrip, base: Wants): Wants {
  const next = one.night === 'stays' ? DAY : 0
  const hour = (is: Sets | null) => (is ? inHours(is.at - next) : null)
  const its = things(one)
  return {
    ...base,
    size: one.size,
    leave: one.leave ? inHours(one.leave.at) : null,
    isExact: one.leave?.isExact ?? false,
    arriveBy: one.arrive === null ? null : inHours(one.arrive),
    nights: NIGHTS[one.night],
    homeFrom: hour(one.homeFrom),
    backBy: one.homeBy === null ? null : inHours(one.homeBy - next),
    breaks: (['there', 'back'] as const).flatMap((way) => stopsOn(one, way).map((s) => breakOf(one, s))),
    things: one.size === 'only' ? its.map(fixedOf) : its.filter(({ fromIs }) => fromIs !== 'guessed').map(fixedOf),
  }
}

/* ── The plan of that day ── */
const isPlaced = ({ stop }: Way['stops'][number]): boolean => stop.place !== ''
const onWay = (is: Way): OnWay[] =>
  is.stops.filter(isPlaced).map(({ stop: { name, place, len, source }, from }) => ({
    name,
    place,
    after: inHours(from - is.from),
    len: inHours(len),
    source,
  }))
const linesOf = ({ rides, changes }: Connection): string =>
  `${rides.map(({ line }) => line).join(', ')}, ${changes === 0 ? 'direct' : `${String(changes)} change${changes > 1 ? 's' : ''}`}`
/** How far it is and what is in it: as it was looked up. */
function wayNote(is: Way, way: Looked | undefined, train: Connection | undefined): string {
  if (train) return linesOf(train)
  if (way?.by !== 'car') return ''
  const stood = is.stops.reduce((all, { stop }) => all + stop.len, 0)
  // Further than it was looked up without them, nobody has counted the kilometres.
  const km = is.stops.some(({ stop }) => stop.adds > 0) ? '' : `${String(way.km)} km`
  return [km, stood === 0 ? '' : `with ${String(stood)} minutes for ${is.stops.length > 1 ? 'stops' : 'a stop'}`]
    .filter(Boolean)
    .join(', ')
}
const VERB: Partial<Record<PlanBlock['by'], string>> = { car: 'Drive', train: 'Train', bus: 'Bus', ferry: 'Ferry' }
function wayName({ by, where }: OneTrip, kind: 'there' | 'back', train: Connection | undefined): string {
  // The metro in town that comes after it is part of the way, not where the train goes.
  const last = train?.rides.findLast(({ isTrain }) => isTrain) ?? train?.rides.at(-1)
  if (last) return `Train to ${last.to}`
  if (kind === 'back') return 'Way home'
  return where === '' ? `${VERB[by] ?? 'Way'} there` : `${VERB[by] ?? 'Way'} to ${where}`
}
const stateOf = ({ by }: OneTrip, way: Looked | undefined): PlanBlock['state'] =>
  way ? 'looked' : by === 'car' || by === 'none' ? 'own' : 'simulated'
function wayBlock(one: OneTrip, kind: 'there' | 'back', is: Way, way: Looked | undefined): PlanBlock {
  const train = way?.by === 'train' ? way.trains[kind].find(({ id }) => id === is.train) : undefined
  const stops = onWay(is)
  return {
    id: kind,
    name: wayName(one, kind, train),
    note: wayNote(is, way, train),
    kind,
    by: one.by,
    look: 'own',
    day: 0,
    from: inHours(is.from),
    len: inHours(is.until - is.from),
    place: null,
    state: stateOf(one, way),
    open: null,
    source: way?.source.url ?? '',
    train: is.train ?? null,
    ...(stops.length > 0 && { stops }),
  }
}
const PLAIN: Shown = { look: 'own', note: '', place: null, state: 'own', open: null }
const thingBlock = ({ id, name, place, source, from, len, shown }: Thing): PlanBlock => ({
  ...(shown ?? { ...PLAIN, note: place }),
  id,
  name,
  kind: 'thing',
  by: 'none',
  day: 0,
  from: inHours(from),
  len: inHours(len),
  source,
  train: null,
})
/** Each part with its hours, one after another. */
export function blocksOf(one: OneTrip, way: Looked | undefined): PlanBlock[] {
  const [there, home] = [thereOf(one), homeOf(one)]
  return [
    ...(there ? [wayBlock(one, 'there', there, way)] : []),
    ...things(one).map(thingBlock),
    ...(home ? [wayBlock(one, 'back', home, way)] : []),
  ].toSorted((a, b) => a.from - b.from)
}
const SPAN = { from: 9, to: 22 }
/** The plan of that day as the trip is now: the only place where one is made of it. */
export function planOf(one: OneTrip, plan: Planned, but = butOf(one)): Planned {
  const { found } = plan
  const blocks = blocksOf(one, found.ways)
  const compared: Compared | undefined = found.compared && {
    ...found.compared,
    wants: wantsOf(one, found.compared.wants),
  }
  const title = compared?.wants.what || (one.where === '' ? 'The day' : `To ${one.where}`)
  return {
    ...plan,
    title: one.size === 'only' ? title.slice(0, 48) : plan.title,
    blocks,
    hours: {
      from: Math.max(0, Math.floor(Math.min(SPAN.from, ...blocks.map((b) => b.from)))),
      to: Math.ceil(Math.max(SPAN.to, ...blocks.map((b) => b.from + b.len))),
    },
    found: { ...found, ...(compared && { compared }) },
    but,
    one,
  }
}

/* ── What stands of it in their week ── */
/** All that one does on a day with a program, as one part of it. */
export const WHOLE = 'main'
/** Each part of it at its own hours; a whole day there is one of them, with its steps told in it. */
export function legsIn({ one, blocks }: Pick<Planned, 'one' | 'blocks'>, name: string): Leg[] {
  const legs = blocks.map((b): Leg => ({
    id: b.id,
    name: b.name,
    is: b.kind === 'there' || b.kind === 'back' ? b.kind : 'outing',
    from: b.from,
    len: b.len,
    note: b.note,
    source: b.source,
    ...(b.stops && { stops: b.stops }),
  }))
  if (one?.size !== 'day') return legs
  const its = legs.filter(({ is }) => is === 'outing')
  const [first] = its
  if (!first) return legs
  const until = Math.max(...its.map(({ from, len }) => from + len))
  const main: Leg = { id: WHOLE, name, is: 'outing', from: first.from, len: until - first.from, note: '', source: '' }
  return [...legs.filter(({ is }) => is === 'there'), main, ...legs.filter(({ is }) => is === 'back')]
}

/** The same trip with another way there and back, as it was looked up now. */
export const goesBy = (one: OneTrip, { way }: Pick<Spot, 'way'>): OneTrip => ({
  ...one,
  ...byWay(way),
  by: way?.by ?? one.by,
  parts: way?.by === 'train' ? one.parts.filter(({ kind }) => kind === 'thing') : one.parts,
})
