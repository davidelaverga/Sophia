// A day away, from real facts: places are found and compared by how far they are and what the sky does there (live/trip.mjs), a rule chooses
// (live-trip-rules.ts), and the day is planned round the real way there and back. It is made here for a day by itself, while they look on,
// and for an outing in their week, meanwhile. "One hour at most", "the second one" or "by train" make another choice of what is known.
import { adds, asks, hers, note, nowSays, opens, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now, type Act } from '../src/next/self/store.ts'
import {
  ask,
  type Compared,
  type Connection,
  type Option,
  type PlanBlock,
  type Planned,
  type Retrip,
  type Spot,
  type Trip,
  type Wants,
} from './live-ask.ts'
import { isHomeGuessed, opens as openFor, understood } from './live-brief.ts'
import { tellsOf } from './live-carry.ts'
import { orSays, saysIt, untilQuiet, waits } from './live-letter.ts'
import { later } from './live-later.ts'
import { plainly } from './live-draft-says.ts'
import { lines } from './live-lines.ts'
import { newsOf, shortly, toYou, waySaid } from './live-news.ts'
import { becomes, type Became } from './live-one-asked.ts'
import {
  changed,
  HOME,
  homeOf,
  newlyWrong,
  stopsOn,
  thereOf,
  things,
  WAY,
  whenOf,
  type Change,
  type OneTrip,
  type Taken,
} from './live-one-trip.ts'
import { inMinutes, planOf, toFive, wantsOf, WHOLE } from './live-one-view.ts'
import { changesOf, taking } from './live-one-words.ts'
import { choosable, optionsGo, showsTaken } from './live-options.ts'
import { wantsPhotos } from './live-photos.ts'
import { opensRoute, routeFollows, stopsBy } from './live-route.ts'
import { full, short } from './live-route-rules.ts'
import { LiveTrip } from './live-trip-card.ts'
import { chooses, factsOf, isNear, isRight, took, type Choice } from './live-trip-rules.ts'
import {
  anew,
  dayAt,
  finds,
  isHeard,
  reckons,
  seenAs,
  thereFor,
  type Came,
  type Run,
  type There,
} from './live-trip-there.ts'
import { clock } from './live-week-rules.ts'
import { pause, stopper, type Going } from './self-act.ts'

let many = 0
export function opensTrip(trip: Trip, days: Planned['days']): LiveTrip {
  many += 1
  const card = new LiveTrip(space, `trip-${String(many)}`, trip, days, {
    spot: (is, id) => goesInstead(is, id),
    train: (is, way, train) => takesTrain(is, way, train),
    route: opensRoute,
    calendar: (is) => enters(is),
    moves: movesTo,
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
/* ── While they look on ── */
const stopIt = (then: () => void) => stopper('the day', 'What was found is kept.', [{ label: 'Go on', run: then }])
const inFront =
  (a: Going): Run =>
  (is) =>
    waits(a, is)
export const tellsFind =
  (card: LiveTrip): Came =>
  ({ search, page, found }) => {
    if (search) nowSays(`is searching for “${plainly(search)}”`)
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
  words?: string
  /** The trip as it goes there: with what else they wanted of it in the same breath. */
  one?: OneTrip | null
  /** What they do there is thought out as a whole, for these words. */
  change?: string | null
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
  { why = 'Planned again', words = '', one = card.kept, change = null }: Goes = {},
): Promise<void> {
  const isNew = card.versions.length === 0
  const [was, isOther] = [card.whole, spot?.id !== card.chosen?.id]
  card.takesPlaces(compared, spot)
  if (!spot) return foundNone(but)
  hers('think', `is planning the day in ${spot.name}`, { acts: [stopIt(() => goesInstead(card, spot.id))] })
  if (isNews(compared, isNew, isOther)) saysWhich(compared, spot, but)
  const is = await dayAt(card, compared, spot, { run: inFront(a), came: tellsFind(card), one, change })
  await untilQuiet(a)
  card.becomes({ ...is, words })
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
  const back = card.kept && homeOf(card.kept)
  if (!back) return rest()
  settles(card, { do: 'home', is: { at: back.from, isExact: true } }, `You set off for home at ${whenOf(back.from)}`)
  const [aloud, written] = asksThen(card)
  saysIt(`That is right for them. Say so in a few words.${aloud}`, `Good.${written}`)
}
/** It begins as soon as the last thing there is over. */
const goesHome = (card: LiveTrip): void => changesBy(card, [{ do: 'night', is: 'home' }], 'You go home that night')
function staysThere(card: LiveTrip): void {
  settles(card, { do: 'night', is: 'stays' }, 'You stay the night')
  const [aloud, written] = asksThen(card)
  saysIt(
    `It is noted: they stay the night, and when they go home the next day is still open. Say so in one short sentence.${aloud}`,
    `You stay the night, then. When you go home the next day is still open.${written}`,
  )
}
/** Only settled now, and nothing is at another hour for it. */
function settles(card: LiveTrip, change: Change, what: string): void {
  rest()
  const is = card.kept && changed(card.kept, [change])
  if (!is || 'wrong' in is) return
  card.becomes({ ...planOf(is.trip, card.whole), words: what })
  card.allArrive()
  card.keep('you', what)
  note(what)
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
      ` ${toYou(but)} What should give way?`,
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

/* ── Changed ── */
let elsewhere: (card: LiveTrip, latest: string) => boolean = () => false
let enters: (card: LiveTrip, news?: string) => void = () => undefined
let isInWeek: (card: LiveTrip) => boolean = () => false
let looksFor: (latest: string) => void = () => undefined
/** What is about the rest of their days is their week's (live-week.ts), and what has to be found first is looked for (live-self.ts). */
export const changedBy = (by: {
  elsewhere?: typeof elsewhere
  /** It goes into their calendar (live-table.ts), or stands there already; with what is new in it. */
  enters?: typeof enters
  isInWeek?: typeof isInWeek
  looksFor?: typeof looksFor
}): void => {
  elsewhere = by.elsewhere ?? elsewhere
  enters = by.enters ?? enters
  isInWeek = by.isInWeek ?? isInWeek
  looksFor = by.looksFor ?? looksFor
}
/** The trip as it stands, and what is known of the place; null where no day is planned there yet. */
function standing(card: LiveTrip): (There & { one: OneTrip }) | null {
  card.show(card.versions.length - 1)
  const { kept: one, compared, chosen } = card
  return one && compared && chosen
    ? { ...thereFor(card, compared, chosen), one: { ...one, inWeek: isInWeek(card) } }
    : null
}
type Standing = NonNullable<ReturnType<typeof standing>>
interface New {
  words: string
  /** What it is called where no hour is another one. */
  why: string
  /** They want it in their calendar now, or to see that it stands there. */
  isForWeek?: boolean
  /** Why not all they asked for was done. */
  left?: readonly string[] | undefined
}
/** It is that trip now: seen here, on its map and in their week, and only then is it said. */
async function becomesNow(card: LiveTrip, at: Standing, one: OneTrip, is: New, a: Going): Promise<void> {
  const before = card.whole
  await untilQuiet(a)
  card.becomes({ ...seenAs(card, at, one), words: is.words })
  await arrives(card, a)
  routeFollows(card)
  showsTaken(at.one, one)
  const left = is.left ?? []
  const news = [
    shortly(newsOf(before, card.whole)),
    left.length > 0 && `Not all of it could be done: ${left.join(' ')}`,
  ]
    .filter(Boolean)
    .join(' ')
  if (!one.inWeek || (isInWeek(card) && is.isForWeek !== true)) return isAnew(card, news, is.why)
  if (news !== '') {
    card.keep('sophia', news)
    note(news)
  }
  rest()
  enters(card, news)
}
/** What they want can't be, and nothing is changed: that is said with the hours it is about, and what should give way is theirs to say. */
function saysWrong(wrong: readonly string[], question: string, instead: readonly Act[] = []): void {
  const [why, asked] = [wrong.join(' '), question || 'What should give way?']
  note(toYou(why), 'no')
  rest()
  if (instead.length > 0) asks(instead)
  saysIt(
    `What they want can’t be like that, and nothing was changed: ${why} Say so honestly in one or two short sentences, with exactly these hours, and ask: “${asked}”`,
    `${toYou(why)} ${asked}`,
  )
}
/** These changes and no others, reckoned and looked at. */
async function tried(at: Standing, changes: readonly Change[], a: Going) {
  const is = changed(at.one, changes)
  if ('wrong' in is) return { one: at.one, wrong: is.wrong }
  const one = await waits(a, (signal) => reckons(at, is.trip, at.one, (run) => run(signal)))
  return { one, wrong: newlyWrong(at.one, one) }
}
/** Who set an hour for leaving may leave earlier for it: that is offered, and never just done. */
async function leavesInstead(card: LiveTrip, at: Standing, changes: readonly Change[], why: string, a: Going) {
  if (!at.one.leave?.isExact) return []
  const all: Change[] = [...changes, { do: 'leave', is: null }]
  const { one, wrong } = await tried(at, all, a)
  const there = wrong.length === 0 ? thereOf(one) : null
  if (!there) return []
  return [
    { label: `Leave at ${whenOf(there.from)} for it`, run: () => changesBy(card, all, why) },
    { label: 'Leave it as it was', quiet: true, run: rest },
  ]
}
/** Pressed, and so for certain: done as it is, and nobody has to understand it. */
function changesBy(card: LiveTrip, changes: readonly Change[], why: string): void {
  orSays(
    'change the day',
    () => changesBy(card, changes, why),
    async (a) => {
      const at = standing(card)
      if (!at) return rest()
      hers('check', 'is putting that into the trip')
      const { one, wrong } = await tried(at, changes, a)
      if (wrong.length > 0) return saysWrong(wrong, '', await leavesInstead(card, at, changes, why, a))
      await becomesNow(card, at, one, { words: why, why }, a)
    },
  )
}
/** Another train of those that were looked up. */
export const takesTrain = (card: LiveTrip, { kind }: PlanBlock, { leaves }: Connection): void => {
  const is = { at: inMinutes(leaves), isExact: true }
  const [change, what]: [Change, string] =
    kind === 'there' ? [{ do: 'leave', is }, 'You leave'] : [{ do: 'home', is }, 'You go back']
  changesBy(card, [change], `${what} at ${clock(leaves)}`)
}

/** Dragged in their week: the way sets off then, what they go there for begins then, and a day with a program goes along as one. */
function movesTo(card: LiveTrip, id: string, from: number): void {
  if (!card.kept) return
  const [at, its] = [toFive(inMinutes(from)), things(card.kept)]
  const by = at - (its[0]?.from ?? at)
  const ways: Readonly<Record<string, string>> = { there: WAY, back: HOME }
  const changes: Change[] =
    id === WHOLE ? its.map((t) => ({ do: 'shift', id: t.id, by })) : [{ do: 'start', id: ways[id] ?? id, at }]
  const name = its.find((t) => t.id === id)?.name ?? (id === 'back' ? 'the way home' : 'the trip')
  changesBy(card, changes, `You moved ${name} to ${whenOf(at)}`)
}

/* ── One of those that were found ── */
/** One they took goes into the trip that lies there: pressed as it is, and said with whatever else they said. */
function takesFound(card: LiveTrip, option: Option, latest: string): void {
  opens(card.id)
  if (latest !== '') return changesTrip(card, latest, { takes: option })
  const all = choosable()
  const [one, it] = [card.kept, all.find((o) => o.option === option)]
  if (!one || !it) return changesTrip(card, `We take ${option.name}.`, { takes: option })
  const is = changesOf({ changes: [taking(it, one, all)] }, one, all)
  if ('wrong' in is) return saysWrong(is.wrong, '')
  changesBy(card, is.changes, it.isStop ? `A stop at ${option.name}` : `You took ${option.name}`)
}
const isPlanned = ({ chosen, versions, kept }: LiveTrip): boolean =>
  chosen !== null && versions.length > 0 && kept !== null
/** The trip that one of them would be for: the one that is open, or else the last. */
export function tripNow(): LiveTrip | null {
  const all = now().things.filter((one) => one instanceof LiveTrip && isPlanned(one))
  const is = all.find(({ id }) => id === now().open) ?? all.at(-1)
  return is instanceof LiveTrip ? is : null
}
optionsGo({
  trip: (option, latest) => {
    const card = tripNow()
    if (card) takesFound(card, option, latest)
    return card !== null
  },
})
stopsBy({
  can: (card) => isPlanned(card) && card.compared?.wants.by === 'car',
  at: takesFound,
  /** On the map they are these now: what is no longer among them is out, and what is new comes in. */
  are: (card, way, names) => {
    if (!card.kept) return
    const placed = stopsOn(card.kept, way).filter(({ place }) => place !== '')
    const gone = placed.filter(({ place }) => !names.some((name) => short(name) === place))
    const news = names.filter((name) => !placed.some(({ place }) => place === short(name)))
    const changes = news.map((name, i): Change => {
      const [to, was] = [namedAt(name), gone[i]]
      return was ? { do: 'place', id: was.id, to } : { do: 'stop', way, name: 'Stop', len: null, at: to }
    })
    const out = gone.slice(news.length).map(({ id }): Change => ({ do: 'remove', id }))
    const what = names.length > 0 ? `A stop at ${names.map(short).join(' and ')}` : 'No stop on the way'
    changesBy(card, [...changes, ...out], what)
  },
})
/** «Area Conero Ovest, Osimo»: how it is called, and where a map finds it. */
const namedAt = (address: string): Taken => ({
  name: short(address),
  place: '',
  town: address.split(',').slice(1).join(',').trim(),
  source: '',
})

/* ── Changed as it is said ── */
interface How {
  /** The one they took of those that were found. */
  takes?: Option
  isForWeek?: boolean
}
interface Said {
  /** What it means for which place it is, and how they get there. */
  is: Retrip
  /** What it means for everything else. */
  now: Became
  latest: string
  how: How
}
/** Both are understood from the same words at once: another place or other means, and what is another way within the trip. */
async function understands(card: LiveTrip, at: Standing, latest: string, how: How, signal: AbortSignal): Promise<Said> {
  const run: Run = (is) => is(signal)
  const options = choosable()
  const { compared, spot, one } = at
  const asked = {
    latest,
    lines: lines(),
    wants: compared.wants,
    spots: card.inOrder(compared),
    chosen: spot.id,
    plan: card.inWords,
  }
  const [is, became] = await Promise.all([
    ask('retrip', asked, signal),
    becomes(
      {
        one,
        day: card.whole.days[0]?.name ?? '',
        log: card.log,
        options,
        lines: lines(),
        latest,
        ...(card.pointedAt !== null && { pressed: card.pointedAt }),
        takes: options.find(({ option }) => option === how.takes) ?? null,
        isForWeek: how.isForWeek === true,
      },
      (wish) => ask('changes', wish, signal),
      (now1, was) => reckons(at, now1, was, run),
    ),
  ])
  return { is, now: became, latest, how }
}
export function changesTrip(card: LiveTrip, latest: string, how: How = {}): void {
  orSays(
    'change the day',
    () => changesTrip(card, latest, how),
    async (a) => {
      hers('think', 'is looking at your day')
      const at = standing(card)
      const { compared, chosen } = card
      if (!at) {
        // No day stands there yet: it is planned from all they have said.
        if (!compared) return rest()
        return goesTo(card, compared, chosen ? { spot: chosen, isWhole: true, but: '' } : chooses(compared), a)
      }
      const said = await waits(a, (signal) => understands(card, at, latest, how, signal))
      isHeard(card)
      if (isForDays(said, at) && elsewhere(card, latest)) return
      opens(card.id)
      await does(card, at, said, a)
    },
  )
}
const isAsBefore = ({ now: { one } }: Said, at: Standing): boolean => one === at.one
/** About another day, or something else in their days. */
const isForDays = (said: Said, at: Standing): boolean =>
  said.is.does === 'week' && said.how.isForWeek !== true && isAsBefore(said, at)
/** Another place or other means come first: the trip goes along, with what else they said of it. */
function movesIt(card: LiveTrip, { compared, spot }: Standing, { is, now: { one }, latest }: Said, a: Going) {
  const { wants, spots } = compared
  const other = is.does === 'choose' ? spots.find(({ id }) => id === is.id && id !== spot.id) : undefined
  if (other) return takes(card, compared, other, a, { one, words: latest })
  if (is.does === 'by' && is.by !== 'none' && is.by !== wants.by)
    return otherwise(card, { ...compared, wants: { ...wants, by: is.by } }, { one, words: latest }, a)
  return null
}
/** How far it may be, or that it should be somewhere else: only where nothing within the trip was meant. */
function looksElsewhere(card: LiveTrip, { compared }: Standing, { is }: Said, a: Going) {
  const { wants } = compared
  if (is.does === 'limit') return within(card, { ...compared, wants: { ...wants, limit: is.limit } }, a)
  return is.does === 'search' ? searches(card, is.where, wants, a) : null
}
/** All of the day is thought over: they said so, or they want something within it that no single change is. */
function isThoughtOver(said: Said, at: Standing): boolean {
  const { asked, seeks, question, anew: isWhole } = said.now.told
  const isMore = said.is.does === 'plan' && at.one.size === 'day' && asked.length > 0 && seeks === '' && question === ''
  return isWhole || (isMore && isAsBefore(said, at))
}
async function does(card: LiveTrip, at: Standing, said: Said, a: Going): Promise<void> {
  const { now: is, latest, how } = said
  const isForWeek = how.isForWeek === true || is.told.changes.some((one) => one.do === 'calendar')
  const moves = movesIt(card, at, said, a)
  if (moves) return moves
  if (is.wrong.length > 0) return saysWrong(is.wrong, is.told.question)
  const goes = isAsBefore(said, at) ? looksElsewhere(card, at, said, a) : null
  if (goes) return goes
  if (isThoughtOver(said, at)) {
    const whole = { spot: at.spot, isWhole: true, but: '' }
    return goesTo(card, at.compared, whole, a, { words: latest, one: is.one, change: latest })
  }
  // What has to be found first is looked for as soon as the rest is done.
  if (is.told.seeks !== '') later(() => looksFor(latest))
  if (!isAsBefore(said, at)) {
    const why = is.told.asked.join('; ') || 'As you said'
    return becomesNow(card, at, is.one, { words: latest, why, isForWeek, left: is.left }, a)
  }
  rest()
  if (is.told.seeks !== '') return
  if (isForWeek) return enters(card)
  saysSame(card, is)
}
/** Nothing is another way: it is so already, or something has to be known first, or they only talked. */
function saysSame(card: LiveTrip, { told: { asked, question } }: Pick<Became, 'told'>): void {
  if (question !== '')
    return saysIt(
      `Nothing was changed yet, for you need to know one thing first. Ask only this, in one short sentence: “${question}”`,
      question,
    )
  const [aloud, written] =
    asked.length === 0
      ? [
          'They see the day already, and nothing was changed. If they asked something, answer it from what stands there. Otherwise take it kindly, in a few words.',
          'It’s all there.',
        ]
      : [
          `Nothing was changed. You understood that they want this: ${asked.join('; ')}. Hold it against the day as it stands: if it is like that already, say so with its hour. If it is not, say honestly that you did not get it done, and ask in one short question how they mean it.`,
          `It stands there like this: ${waySaid(card.whole)}`,
        ]
  saysIt(`${aloud}\n\n${card.inWords}`, written)
}

/** The one they have chosen, by voice or by a press. */
async function takes(card: LiveTrip, compared: Compared, spot: Spot, a: Going, by: Goes = {}): Promise<void> {
  if (spot.id === card.chosen?.id) {
    rest()
    return saysIt('That is the one it is planned for already. Say so in a few words.', 'That’s the one it is.')
  }
  const { wants } = compared
  const lacks = [
    !isNear(spot, wants) && spot.way && `It takes ${took(spot.way.hours)}.`,
    isRight(spot, wants) === false && `By the forecast it doesn’t have enough ${wants.needs}.`,
  ].filter((one) => typeof one === 'string')
  const choice = { spot, isWhole: lacks.length === 0, but: lacks.join(' ') }
  return goesTo(card, compared, choice, a, { ...by, why: `${spot.name} instead` })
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
/** By other means: how long the way takes, or which trains go, is asked anew, and it stays the same place as long as that goes. */
async function otherwise(card: LiveTrip, compared: Compared, by: Goes, a: Going): Promise<void> {
  hers('check', compared.wants.by === 'train' ? 'is looking up trains' : 'is looking up the way')
  const wants = by.one ? wantsOf(by.one, compared.wants) : compared.wants
  const is = await anew(card, { ...compared, wants }, inFront(a))
  const spot = is.spots.find(({ id }) => id === card.chosen?.id)
  const what = wants.by === 'train' ? 'trains' : 'way'
  if (!is.spots.some(({ way }) => way !== null)) {
    rest()
    return saysIt(
      `You found no ${what} for that, so nothing was changed. Say so honestly in one sentence, and ask whether it should stay as it is.`,
      `I found no ${what} for that. The day is as it was.`,
    )
  }
  const same = spot?.way ? { spot, isWhole: true, but: '' } : chooses(is)
  return goesTo(card, is, same, a, { ...by, why: `By ${wants.by}` })
}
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
/** The same trip as before the page was left (live-kept.ts). */
export function tripAgain(trip: Trip, plan: Planned): LiveTrip {
  const card = opensTrip(trip, plan.days)
  card.becomes(plan)
  card.allArrive()
  card.keep('sophia', 'As you left it')
  return card
}
