// The way on the map, opened and changed as they say it or press it: what they want of it is written down (live/see.mjs), Google draws it in
// the page (live-route-card.ts), and she tells what it reckons for it. The trip itself stays as it was planned.
import { adds, asks, hers, note, nowSays, opens, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now } from '../src/next/self/store.ts'
import { ask, asksLong, type Stop, type WayTold } from './live-ask.ts'
import { orSays, saysIt, untilQuiet, waits } from './live-letter.ts'
import { lines } from './live-lines.ts'
import { keepsPage } from './live-pages.ts'
import { endsOf, factsSaid, goesTo, LiveRoute, placeOfStep, wayOfTrip } from './live-route-card.ts'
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
const reckons = async (card: LiveRoute, way: WayAsked, a: Going): Promise<Facts | null> =>
  (await waits(a, (signal) => ask('way', { way, ...whenOf(card.trip, way) }, signal))).facts

/** Pressed on its map, or on the card of the trip: the way there, as the trip has it. */
export function opensRoute(trip: LiveTrip): LiveRoute {
  const card = routeNow(trip) ?? opensNew(trip)
  const way = wayOfTrip(trip)
  const isNew = card.versions.length === 0
  // The trip goes elsewhere by now.
  const isOther = !isNew && short(card.way.to) !== short(way.to) && short(card.way.from) !== short(way.to)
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
export function wantsRoute(latest: string, memory: () => string): void {
  orSays(
    'open the route',
    () => wantsRoute(latest, memory),
    async (a) => {
      hers('check', 'is looking at the way')
      const trip = tripOfWay()
      const there = now().open === routeNow()?.id ? routeNow() : trip ? routeNow(trip) : null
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
      const is = await waits(a, (signal) => ask('route', asked, signal))
      if (is.does === 'unclear') return isUnclear(is)
      const card = there ?? opensNew(trip)
      if (is.does === 'stops') return looksForStops(card, is, a)
      await untilQuiet(a)
      await shows(card, is, isOpen)
    },
  )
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
  tellsWay(way, is.facts, { isThere, isAsBefore: isOpen && !isSame && isAsLong(facts, is.facts) })
}
/** They ask about the way they see: it is answered, and nothing was changed. */
function tellsMore(way: WayAsked, facts: Facts | null): void {
  const [takes, how] = [facts ? factsSaid(facts) : '', wayInWords(way)]
  saysIt(
    `They see the way already, and nothing was changed: ${how}. ${takes || NO_TIME} Answer what they asked about it in one short sentence, from that alone. What you don’t know of it, say so.`,
    takes || 'I couldn’t find out how long it takes. The map may show it.',
  )
}
function tellsWay(way: WayAsked, facts: Facts | null, is: { isThere: boolean; isAsBefore: boolean }): void {
  const [takes, how] = [facts ? factsSaid(facts) : '', wayInWords(way)]
  const opened = is.isThere ? 'The way is open on the map in front of them' : NO_MAP
  const written = [
    is.isThere ? `Here’s the way ${how}.` : `The way ${how} opens with the link.`,
    takes,
    way.by === 'train' && 'The map shows the next trains from now.',
  ]
  saysIt(
    `${opened}: ${how}. ${takes || NO_TIME} ${honestly(way, is.isAsBefore)} Say that in one or two short sentences. The trip itself is as it was planned.`,
    written.filter(Boolean).join(' '),
  )
}
/** Where one could stop is looked up, and one of them is put on the way with a press or a word. */
async function looksForStops(card: LiveRoute, is: WayTold, a: Going): Promise<void> {
  const way = card.versions.length > 0 ? card.way : wayOf(is)
  if (card.versions.length === 0) {
    card.becomes(way, null)
    card.keep('sophia', `The way to ${short(way.to)}`)
  }
  opens(card.id)
  hers('check', 'is looking for a stop on the way')
  saysIt(
    `You are looking for ${is.seeks || 'a nice stop'} on the way now, on the web. It takes about a quarter of a minute. Say so in a few words.`,
    'I’m looking for a stop on the way.',
  )
  const { stops } = await waits(a, (signal) =>
    asksLong('stops', { way, seeks: is.seeks }, ({ page }) => page && nowSays(`is reading ${page}`), signal),
  )
  await untilQuiet(a)
  rest()
  const some = stops.filter(({ source }) => source !== '')
  if (some.length === 0) {
    note('Found no stop on the way', 'no')
    return saysIt(
      'You found no stop on the way that a page tells of. Say so honestly in one sentence.',
      'I found no stop on the way that I can vouch for.',
    )
  }
  for (const { name, source, what } of some) keepsPage({ name, url: source, says: what })
  note(`Found ${some.map(({ name }) => name).join(', ')} on the way`)
  asks([
    ...some.map((stop, i) => ({ label: `Stop at ${stop.name}`, quiet: i > 0, run: () => stopsAt(card, stop) })),
    { label: 'No stop', quiet: true, run: rest },
  ])
  const each = some.map(({ name, what }) => `${name}: ${what}`).join(' ')
  saysIt(
    `You found these places to stop on the way: ${each} They see them to press. Name them in two short sentences, and ask whether one of them should be on the way.`,
    `On the way there: ${each} Shall I put one of them in?`,
  )
}
function stopsAt(card: LiveRoute, { name, town }: Stop): void {
  orSays(
    'put the stop on the way',
    () => stopsAt(card, { name, town, what: '', source: '' }),
    async (a) => {
      hers('check', 'is looking at the way')
      const way: WayAsked = {
        ...card.way,
        by: card.way.by === 'train' ? 'car' : card.way.by,
        stops: [...card.way.stops, full(name, town)],
      }
      const facts = await reckons(card, way, a)
      await shows(card, { ...way, facts, does: 'way', seeks: '', ask: '', what: `With a stop at ${name}` }, true)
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
