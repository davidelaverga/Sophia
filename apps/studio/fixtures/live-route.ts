// The way on the map, opened and changed as they say it or press it: what they want of it is written down (live/see.mjs), Google draws it in
// the page (live-route-card.ts), and she tells what it reckons for it. A stop belongs to the trip: put on its way, it stands there as well.
import { adds, asks, hers, note, opens, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now } from '../src/next/self/store.ts'
import { ask, asksLong, type Option, type WayTold } from './live-ask.ts'
import { orSays, saysIt, untilQuiet, waits } from './live-letter.ts'
import { lines } from './live-lines.ts'
import { changed, thereOf } from './live-one-trip.ts'
import { seeksBy, showsOptions, tellsOptions, tellsSearch, type LiveOptions } from './live-options.ts'
import { endsOf, factsSaid, goesTo, LiveRoute, placeOfStep, stopsOf, wayOfTrip } from './live-route-card.ts'
import { full, isAsLong, isSameWay, short, wayInWords, type Facts, type WayAsked } from './live-route-rules.ts'
import { LiveTrip } from './live-trip-card.ts'
import type { Going } from './self-act.ts'

const routes = (): LiveRoute[] => now().things.filter((one) => one instanceof LiveRoute)
/** The one that is open, or the one of that trip, or the last. */
export function routeNow(trip: LiveTrip | null = null): LiveRoute | null {
  const all = routes()
  if (trip) return all.findLast((one) => one.trip === trip) ?? null
  return all.find(({ id }) => id === now().open) ?? all.at(-1) ?? null
}
const tripsNow = (): LiveTrip[] =>
  now()
    .things.filter((one) => one instanceof LiveTrip)
    .filter(({ versions, chosen }) => versions.length > 0 || chosen !== null)
/** Whose way they speak of: the trip that is open, or the one whose way is open, or the last there is. */
export function tripOfWay(): LiveTrip | null {
  const all = tripsNow()
  const open = now().things.find(({ id }) => id === now().open)
  if (open instanceof LiveTrip) return open
  if (open instanceof LiveRoute) return open.trip
  return all.at(-1) ?? null
}

let many = 0
/** Told where the week of a trip is, so that it can be put next to the way. */
let besides: (trip: LiveTrip, route: () => string) => readonly HTMLElement[] = () => []
export const besidesBy = (is: typeof besides): void => {
  besides = is
}
function opensNew(trip: LiveTrip | null): LiveRoute {
  many += 1
  const id = `route-${String(many)}`
  const card: LiveRoute = new LiveRoute(space, id, trip, {
    wants: (way, what) => goesBy(card, way, what),
    beside: trip ? [goesTo('Back to the trip', () => trip.id), ...besides(trip, () => id)] : [],
  })
  adds(card)
  return card
}
/** When they set off, for the traffic and the trains of that day. */
const whenOf = (trip: LiveTrip | null, way: WayAsked): { date: string; leaves: number | null } => {
  if (!trip) return { date: '', leaves: null }
  const isBack = short(way.to) === short(endsOf(trip).home)
  const { blocks } = trip.whole
  const block = isBack ? blocks.findLast(({ kind }) => kind === 'back') : blocks.find(({ kind }) => kind === 'there')
  return { date: trip.date, leaves: block?.from ?? null }
}
/** When they would set off with that stop: who has to be there at an hour leaves earlier by as long as it takes. */
function setsOff(trip: LiveTrip | null, way: WayAsked, seeks: string): { date: string; leaves: number | null } {
  const is = whenOf(trip, way)
  if (!trip?.kept || wayIn(trip, way) !== 'there') return is
  const more = changed(trip.kept, [{ do: 'stop', way: 'there', name: seeks || 'Stop', len: null, at: null }])
  const there = 'wrong' in more ? null : thereOf(more.trip)
  return there ? { ...is, leaves: there.from / 60 } : is
}
const reckons = async (card: LiveRoute, way: WayAsked, a: Going): Promise<Facts | null> =>
  (await waits(a, (signal) => ask('way', { way, ...whenOf(card.trip, way) }, signal))).facts

/** Pressed on its map, or on the card of the trip: the way there, as the trip has it. */
export function opensRoute(trip: LiveTrip): LiveRoute {
  const card = routeNow(trip) ?? opensNew(trip)
  const way = wayOfTrip(trip)
  const isNew = card.versions.length === 0
  // The trip goes elsewhere by now.
  const isOther = !isNew && short(card.way.to) !== short(way.to) && short(card.way.from) !== short(way.to)
  if (!isOther) routeFollows(trip)
  if (isNew || isOther) {
    card.becomes(way, null)
    card.keep('sophia', `The way to ${short(way.to)}`)
  }
  opens(card.id)
  return card
}
/** By hand on the card itself. */
function goesBy(card: LiveRoute, way: WayAsked, what: string): void {
  if (isSameWay(card.way, way)) return
  card.becomes(way, null)
  card.keep('you', what)
  note(`The way: ${wayInWords(way)}`)
}

/* ── As they say it ── */
/** Every place that is known, by what it is there: it is found on the map by the same name. */
function placesOf(trip: LiveTrip | null): { says: string; name: string }[] {
  if (!trip) return []
  const { home, there } = endsOf(trip)
  const steps = trip.whole.blocks.flatMap((b) => {
    const name = placeOfStep(trip, b)
    return name === null ? [] : [{ says: b.name, name }]
  })
  const others = (trip.compared?.spots ?? [])
    .filter(({ id }) => id !== trip.chosen?.id)
    .map(({ name, town }) => ({ says: `Another place that was compared, ${name}`, name: full(name, town) }))
  return [
    { says: 'Where they set off from', name: home },
    { says: 'Where the trip goes', name: there },
    ...steps,
    ...others,
  ]
}
/** `seeks` is what they want to stop for, where it is known already that they do (live-options.ts). */
export function wantsRoute(latest: string, memory: () => string, seeks = ''): void {
  orSays(
    'open the route',
    () => wantsRoute(latest, memory, seeks),
    async (a) => {
      hers('check', 'is looking at the way')
      const trip = tripOfWay()
      const there = cardOf(trip)
      const isOpen = there !== null && now().open === there.id
      const way = isOpen ? there.way : trip ? wayOfTrip(trip) : null
      const asked = {
        lines: lines(),
        latest,
        memory: memory(),
        way,
        places: placesOf(trip),
        ...whenOf(trip, way ?? { from: '', to: '', stops: [], by: 'car', without: [] }),
      }
      const told = await waits(a, (signal) => ask('route', asked, signal))
      if (told.does === 'unclear') return isUnclear(told)
      const is = seeks === '' ? told : { ...told, does: 'stops' as const, seeks: told.seeks || seeks }
      const card = there ?? opensNew(trip)
      if (is.does === 'stops') {
        seeksBy(latest, true)
        return looksForStops(card, is, a)
      }
      await untilQuiet(a)
      if (goesIntoTrip(trip, is, isOpen)) return
      await shows(card, is, isOpen)
    },
  )
}
/** The way that is open, or the one of that trip. */
const cardOf = (trip: LiveTrip | null): LiveRoute | null => {
  const last = routeNow()
  return now().open === last?.id ? last : trip && routeNow(trip)
}
/** Another stop on the way of the trip is a change of the trip, and its map goes along. */
function goesIntoTrip(trip: LiveTrip | null, is: WayTold, isOpen: boolean): boolean {
  const way = wayIn(trip, wayOf(is))
  if (!trip || way === null || !stops.can(trip) || isSameStops(is.stops, stopsOf(trip, way))) return false
  if (!isOpen) opens(trip.id)
  stops.are(trip, way, is.stops)
  return true
}
function isUnclear({ ask: question }: WayTold): void {
  rest()
  const asked = question || 'From where to where?'
  saysIt(`It is not clear which way they mean. Ask: “${asked}”`, asked)
}
/** There is no motorway to leave out where no car goes. */
const wayOf = ({ from, to, stops, by, without }: WayTold): WayAsked => ({
  from,
  to,
  stops,
  by,
  without: by === 'car' ? without : [],
})
/** What has to be said with it, so that nothing is taken for more than it is. */
const honestly = (way: WayAsked, isAsBefore: boolean): string =>
  [
    isAsBefore &&
      'It is as long and as far as before: what they wanted to avoid was not on it, or it makes no difference. Say that.',
    way.by === 'train' && 'The map shows the trains that go next from now, not those of that day: say so.',
    way.by === 'train' && way.stops.length > 0 && 'By train the map can’t show a stop of their own.',
  ]
    .filter(Boolean)
    .join(' ')
const NO_MAP =
  'Google’s map could not be shown in the page, and there is a link to the same way in Google Maps to press; say that honestly. The way'
const NO_TIME = 'How long it takes was not found out: the map itself may say it, so do not name a time.'
async function shows(card: LiveRoute, is: WayTold, isOpen: boolean): Promise<void> {
  const [way, was, facts] = [wayOf(is), card.way, card.facts]
  const isSame = card.versions.length > 0 && isSameWay(was, way)
  opens(card.id)
  if (!isSame || !facts) card.becomes(way, is.facts)
  if (!isSame) card.keep('sophia', is.what || `The way to ${short(way.to)}`)
  note(`The way on the map: ${wayInWords(way)}`)
  const isThere = await card.isOnMap()
  rest()
  if (isOpen && isSame) return tellsMore(way, is.facts)
  const isAsBefore = isOpen && !isSame && isAsLong(facts, is.facts)
  tellsWay(way, is.facts, { isThere, isAsBefore, isOfTrip: card.trip !== null })
}
/** They ask about the way they see: it is answered, and nothing was changed. */
function tellsMore(way: WayAsked, facts: Facts | null): void {
  const [takes, how] = [facts ? factsSaid(facts) : '', wayInWords(way)]
  saysIt(
    `They see the way already, and nothing was changed: ${how}. ${takes || NO_TIME} Answer what they asked about it in one short sentence, from that alone. What you don’t know of it, say so.`,
    takes || 'I couldn’t find out how long it takes. The map may show it.',
  )
}
function tellsWay(
  way: WayAsked,
  facts: Facts | null,
  is: { isThere: boolean; isAsBefore: boolean; isOfTrip: boolean },
): void {
  const [takes, how] = [facts ? factsSaid(facts) : '', wayInWords(way)]
  // A stop they chose is lost on them where no day has it.
  const isOffer = !is.isOfTrip && way.stops.length > 0
  const opened = is.isThere ? 'The way is open on the map in front of them' : NO_MAP
  const written = [
    is.isThere ? `Here’s the way ${how}.` : `The way ${how} opens with the link.`,
    takes,
    way.by === 'train' && 'The map shows the next trains from now.',
    isOffer && 'It stands only on the map until now. Shall I plan that day with it?',
  ]
  saysIt(
    `${opened}: ${how}. ${takes || NO_TIME} ${honestly(way, is.isAsBefore)} Say that in one or two short sentences. ${is.isOfTrip ? 'The trip itself is as it was planned.' : isOffer ? 'It stands only on the map until now, in no plan: say so, and ask whether you should plan that day with it.' : 'No trip is planned yet.'}`,
    written.filter(Boolean).join(' '),
  )
}
/* ── A stop on the way ── */
const NO_STOP = { seeks: '', at: null, after: null, most: null, until: null, detour: 'unknown' } as const
type OnWayTo = 'there' | 'back'
/** How a stop comes into the trip itself (live-trip.ts): the map only shows what stands there. */
interface Stops {
  can: (trip: LiveTrip) => boolean
  at: (trip: LiveTrip, stop: Option, latest: string) => void
  are: (trip: LiveTrip, way: OnWayTo, names: readonly string[]) => void
}
let stops: Stops = { can: () => false, at: () => undefined, are: () => undefined }
export const stopsBy = (is: Stops): void => {
  stops = is
}
/** Which way of that trip it is; null for any other. */
function wayIn(trip: LiveTrip | null, way: WayAsked): OnWayTo | null {
  if (!trip || way.by !== 'car') return null
  const [home, there] = [short(endsOf(trip).home), short(endsOf(trip).there)]
  if (short(way.from) === home && short(way.to) === there) return 'there'
  return short(way.from) === there && short(way.to) === home ? 'back' : null
}
const isSameStops = (a: readonly string[], b: readonly string[]): boolean =>
  a.map(short).join('|') === b.map(short).join('|')
/** The trip has other stops by now: its map goes along. */
export function routeFollows(trip: LiveTrip): void {
  const card = routeNow(trip)
  const way = card ? wayIn(trip, card.way) : null
  if (!card || card.versions.length === 0 || way === null) return
  const its = stopsOf(trip, way)
  if (isSameStops(its, card.way.stops)) return
  card.becomes({ ...card.way, stops: its }, null)
  card.keep('sophia', its.length > 0 ? `With a stop at ${its.map(short).join(' and ')}` : 'Without a stop')
}
/** Whether they would leave the motorway for a stop, for each trip: asked for once, and kept for all of it. */
type Detour = 'none' | 'short'
const detours = new WeakMap<LiveTrip | LiveRoute, Detour>()
const askedDetour = new WeakSet<LiveTrip | LiveRoute>()
/** As they say it now, or said it before; null where it has to be asked first. Who doesn't answer that stays on the motorway. */
function detourFor(card: LiveRoute, way: WayAsked, { detour }: Pick<WayTold, 'detour'>): Detour | null {
  const its = card.trip ?? card
  if (way.by !== 'car' || way.without.includes('motorway')) return 'short'
  if (detour !== 'unknown') detours.set(its, detour)
  const is = detours.get(its)
  if (is) return is
  return askedDetour.has(its) || card.trip?.compared?.wants.free === true ? 'none' : null
}
const looksWith = (card: LiveRoute, is: WayTold, detour: Detour) => (): void => {
  detours.set(card.trip ?? card, detour)
  orSays('look for a stop on the way', looksWith(card, is, detour), async (a) =>
    looksForStops(card, { ...is, detour }, a),
  )
}
/** Which stops are right at all hangs on it: one short question, before anything is looked for. */
function asksDetour(card: LiveRoute, is: WayTold): void {
  askedDetour.add(card.trip ?? card)
  rest()
  asks([
    { label: 'Only on the motorway', run: looksWith(card, is, 'none') },
    { label: 'A short detour is fine', run: looksWith(card, is, 'short') },
  ])
  saysIt(
    'Before you look for a stop you need to know one thing, and nothing was looked up yet: whether it should be right on the motorway, or whether a short detour of up to a quarter of an hour is fine too. Ask only that, in one short sentence.',
    'Only right on the motorway, or is a short detour fine too?',
  )
}
/** Nothing that keeps to what they said. */
function foundNoStop(card: LiveRoute, is: WayTold, detour: Detour, further = 0): void {
  note('Found no stop on the way', 'no')
  const isTight = detour === 'none' && further > 0
  if (isTight) asks([{ label: 'A short detour is fine', run: looksWith(card, is, 'short') }])
  saysIt(
    isTight
      ? 'You found no stop right on the motorway around that time that a page tells of, only some that need a detour. Say so honestly in one short sentence, and ask whether a short detour would be fine after all.'
      : 'You found no stop on the way that a page tells of. Say so honestly in one sentence.',
    isTight
      ? 'I found nothing right on the motorway around that time. Would a short detour be fine after all?'
      : 'I found no stop on the way that I can vouch for.',
  )
}
/** Where one could stop is looked up, seen next to each other, and one of them is put into the trip with a press or a word. */
async function looksForStops(card: LiveRoute, is: WayTold, a: Going): Promise<void> {
  const way = card.versions.length > 0 ? card.way : wayOf(is)
  if (card.versions.length === 0) {
    card.becomes(way, null)
    card.keep('sophia', `The way to ${short(way.to)}`)
  }
  opens(card.id)
  const detour = detourFor(card, way, is)
  if (detour === null) return asksDetour(card, is)
  hers('check', 'is looking for a stop on the way')
  const where = way.by === 'car' && detour === 'none' ? 'right on the motorway' : 'on the way'
  saysIt(
    `You are looking for ${is.seeks || 'a nice stop'} ${where} now, on the web, near where they are at that time. It takes about half a minute. Say so in a few words.`,
    `I’m looking for a stop ${where}.`,
  )
  const { seeks, at, after, most, until } = is
  const asked = { way, seeks, at, after, most, until, detour, ...setsOff(card.trip, way, seeks) }
  const found = await waits(a, (signal) => asksLong('stops', asked, tellsSearch, signal))
  await untilQuiet(a)
  rest()
  const to = wayIn(card.trip, way)
  const some = showsOptions({ ...found, ...(to && { way: to }) }, (one, options, latest) =>
    stopsAt(card, one, options, latest),
  )
  if (some) return tellsOptions(some, 'Which one shall I put into the trip?')
  foundNoStop(card, is, detour, found.further)
}
/** Taken: it stands in the trip, in the week and on the map; where there is no trip, on the map alone. */
function stopsAt(card: LiveRoute, one: Option, options: LiveOptions, latest: string): void {
  const way = wayIn(card.trip, card.way)
  options.chooses(one.id)
  options.keep('you', `You took ${one.name}`)
  if (card.trip && way !== null && stops.can(card.trip)) {
    opens(card.trip.id)
    return stops.at(card.trip, one, latest)
  }
  orSays(
    'put the stop on the way',
    () => stopsAt(card, one, options, latest),
    async (a) => {
      hers('check', 'is looking at the way')
      const by = card.way.by === 'train' ? 'car' : card.way.by
      const to: WayAsked = { ...card.way, by, stops: [...card.way.stops, full(one.name, one.town)] }
      const facts = await reckons(card, to, a)
      await shows(card, { ...to, ...NO_STOP, facts, does: 'way', ask: '', what: `With a stop at ${one.name}` }, true)
    },
  )
}
export function undoesRoute(card: LiveRoute): void {
  opens(card.id)
  if (card.versions.length < 2)
    return saysIt('There is nothing to take back on the way. Say so in a few words.', 'There’s nothing to take back.')
  card.undo()
  note('The way is as it was before')
  rest()
  saysIt(
    `The last change of the way is taken back: it is ${wayInWords(card.way)} again. Say so in a few words.`,
    `It’s the way ${wayInWords(card.way)} again.`,
  )
}
/** The same way as before the page was left; of that trip, where it was one of a trip (live-kept.ts). */
export function routeAgain(way: WayAsked, facts: LiveRoute['facts'], trip: LiveTrip | null): LiveRoute {
  const card = opensNew(trip)
  card.becomes(way, facts)
  card.keep('sophia', 'As you left it')
  return card
}
