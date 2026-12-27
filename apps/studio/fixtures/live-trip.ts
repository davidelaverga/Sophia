// A day away, from real facts: places are found and compared by how far they are and what the sky does there (live/trip.mjs), a rule chooses
// (live-trip-rules.ts), and the day is planned round the real way there and back. It is made here for a day by itself, while they look on,
// and for an outing in their week, meanwhile. "One hour at most", "the second one" or "by train" make another choice of what is known.
import { adds, asks, hers, note, nowSays, opens, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import {
  ask,
  asksLong,
  type Break,
  type Compared,
  type Connection,
  type Found,
  type Option,
  type PlanBlock,
  type Planned,
  type Retrip,
  type Spot,
  type Tell,
  type Trip,
  type Wants,
} from './live-ask.ts'
import { isHomeGuessed, isSameBrief, isSameButStops, opens as openFor, understood, withStop } from './live-brief.ts'
import { tellsOf } from './live-carry.ts'
import { orSays, saysIt, untilQuiet, waits } from './live-letter.ts'
import { later } from './live-later.ts'
import { lines } from './live-lines.ts'
import { newsOf, shortly, waySaid } from './live-news.ts'
import { isAt, onTheWay } from './live-on-way.ts'
import { chosenSoFar, isInstead } from './live-options.ts'
import { pageOf } from './live-pages.ts'
import { wantsPhotos } from './live-photos.ts'
import { opensRoute, routeFollows, stopsBy } from './live-route.ts'
import { full, short } from './live-route-rules.ts'
import { LiveTrip } from './live-trip-card.ts'
import { chooses, factsOf, isNear, isRight, took, type Choice } from './live-trip-rules.ts'
import { clock } from './live-week-rules.ts'
import type { Act } from '../src/next/self/store.ts'
import { pause, stopper, type Going } from './self-act.ts'

/** What asks for something that takes a while: in the foreground it can be stopped, meanwhile it goes with what it is for. */
export type Run = <T>(is: (signal: AbortSignal) => Promise<T>) => Promise<T>
type Came = (tell: Tell) => void

let many = 0
export function opensTrip(trip: Trip, days: Planned['days']): LiveTrip {
  many += 1
  const card = new LiveTrip(space, `trip-${String(many)}`, trip, days, {
    spot: (is, id) => goesInstead(is, id),
    train: (is, way, train) => {
      if (!takesTrain(is, way, train)) steps(is, trainAsked(way, train))
    },
    route: opensRoute,
    calendar: (is) => enters(is),
    understood: (_is, what) => asksInstead(what),
    photos: ({ chosen }) => {
      if (chosen) wantsPhotos(`Show me real photos of ${full(chosen.name, chosen.town)}`, () => '')
    },
  })
  adds(card)
  return card
}
/** Pressed because it isn't right: what they say next is what it should be. */
function asksInstead(what: string): void {
  saysIt(
    `They have pressed what you understood of the trip: “${what}”. Ask in one short question what it should be instead.`,
    `“${what.charAt(0).toUpperCase()}${what.slice(1)}”: what should it be instead?`,
  )
}
/** What was found of each place there, on that day: gone back to, it isn't looked for again. */
const known = new WeakMap<LiveTrip, Map<string, Found>>()
const keyOf = (card: LiveTrip, spot: Spot, { size }: Wants): string =>
  `${card.date} ${spot.town}${size === 'only' ? ' only' : ''}`

/** The trip as it is known now that one place is it. */
const tripTo = (card: LiveTrip, { wants }: Compared, spot: Spot): Trip => ({
  ...card.trip,
  where: spot.name,
  isPlace: true,
  from: wants.home,
  by: wants.by,
  wishes: wants.wishes,
  wants,
})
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
  const things = is.things.map((t) => {
    const source = t.isHome ? '' : pageOf(t.name, t.place)
    return source === '' ? t : { ...t, source }
  })
  return { ...is, things }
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
/** From here on what they say no longer reaches the plan that is being made: until then it is made from the whole talk. */
const planning = new WeakSet<LiveTrip>()
export const isBeingPlanned = (card: LiveTrip): boolean => planning.has(card)
/** The day there: what there is, and then the plan of it. */
export async function dayAt(
  card: LiveTrip,
  was: Compared,
  spot: Spot,
  { run, came, change = '', before = null }: { run: Run; came: Came; change?: string; before?: Wants | null },
): Promise<Planned> {
  const so = await stillSo(card, was, run)
  const sets = card.whole.blocks.find(({ kind }) => kind === 'there')?.from ?? null
  const compared = await onTheWay(so, spot, { date: card.date, sets }, run)
  const trip = tripTo(card, compared, spot)
  const all = known.get(card) ?? new Map<string, Found>()
  known.set(card, all)
  const key = keyOf(card, spot, compared.wants)
  const is = all.get(key) ?? (await run((signal) => asksLong('found', { trip, spot }, came, signal)))
  all.set(key, is)
  const { ways: _ways, ...others } = is
  const found: Found = {
    ...others,
    spot,
    sky: spot.sky,
    compared,
    ...(spot.way && { ways: { ...spot.way, looked: compared.looked } }),
  }
  planning.add(card)
  try {
    // A day that stands there already stays as it is, except for what they want different.
    if (change === '' || !isPlannedDay(card, spot, compared.wants))
      return await run((signal) => ask('plan', { trip, found, lines: lines() }, signal))
    return await changedDay({ plan: { ...card.whole, found }, change, before }, { run, came })
  } finally {
    planning.delete(card)
  }
}
/** Only a stop on the way is different: the rest stays as it is, where that goes. Anything else is thought over. */
async function changedDay(
  { plan, change, before }: { plan: Planned; change: string; before: Wants | null },
  { run, came }: { run: Run; came: Came },
): Promise<Planned> {
  const { found } = plan
  if (before && found.compared && isSameButStops(before, found.compared.wants)) {
    const is = await run((signal) => ask('settles', { plan, found }, signal))
    if (is.wrong.length === 0) return is.plan
  }
  return run((signal) => asksLong('replan', { plan, latest: change, lines: lines(), search: '' }, came, signal))
}
/** Something stands there already that a model has to keep; what is only for one thing is reckoned anew. */
const isPlannedDay = (card: LiveTrip, spot: Spot, { size }: Wants): boolean =>
  size !== 'only' && card.chosen?.town === spot.town && card.whole.blocks.length > 0

/* ── A stop on the way ── */
/** The day as it stands, with other stops on the way: the trip, its week and its map have them at once, and then it is said. */
function restops(card: LiveTrip, what: string, wanted: (wants: Wants) => Wants): void {
  orSays(
    'put the stop into the trip',
    () => restops(card, what, wanted),
    async (a) => {
      const { compared, chosen } = card
      if (!compared || !chosen) return rest()
      hers('check', `is putting that into the trip`)
      card.show(card.versions.length - 1)
      const is: Compared = { ...compared, wants: wanted(compared.wants) }
      await goesTo(card, is, { spot: chosen, isWhole: true, but: '' }, a, { why: what, change: what })
    },
  )
}
const canStop = ({ compared, chosen, versions }: LiveTrip): boolean =>
  compared?.wants.by === 'car' && chosen !== null && versions.length > 0
stopsBy({
  can: canStop,
  at: (card: LiveTrip, { name, town }: Option, seeks: string, way) => {
    isAt(name, full(name, town))
    restops(card, `A stop at ${name}`, (wants) => withStop(wants, { place: name, seeks, way }, isInstead))
  },
  /** On the map they are these now: what is no longer among them is out, and what is new comes in. */
  are: (card, way, names) => {
    const its = names.map((name) => ({ place: short(name), address: name }))
    for (const { place, address } of its) isAt(place, address)
    restops(
      card,
      its.length > 0 ? `A stop at ${its.map(({ place }) => place).join(' and ')}` : 'No stop on the way',
      (wants) => {
        const isIn = (b: Break) => b.way !== way || b.place === '' || its.some(({ place }) => place === b.place)
        const left = { ...wants, breaks: wants.breaks.filter(isIn) }
        const news = its.filter(({ place }) => !left.breaks.some((b) => b.way === way && b.place === place))
        return news.reduce<Wants>((is, { place }) => withStop(is, { place, seeks: '', way }, isInstead), left)
      },
    )
  },
})

/* ── While they look on ── */
const stopIt = (then: () => void) => stopper('the day', 'What was found is kept.', [{ label: 'Go on', run: then }])
const inFront =
  (a: Going): Run =>
  (is) =>
    waits(a, is)
export const tellsFind =
  (card: LiveTrip): Came =>
  ({ search, page, found }) => {
    if (search) nowSays(`is searching for “${search.split(' ').slice(0, 7).join(' ')}”`)
    if (page) nowSays(`is reading ${page}`)
    if (found) card.findsOne(found)
  }
/** What is so of the one that is chosen, as she may say it. */
const facts = ({ wants }: Compared, spot: Spot): string => `${spot.name}: ${factsOf(spot, wants.needs).join(', ')}`
/** All of it for a day by itself, with a word of what she has found before the day is planned. */
export async function makesTrip(card: LiveTrip, a: Going, stop: Act): Promise<void> {
  opens(card.id)
  // It broke off after that: what was found is still known.
  if (card.compared) return goesTo(card, card.compared, chooses(card.compared), a)
  const { wants } = card.trip
  const isSettled = wants?.isFixed === true
  const so = wants ? `You understood it like this: ${understood(wants).join('; ')}. ` : ''
  hers('check', isSettled ? 'is looking up the way' : 'is looking for places and how far they are', { acts: [stop] })
  saysIt(
    isSettled
      ? `${so}You are looking up how long the way takes now, and the weather. Say in one short sentence what you understood, so that they can put it right, and that you are looking up the way.`
      : `${so}You are looking up places that fit now, how long the way takes and the weather there. It takes about a minute altogether. Say in one or two short sentences what you understood, and that they can go on talking.`,
    'I’m looking up how long the way takes and the weather.',
  )
  const compared = await finds(card, inFront(a), tellsFind(card))
  note(`Compared ${compared.spots.map(({ name }) => name).join(', ')}`)
  await goesTo(card, compared, chooses(compared), a)
}
const arrives = async (card: LiveTrip, a: Going): Promise<void> => {
  for (const { id } of card.whole.blocks) {
    if (card.has(id)) continue
    card.arrives(id)
    await pause(130, a)
  }
}
interface Goes {
  /** What it is called where nothing else is to be said of it. */
  why?: string
  /** What they said, where it is a change of the day that stands there. */
  change?: string
}
/** What she says as soon as it is known which place it is. */
function saysWhich(compared: Compared, spot: Spot, but: string): void {
  const [first, also] = but === '' ? ['', ''] : [`${but} `, ', and honestly what it doesn’t have']
  saysIt(
    `${first}You take ${facts(compared, spot)}. You are planning the day there now, which takes about half a minute. Say in one or two short sentences what you found and how far it is${also}.`,
    `${first}${facts(compared, spot)}. I’m planning the day there.`,
  )
}
/** Where they named the one place, there is nothing to tell of which it is. */
const isNews = ({ spots }: Compared, isNew: boolean, isOther: boolean): boolean =>
  isOther && (!isNew || spots.length > 1)
function foundNone(but: string): void {
  rest()
  saysIt(`You found no place for it. Say so, and ask where else they would like to go.`, but)
}
/** It is that place: seen at once with its way and its sky, and then the day there. */
async function goesTo(
  card: LiveTrip,
  compared: Compared,
  { spot, but }: Choice,
  a: Going,
  { why = 'Planned again', change = '' }: Goes = {},
): Promise<void> {
  const isNew = card.versions.length === 0
  const [was, isOther] = [card.whole, spot?.id !== card.chosen?.id]
  const before = was.found.compared?.wants ?? null
  card.takesPlaces(compared, spot)
  if (!spot) return foundNone(but)
  hers('think', `is planning the day in ${spot.name}`, { acts: [stopIt(() => goesInstead(card, spot.id))] })
  if (isNews(compared, isNew, isOther)) saysWhich(compared, spot, but)
  const is = await dayAt(card, compared, spot, { run: inFront(a), came: tellsFind(card), change, before })
  await untilQuiet(a)
  card.becomes(is)
  await arrives(card, a)
  routeFollows(card)
  if (isNew) return isThere(card, '')
  return isOther ? isThere(card, why) : isAnew(card, shortly(newsOf(was, is)), why)
}
/** The same place, planned again: what is different now, or that nothing is. */
async function isAnew(card: LiveTrip, news: string, why: string): Promise<void> {
  card.keep('sophia', news || why)
  note(news || why)
  rest()
  await tellsNews(card, news)
}
/** The first plan of it, or of another place. */
async function isThere(card: LiveTrip, instead: string): Promise<void> {
  card.keep('sophia', instead || 'The day')
  note(instead || `Planned “${card.whole.title}”`)
  rest()
  await tellsTrip(card, instead || 'it was just made')
}
/* ── The way home, where nobody has said how it is ── */
const askedHome = new WeakSet<LiveTrip>()
/** Asked by itself, once for each day, after what they came for is planned; until they say it, no way home is made up. */
export function asksHome(card: LiveTrip): readonly [string, string] {
  const wants = card.compared?.wants
  if (wants?.size !== 'only' || askedHome.has(card) || !openFor(wants).includes('night')) return ['', '']
  askedHome.add(card)
  const goes = wants.by === 'train' ? 'go' : 'drive'
  asks([
    { label: `We ${goes} home that night`, run: () => goesHome(card) },
    { label: 'We stay the night', run: () => staysThere(card) },
  ])
  return [
    ` Then ask only this one thing: whether they ${goes} home that night, and when, or stay there.`,
    ` Do you ${goes} home that night, and when, or stay there?`,
  ]
}
const askedWhen = new WeakSet<LiveTrip>()
/** They go home that night, and nobody has said when: what stands there is as long as such a thing usually takes, and that is asked once. */
export function asksWhen(card: LiveTrip): readonly [string, string] {
  const back = card.whole.blocks.findLast(({ kind }) => kind === 'back')
  const wants = card.compared?.wants
  if (!wants || !back || askedWhen.has(card) || !isHomeGuessed(wants)) return ['', '']
  askedWhen.add(card)
  const at = clock(back.from)
  // Another hour is said, not pressed: a button for it would take the hour they say with it.
  asks([{ label: `${at} is fine`, run: () => leavesThen(card) }])
  return [
    ` Then ask only this one thing: you have them set off for home at ${at}, which is only your guess; whether that is right, or when else.`,
    ` I have you set off for home at ${at}, which is only my guess. Is that right, or when else?`,
  ]
}
const askedBack = new WeakSet<LiveTrip>()
/** They stay the night, and nobody has said when they go home: asked once, and open for as long as they like. */
export function asksBack(card: LiveTrip): readonly [string, string] {
  const wants = card.compared?.wants
  const isOpen = wants?.size === 'only' && wants.nights === 'one' && wants.homeFrom === null && wants.backBy === null
  if (!isOpen || askedBack.has(card)) return ['', '']
  askedBack.add(card)
  const goes = wants.by === 'train' ? 'go' : 'drive'
  asks([{ label: 'We don’t know yet', quiet: true, run: () => staysOpen() }])
  return [
    ` Then ask only this one thing: when they ${goes} home the next day; it can stay open.`,
    ` When do you ${goes} home the next day? It can stay open.`,
  ]
}
function staysOpen(): void {
  rest()
  saysIt('When they go home stays open. Say so in a few words, and ask nothing.', 'That stays open, then.')
}
/** The hour of the way home is theirs now. */
function leavesThen(card: LiveTrip): void {
  const back = card.whole.blocks.findLast(({ kind }) => kind === 'back')
  if (!card.compared || !back) return rest()
  card.wants({ ...card.compared.wants, homeFrom: back.from })
  note(`They set off for home at ${clock(back.from)}`)
  rest()
  const [aloud, written] = asksThen(card)
  saysIt(`That is right for them. Say so in a few words.${aloud}`, `Good.${written}`)
}
/** It begins as soon as the last thing there is over, and is looked up for that hour. */
function goesHome(card: LiveTrip): void {
  orSays(
    'plan the way home',
    () => goesHome(card),
    async (a) => {
      const { compared } = card
      if (compared) await otherwise(card, { ...compared, wants: { ...compared.wants, nights: 'none' } }, '', a)
    },
  )
}
function staysThere(card: LiveTrip): void {
  if (!card.compared) return rest()
  card.wants({ ...card.compared.wants, nights: 'one' })
  card.keep('sophia', 'You stay the night')
  note('They stay the night')
  rest()
  const [aloud, written] = asksThen(card)
  saysIt(
    `It is noted: they stay the night, and when they go home the next day is still open. Say so in one short sentence.${aloud}`,
    `You stay the night, then. When you go home the next day is still open.${written}`,
  )
}
/** They wanted it in their calendar before there was a plan of it: then it goes there as soon as it is made, and nobody is asked again. */
let isWanted = false
export const wantsInWeek = (): void => {
  isWanted = true
}
/** What it still needs from them: hours that don't go together, how they get home, or that it stands only here. */
function asksThen(card: LiveTrip): readonly [string, string] {
  const { but = '' } = card.whole
  if (but !== '')
    return [
      ` This doesn’t go together: ${but} Say so honestly, and ask what should give way.`,
      ` ${but} What should give way?`,
    ]
  const home = [asksHome, asksWhen, asksBack].map((is) => is(card)).find(([aloud]) => aloud !== '') ?? ['', '']
  if (home[0] !== '' || isInWeek(card)) return home
  if (isWanted) {
    isWanted = false
    later(() => enters(card))
    return [' Ask nothing: it goes into their calendar now, as they wanted.', ' It goes into your calendar now.']
  }
  asks([
    { label: 'Put it in my calendar', run: () => enters(card) },
    { label: 'Not yet', quiet: true, run: rest },
  ])
  return [' Then ask whether you should put it in their calendar.', ' Shall I put it in your calendar?']
}
async function tellsTrip(card: LiveTrip, what: string): Promise<void> {
  const is = card.whole
  const isOnly = card.compared?.wants.size === 'only'
  const train = is.blocks.some(({ by, kind }) => by === 'train' && kind === 'there')
  const isReal = is.blocks.find(({ kind }) => kind === 'there')?.state === 'looked'
  const honest = train && !isReal ? ' Say that you found no real train times, so those are not looked up.' : ''
  const way = waySaid(is) || 'You did not find out how long the way takes: say so.'
  const [aloud, written] = asksThen(card)
  const like = isOnly
    ? 'Only what they go there for is in it, and nothing else. Say in one or two short sentences when they leave, any stop, and when they are there'
    : `The thought behind it: ${is.why} Say in two short sentences when they leave and are home, and what you like about it`
  await tellsOf(
    card,
    what,
    `It is planned and they see it: “${is.title}”. ${way} ${like}: only these hours, for no others stand there.${honest}${aloud} Do not read out the day.`,
    `${way} ${is.why}`.trim() + written,
  )
}
/** Only what is another way in the plan now than before: nothing is said to be done that isn't there. */
async function tellsNews(card: LiveTrip, news: string): Promise<void> {
  const [aloud, written] = asksThen(card)
  if (news === '') {
    saysIt(
      `You looked at it again, and nothing in the plan is different now. ${waySaid(card.whole)} Say so honestly in one short sentence, and ask what they would like to be different.${aloud}\n\n${card.inWords}`,
      `Nothing is different now. ${waySaid(card.whole)} What would you like to change?`,
    )
    return
  }
  await tellsOf(
    card,
    news,
    `The plan is changed, and they see it. This is different now: ${news} Say that in one or two short sentences, with exactly these hours, and nothing else.${aloud}`,
    `${news}${written}`,
  )
}

/* ── Changed as it is said ── */
let steps: (card: LiveTrip, latest: string) => void = () => undefined
let elsewhere: (card: LiveTrip, latest: string) => boolean = () => false
let enters: (card: LiveTrip) => void = () => undefined
let isInWeek: (card: LiveTrip) => boolean = () => false
/** What changes within the day is a plan's (live-plan.ts), and what is about the rest of their days is their week's (live-week.ts). */
export const changedBy = (by: {
  steps?: typeof steps
  elsewhere?: typeof elsewhere
  /** It goes into their calendar (live-table.ts), or stands there already. */
  enters?: typeof enters
  isInWeek?: typeof isInWeek
}): void => {
  steps = by.steps ?? steps
  elsewhere = by.elsewhere ?? elsewhere
  enters = by.enters ?? enters
  isInWeek = by.isInWeek ?? isInWeek
}
export function changesTrip(card: LiveTrip, latest: string): void {
  if (!card.compared) return steps(card, latest)
  orSays(
    'change the day',
    () => changesTrip(card, latest),
    async (a) => {
      hers('think', 'is looking at your day')
      const { compared } = card
      if (!compared) return
      card.show(card.versions.length - 1)
      const asked = {
        latest,
        lines: lines(),
        wants: compared.wants,
        spots: card.inOrder(compared),
        chosen: card.chosen?.id ?? '',
        plan: card.inWords,
      }
      const [is, wants] = await waits(a, (signal) =>
        Promise.all([ask('retrip', asked, signal), briefFor(card.trip, compared.wants, signal)]),
      )
      heard.set(card, saidSoFar())
      if (is.does === 'week' && elsewhere(card, latest)) return
      opens(card.id)
      await does(card, { ...compared, wants }, { is, latest, was: compared.wants }, a)
    },
  )
}
interface Said {
  is: Retrip
  latest: string
  /** What they wanted before. */
  was: Wants
}
async function does(card: LiveTrip, compared: Compared, said: Said, a: Going): Promise<void> {
  const { is, latest } = said
  const { wants } = compared
  if (is.does === 'choose') return takes(card, compared, compared.spots.find(({ id }) => id === is.id) ?? null, a)
  if (is.does === 'limit') return within(card, { ...compared, wants: { ...wants, limit: is.limit } }, a)
  if (is.does === 'search') return searches(card, is.where, wants, a)
  if (is.does === 'by' && is.by !== 'none')
    return otherwise(card, { ...compared, wants: { ...wants, by: is.by } }, latest, a)
  return withinIt(card, compared, said, a)
}
/** The place, the way and the means stay: its hours, breaks or the night are different, or something within the day. */
async function withinIt(card: LiveTrip, compared: Compared, { is, latest, was }: Said, a: Going): Promise<void> {
  const wants = { ...compared.wants, by: was.by, limit: was.limit }
  // What they said of its hours, breaks or the night holds, whatever else they meant.
  const isAsBefore = isSameBrief(is.does === 'plan' ? { ...wants, size: was.size } : wants, was)
  if (!isAsBefore) return otherwise(card, { ...compared, wants }, latest, a)
  if (is.does === 'plan' || is.does === 'times' || is.does === 'only') {
    // Something comes into it that they want besides: from then on it is a day, and no longer reckoned from one thing.
    card.wants({ ...wants, size: is.does === 'plan' ? 'day' : wants.size })
    return steps(card, latest)
  }
  rest()
  saysIt(
    `They see the day already, and nothing was changed. If they asked something, answer it from what stands there. Otherwise take it kindly, in a few words.\n\n${card.inWords}`,
    'It’s all there.',
  )
}
/** The one they have chosen, by voice or by a press. */
async function takes(card: LiveTrip, compared: Compared, spot: Spot | null, a: Going): Promise<void> {
  if (!spot) return rest()
  if (spot.id === card.chosen?.id) {
    rest()
    return saysIt('That is the one it is planned for already. Say so in a few words.', 'That’s the one it is.')
  }
  const { wants } = compared
  const lacks = [
    !isNear(spot, wants) && spot.way && `It takes ${took(spot.way.hours)}.`,
    isRight(spot, wants) === false && `By the forecast it doesn’t have enough ${wants.needs}.`,
  ].filter((one) => typeof one === 'string')
  return goesTo(card, compared, { spot, isWhole: lacks.length === 0, but: lacks.join(' ') }, a, {
    why: `${spot.name} instead`,
  })
}
export function goesInstead(card: LiveTrip, id: string): void {
  const { compared } = card
  const spot = compared?.spots.find((one) => one.id === id)
  if (!compared || !spot) return
  orSays(
    'plan the day there',
    () => goesInstead(card, id),
    // Pressed again after it broke off, it is still that one.
    (a) =>
      card.whole.blocks.length === 0
        ? goesTo(card, compared, { spot, isWhole: true, but: '' }, a)
        : takes(card, compared, spot, a),
  )
}
const mostIn = ({ wants: { limit } }: Compared): string =>
  limit === null ? 'as long as it likes' : `at most ${took(limit)}`
/** The way may take only so long: another one of them, or others that are nearer. */
async function within(card: LiveTrip, compared: Compared, a: Going): Promise<void> {
  const choice = chooses(compared)
  if (!choice.isWhole) return nearer(card, compared, a)
  if (choice.spot && choice.spot.id === card.chosen?.id) return stays(card, compared, choice.spot)
  return goesTo(card, compared, choice, a, {
    why: `The way takes ${mostIn(compared)}: ${choice.spot?.name ?? ''} instead`,
  })
}
function stays(card: LiveTrip, compared: Compared, spot: Spot): void {
  card.takesPlaces(compared, spot)
  card.keep('sophia', `The way takes ${mostIn(compared)}`)
  rest()
  saysIt(
    `The way may take ${mostIn(compared)}, and it still is ${facts(compared, spot)}. Say in one short sentence that it stays, and how long the way takes.`,
    `It stays ${spot.name}: ${spot.way ? took(spot.way.hours) : ''}.`,
  )
}
/** None of those that are known is near enough: that is looked for once, and what there is is said as it is. */
async function nearer(card: LiveTrip, compared: Compared, a: Going): Promise<void> {
  const most = mostIn(compared)
  hers('check', 'is looking for places that are nearer', { acts: [stopIt(rest)] })
  saysIt(
    `None of the places you compared is right with a way of ${most}. You are looking for nearer ones now. Say so in one short sentence.`,
    'None of these is near enough. I’m looking for nearer ones.',
  )
  const trip = { ...card.trip, wants: compared.wants }
  const is = await finds(card, inFront(a), tellsFind(card), trip)
  const all: Compared = { ...is, wants: compared.wants, spots: merged(is.spots, compared.spots) }
  const choice = chooses(all)
  return choice.isWhole
    ? goesTo(card, all, choice, a, { why: `The way takes ${most}` })
    : leavesItToThem(card, all, choice)
}
/** Nowhere has both: which of the two counts more is theirs to say, and until then it is as it was. */
function leavesItToThem(card: LiveTrip, all: Compared, { spot: whole, but }: Choice): void {
  const is = all.spots.find(({ town }) => town === card.chosen?.town) ?? whole
  const near = all.spots.filter((one) => one.id !== is?.id && isNear(one, all.wants))
  const [nearest] = near.toSorted((x, y) => (x.way?.hours ?? 99) - (y.way?.hours ?? 99))
  card.takesPlaces(all, is)
  card.keep('sophia', `Compared places ${mostIn(all)} away`)
  note('None of them has both')
  rest()
  const other = nearest ? ` or ${nearest.name}, ${nearest.way ? took(nearest.way.hours) : ''} away, without that` : ''
  const question = is ? `Shall it stay ${is.name}${other}?` : 'Where would you like to go instead?'
  asks([
    ...(is ? [{ label: `Stay with ${is.name}`, run: () => staysFar(card, is) }] : []),
    ...(nearest ? [{ label: nearest.name, quiet: true, run: () => goesInstead(card, nearest.id) }] : []),
  ])
  saysIt(
    `${but} Nothing was changed yet. Say that honestly in one short sentence, and ask: “${question}”`,
    `${but} ${question}`,
  )
}
/** The way may take longer after all. */
function staysFar(card: LiveTrip, spot: Spot): void {
  const { compared } = card
  if (!compared) return rest()
  card.takesPlaces({ ...compared, wants: { ...compared.wants, limit: null } }, spot)
  card.keep('you', `It stays ${spot.name}`)
  note(`It stays ${spot.name}`)
  rest()
  saysIt(`It stays ${spot.name}, as it was planned. Say so in a few words.`, `Then it stays ${spot.name}.`)
}
/** The new ones first, and of the old ones those that are not among them. */
function merged(news: readonly Spot[], olds: readonly Spot[]): Spot[] {
  const others = olds.filter(({ name }) => !news.some((one) => one.name === name))
  return [...news, ...others.slice(0, Math.max(0, 6 - news.length))].map((one, i) => ({
    ...one,
    id: `s${String(i + 1)}`,
  }))
}
/** Another kind of place, or a town that isn't among them. */
async function searches(card: LiveTrip, where: string, wants: Wants, a: Going): Promise<void> {
  hers('check', `is looking for ${where || 'other places'}`, { acts: [stopIt(rest)] })
  saysIt(
    `You are looking for that now: ${where || 'other places'}. It takes about half a minute. Say so in a few words.`,
    `I’m looking for ${where || 'other places'}.`,
  )
  const is = await finds(card, inFront(a), tellsFind(card), {
    ...card.trip,
    ...(where !== '' && { where, isPlace: false }),
    wants: { ...wants, where: wants.where || where },
  })
  return goesTo(card, is, chooses(is), a, { why: `${where || 'Another place'} instead` })
}
/** By other means, at other hours or on another day: what is so of each is asked anew, and it stays the same place as long as that goes. */
async function otherwise(card: LiveTrip, compared: Compared, latest: string, a: Going): Promise<void> {
  hers('check', compared.wants.by === 'train' ? 'is looking up trains' : 'is looking up the way')
  const is = await anew(card, compared, inFront(a))
  const spot = is.spots.find(({ id }) => id === card.chosen?.id)
  const { by } = is.wants
  if (!is.spots.some(({ way }) => way !== null)) {
    rest()
    return saysIt(
      `You found no ${by === 'train' ? 'trains' : 'way'} for that, so nothing was changed. Say so honestly in one sentence, and ask whether it should stay as it is.`,
      `I found no ${by === 'train' ? 'trains' : 'way'} for that. The day is as it was.`,
    )
  }
  const same = spot?.way ? { spot, isWhole: true, but: '' } : chooses(is)
  const why = compared.wants.by === card.compared?.wants.by ? 'At other hours' : `By ${by}`
  return goesTo(card, is, same, a, { why, change: latest })
}
export async function anew(card: LiveTrip, compared: Compared, run: Run): Promise<Compared> {
  const { wants, home, spots } = compared
  const is = await run((signal) => ask('ways', { trip: card.trip, wants, home, spots }, signal))
  return { ...compared, ...is }
}
/** Another train of those that were looked up; false where the rest of the day doesn't go with it. */
export function takesTrain(card: LiveTrip, way: PlanBlock, train: Connection): boolean {
  const { leaves, arrives: gets, id, changes } = train
  const says = `${train.rides.map(({ line }) => line).join(', ')}, ${changes === 0 ? 'direct' : `${String(changes)} change${changes > 1 ? 's' : ''}`}`
  const to = { day: way.day, from: leaves, len: gets - leaves }
  if (!card.goes(way.id, to, { state: 'looked', train: id, note: says })) return false
  const what = `${way.kind === 'there' ? 'You leave' : 'You go back'} at ${clock(leaves)}`
  card.allArrive()
  card.keep('you', what)
  note(what)
  return true
}
/** In words, for whoever fits the rest of the day round it. */
export const trainAsked = ({ kind }: PlanBlock, { id, leaves }: Connection): string =>
  `Take the train ${id} at ${clock(leaves)} ${kind === 'there' ? 'there' : 'back'}, and fit the rest of the day round it.`
/** She offers to show it, where it was made meanwhile. */
export const showsTrip = (card: LiveTrip): void => {
  opens(card.id)
  rest()
}
export const offersTrip = (card: LiveTrip): void =>
  asks([
    { label: 'Show me the day', run: () => showsTrip(card) },
    { label: 'Later', quiet: true, run: rest },
  ])
