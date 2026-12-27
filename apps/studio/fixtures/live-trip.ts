// A day away, from real facts: places are found and compared by how far they are and what the sky does there (live/trip.mjs), a rule chooses
// (live-trip-rules.ts), and the day is planned round the real way there and back. It is made here for a day by itself, while they look on,
// and for an outing in their week, meanwhile. "One hour at most", "the second one" or "by train" make another choice of what is known.
import { adds, asks, hers, note, nowSays, opens, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import {
  ask,
  asksLong,
  type Compared,
  type Connection,
  type Found,
  type PlanBlock,
  type Planned,
  type Retrip,
  type Spot,
  type Tell,
  type Trip,
} from './live-ask.ts'
import { tellsOf } from './live-carry.ts'
import { orSays, saysIt, untilQuiet, waits } from './live-letter.ts'
import { lines } from './live-lines.ts'
import { wantsPhotos } from './live-photos.ts'
import { opensRoute } from './live-route.ts'
import { full } from './live-route-rules.ts'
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
    photos: ({ chosen }) => {
      if (chosen) wantsPhotos(`Show me real photos of ${full(chosen.name, chosen.town)}`, () => '')
    },
  })
  adds(card)
  return card
}
/** What was found of each place there, on that day: gone back to, it isn't looked for again. */
const known = new WeakMap<LiveTrip, Map<string, Found>>()
const keyOf = (card: LiveTrip, spot: Spot): string => `${card.date} ${spot.town}`

/** The trip as it is known now that one place is it. */
const tripTo = (card: LiveTrip, { wants }: Compared, spot: Spot): Trip => ({
  ...card.trip,
  where: spot.name,
  isPlace: true,
  from: wants.home,
  by: wants.by,
  wishes: wants.wishes,
})
/** The places it could be, and what is so of each. */
export async function finds(card: LiveTrip, run: Run, came: Came, trip: Trip = card.trip): Promise<Compared> {
  return run((signal) => asksLong('spots', { trip, lines: lines() }, came, signal))
}
/** From here on what they say no longer reaches the plan that is being made: until then it is made from the whole talk. */
const planning = new WeakSet<LiveTrip>()
export const isBeingPlanned = (card: LiveTrip): boolean => planning.has(card)
/** The day there: what there is, and then the plan of it. */
export async function dayAt(card: LiveTrip, compared: Compared, spot: Spot, run: Run, came: Came): Promise<Planned> {
  const trip = tripTo(card, compared, spot)
  const all = known.get(card) ?? new Map<string, Found>()
  known.set(card, all)
  const key = keyOf(card, spot)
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
    return await run((signal) => ask('plan', { trip, found, lines: lines() }, signal))
  } finally {
    planning.delete(card)
  }
}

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
  if (card.compared) return goesTo(card, card.compared, chooses(card.compared), a, '')
  hers('check', 'is looking for places and how far they are', { acts: [stop] })
  saysIt(
    'You are looking up places that fit now, how long the way takes and the weather there. It takes about a minute altogether. Say so in one short sentence, and that they can go on talking.',
    'I’m looking up where it could be, how long the way takes and the weather.',
  )
  const compared = await finds(card, inFront(a), tellsFind(card))
  note(`Compared ${compared.spots.map(({ name }) => name).join(', ')}`)
  await goesTo(card, compared, chooses(compared), a, '')
}
const arrives = async (card: LiveTrip, a: Going): Promise<void> => {
  for (const { id } of card.whole.blocks) {
    if (card.has(id)) continue
    card.arrives(id)
    await pause(130, a)
  }
}
/** It is that place: seen at once with its way and its sky, and then the day there. */
async function goesTo(card: LiveTrip, compared: Compared, choice: Choice, a: Going, why: string): Promise<void> {
  const { spot, but } = choice
  const isNew = card.versions.length === 0
  card.takesPlaces(compared, spot)
  if (!spot) {
    rest()
    return saysIt(`You found no place for it. Say so, and ask where else they would like to go.`, but)
  }
  hers('think', `is planning the day in ${spot.name}`, { acts: [stopIt(() => goesInstead(card, spot.id))] })
  if (!isNew || compared.spots.length > 1)
    saysIt(
      `${but === '' ? '' : `${but} `}You take ${facts(compared, spot)}. You are planning the day there now, which takes about half a minute. Say in one or two short sentences what you found and how far it is${but === '' ? '' : ', and honestly what it doesn’t have'}.`,
      `${but === '' ? '' : `${but} `}${facts(compared, spot)}. I’m planning the day there.`,
    )
  const is = await dayAt(card, compared, spot, inFront(a), tellsFind(card))
  await untilQuiet(a)
  card.becomes(is)
  await arrives(card, a)
  const what = isNew ? 'The day' : why || `${spot.name} instead`
  card.keep('sophia', what)
  note(isNew ? `Planned “${is.title}”` : what)
  rest()
  await tellsTrip(card, isNew ? 'it was just made' : what)
}
const wayOf = ({ blocks }: Planned): string => {
  const [there, back] = [blocks.find(({ kind }) => kind === 'there'), blocks.findLast(({ kind }) => kind === 'back')]
  return there && back ? `You leave at ${clock(there.from)} and are home at ${clock(back.from + back.len)}.` : ''
}
async function tellsTrip(card: LiveTrip, what: string): Promise<void> {
  const is = card.whole
  const train = is.blocks.some(({ by, kind }) => by === 'train' && kind === 'there')
  const isReal = is.blocks.find(({ kind }) => kind === 'there')?.state === 'looked'
  const honest = train && !isReal ? ' Say that you found no real train times, so those are not looked up.' : ''
  await tellsOf(
    card,
    what,
    `The day is planned and they see it: “${is.title}”. ${wayOf(is)} The thought behind it: ${is.why} Say in two short sentences when they leave and are home, and what you like about it.${honest} Do not read out the day.`,
    `${wayOf(is)} ${is.why}`.trim(),
  )
}

/* ── Changed as it is said ── */
let steps: (card: LiveTrip, latest: string) => void = () => undefined
let elsewhere: (card: LiveTrip, latest: string) => boolean = () => false
/** What changes within the day is a plan's (live-plan.ts), and what is about the rest of their days is their week's (live-week.ts). */
export const changedBy = (by: { steps?: typeof steps; elsewhere?: typeof elsewhere }): void => {
  steps = by.steps ?? steps
  elsewhere = by.elsewhere ?? elsewhere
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
      const is = await waits(a, (signal) => ask('retrip', asked, signal))
      if (is.does === 'week' && elsewhere(card, latest)) return
      if (is.does === 'plan' || is.does === 'week') return steps(card, latest)
      opens(card.id)
      await does(card, compared, is, a)
    },
  )
}
async function does(card: LiveTrip, compared: Compared, is: Retrip, a: Going): Promise<void> {
  const { wants } = compared
  if (is.does === 'choose') return takes(card, compared, compared.spots.find(({ id }) => id === is.id) ?? null, a)
  if (is.does === 'limit') return within(card, { ...compared, wants: { ...wants, limit: is.limit } }, a)
  if (is.does === 'search') return searches(card, is.where, a)
  if (is.does === 'by' && is.by !== 'none') return otherwise(card, { ...compared, wants: { ...wants, by: is.by } }, a)
  if (is.does === 'times') {
    const times = { leave: is.leave ?? wants.leave, backBy: is.backBy ?? wants.backBy }
    return otherwise(card, { ...compared, wants: { ...wants, ...times } }, a)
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
  return goesTo(card, compared, { spot, isWhole: lacks.length === 0, but: lacks.join(' ') }, a, `${spot.name} instead`)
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
        ? goesTo(card, compared, { spot, isWhole: true, but: '' }, a, '')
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
  return goesTo(card, compared, choice, a, `The way takes ${mostIn(compared)}: ${choice.spot?.name ?? ''} instead`)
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
  const trip = { ...card.trip, wishes: [...card.trip.wishes, `The way takes ${most}, one way`] }
  const is = await finds(card, inFront(a), tellsFind(card), trip)
  const all: Compared = { ...is, wants: compared.wants, spots: merged(is.spots, compared.spots) }
  const choice = chooses(all)
  return choice.isWhole ? goesTo(card, all, choice, a, `The way takes ${most}`) : leavesItToThem(card, all, choice)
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
async function searches(card: LiveTrip, where: string, a: Going): Promise<void> {
  hers('check', `is looking for ${where || 'other places'}`, { acts: [stopIt(rest)] })
  saysIt(
    `You are looking for that now: ${where || 'other places'}. It takes about half a minute. Say so in a few words.`,
    `I’m looking for ${where || 'other places'}.`,
  )
  const is = await finds(card, inFront(a), tellsFind(card), {
    ...card.trip,
    ...(where !== '' && { where, isPlace: false }),
  })
  return goesTo(card, is, chooses(is), a, `${where || 'Another place'} instead`)
}
/** By other means, at other hours or on another day: what is so of each is asked anew, and it stays the same place as long as that goes. */
async function otherwise(card: LiveTrip, compared: Compared, a: Going): Promise<void> {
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
  return goesTo(card, is, same, a, why)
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
