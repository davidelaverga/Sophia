// All that lies on the table between the two of them: the text, the picture, their calendar, a trip, its way on the map, photos, pages, a
// list. Each has a name, says what it is and whether it is open, and whoever decides what was meant chooses among them (live/table.mjs).
// One is opened, two are put next to each other, and "it is open" is only said once the page has it open.
import { asks, note, opens, rest } from '../src/next/self/acts.ts'
import { now, set, type Act } from '../src/next/self/store.ts'
import { Letter } from '../src/next/self/things/letter.ts'
import { Checklist } from '../src/next/self/things/list.ts'
import { make } from '../src/next/self/things/thing.ts'
import type { Thing } from '../src/next/self/types.ts'
import { boardLies } from './live-board.ts'
import type { BoardKind } from './live-board-says.ts'
import { offersLater, offersToo } from './live-google.ts'
import { letterNow, saysIt } from './live-letter.ts'
import { LiveOptions } from './live-options.ts'
import { LivePages } from './live-pages.ts'
import { LivePhotos } from './live-photos.ts'
import { pictureNow } from './live-picture.ts'
import { LivePlan } from './live-plan-card.ts'
import { besidesBy, opensRoute, routeNow } from './live-route.ts'
import { LiveRoute, wayOfTrip } from './live-route-card.ts'
import { wayInWords } from './live-route-rules.ts'
import { asksHome, changedBy, changesTrip } from './live-trip.ts'
import { LiveTrip } from './live-trip-card.ts'
import { LiveWeather } from './live-weather-card.ts'
import { LiveWeek } from './live-week-card.ts'
import { entersWeek, weekOfTrip, weekWith } from './live-week.ts'

export type Kind =
  | 'text'
  | 'picture'
  | 'week'
  | 'trip'
  | 'plan'
  | 'route'
  | 'photos'
  | 'options'
  | 'answer'
  | 'weather'
  | 'links'
  | 'list'
  | 'mail'
  | BoardKind
export interface On {
  id: string
  kind: Kind
  name: string
  says: string
  isOpen: boolean
  /** It was open before what is open now: most go back to that. */
  wasOpen?: boolean
  /** What there is to choose from in it. */
  choices?: readonly { id: string; says: string; isTaken?: boolean }[]
}
/** The picture where it is a side of the card, the way of a trip and the week around it that nobody opened yet: no things by themselves. */
const PICTURE = 'picture-side'
const WAY = 'way-of-'
const WEEK = 'week-of-'

const wordsOf = (letter: Letter): string =>
  (letter.versions.at(-1)?.is ?? []).map(({ parts }) => parts.map(({ t }) => t).join(' ')).join(' ')
const tripSays = (trip: LiveTrip): string => {
  const { whole } = trip
  const its = whole.blocks.filter(({ kind }) => kind === 'thing').map(({ name }) => name)
  const way = trip.chosen ? wayInWords(wayOfTrip(trip)) : ''
  return [whole.days[0]?.name, way, its.join(', ')].filter(Boolean).join('; ')
}
type Lies = Omit<On, 'id' | 'isOpen' | 'wasOpen'>
let before: string | null = null
/** A plan of any kind: their week, a day away, or some days. */
function planLies(plan: LivePlan): Lies {
  const { name } = plan
  if (plan instanceof LiveTrip) return { kind: 'trip', name, says: tripSays(plan) }
  return { kind: plan instanceof LiveWeek ? 'week' : 'plan', name, says: plan.inWords.replaceAll('\n', '; ') }
}
/** What was found to look at. */
function foundLies(thing: Thing): Lies | null {
  const { name } = thing
  if (thing instanceof LiveRoute) return { kind: 'route', name, says: wayInWords(thing.way) }
  if (thing instanceof LivePhotos) return { kind: 'photos', name, says: thing.whole.town }
  if (thing instanceof LiveOptions)
    return {
      kind: thing.options.isAnswer ? 'answer' : 'options',
      name,
      says: thing.inShort,
      choices: thing.choices,
    }
  if (thing instanceof LiveWeather)
    return { kind: 'weather', name, says: `${thing.whole.day}, ${thing.whole.when}: ${thing.whole.short}` }
  if (thing instanceof LivePages) return { kind: 'links', name, says: thing.pages.map((one) => one.name).join(', ') }
  return null
}
function lies(thing: Thing): Lies | null {
  const { name } = thing
  if (thing.id === 'finished') return { kind: 'mail', name, says: '' }
  const built = boardLies(thing.id)
  if (built) return built
  if (thing.versions.length === 0) return null
  if (thing instanceof LivePlan) return planLies(thing)
  if (thing instanceof Letter) return { kind: 'text', name, says: wordsOf(thing) }
  if (thing instanceof Checklist) return { kind: 'list', name, says: thing.items.map(({ t }) => t).join(', ') }
  const still = pictureNow()
  return still?.id === thing.id ? { kind: 'picture', name: '', says: still.painted } : foundLies(thing)
}
export function table(): On[] {
  const { things, open } = now()
  const all = things.flatMap((thing): On[] => {
    const is = lies(thing)
    return is
      ? [{ ...is, id: thing.id, isOpen: thing.id === open, wasOpen: thing.id === before && before !== open }]
      : []
  })
  const [letter, still] = [letterNow(), pictureNow()]
  if (letter?.two && still && still.versions.length > 0 && !all.some(({ kind }) => kind === 'picture'))
    all.push({
      id: PICTURE,
      kind: 'picture',
      name: '',
      says: still.painted,
      isOpen: letter.id === open && letter.faces,
    })
  return [...all, ...things.flatMap((thing) => (thing instanceof LiveTrip ? withTrip(thing) : []))]
}
/** What there is with a day away before anybody opened it: its way on the map, and the calendar it stands in. */
function withTrip(trip: LiveTrip): On[] {
  const { id, chosen, name } = trip
  const its: On[] = []
  if (chosen !== null && !routeNow(trip))
    its.push({
      id: `${WAY}${id}`,
      kind: 'route',
      name: `The way to ${chosen.name}`,
      says: tripSays(trip).split('; ')[1] ?? '',
      isOpen: false,
    })
  if (trip.versions.length > 0 && !now().things.some((one) => one instanceof LiveWeek))
    its.push({
      id: `${WEEK}${id}`,
      kind: 'week',
      name: 'Your week',
      says: `their calendar, with ${name}`,
      isOpen: false,
    })
  return its
}
export const onTable = (id: string | null): On | null => table().find((one) => one.id === id) ?? null
export const thingAt = (id: string | null): Thing | null =>
  now().things.find(
    (one) => one.id === (id === PICTURE ? letterNow()?.id : (id ?? '').replace(WAY, '').replace(WEEK, '')),
  ) ?? null

/** How it is called when it is spoken of. */
export function called({ kind, name }: Pick<On, 'kind' | 'name'>): string {
  const plain = {
    text: 'the letter',
    picture: 'the picture',
    week: 'your calendar',
    trip: 'the trip',
    plan: 'the plan',
    route: 'the route',
    photos: 'the photos',
    options: 'the options',
    answer: 'what you looked up',
    weather: 'the weather',
    links: 'the pages',
    list: 'the list',
    mail: 'the finished card',
    prototype: `“${name}”`,
    lesson: `the lesson “${name}”`,
    designs: `the designs for “${name}”`,
    explanation: `the explanation “${name}”`,
    report: `the report “${name}”`,
    package: 'the package',
  }
  const lower = `${name.charAt(0).toLowerCase()}${name.slice(1)}`
  if (kind === 'trip') return `the day “${name}”`
  if (kind === 'options') return `the options for “${name}”`
  if (kind === 'answer') return `what you looked up on “${name}”`
  return kind === 'photos' || kind === 'route' || kind === 'weather' ? lower : plain[kind]
}

/* ── Opened, and seen to be ── */
const WAITS = 2200
/** It is what is open, and stands in sight where what is open stands. */
export function isSeen(id: string): boolean {
  const { open, things } = now()
  const el = things.find((one) => one.id === id)?.el
  if (open !== id || !el?.isConnected) return false
  const { top, bottom, width } = el.getBoundingClientRect()
  return width > 120 && bottom - top > 60 && top < window.innerHeight * 0.75 && bottom > 40
}
const until = async (is: () => boolean): Promise<boolean> => {
  for (const since = performance.now(); performance.now() - since < WAITS;) {
    if (is()) return true
    await new Promise((done) => setTimeout(done, 80))
  }
  return is()
}
const isPairSeen = (ids: readonly string[]): boolean =>
  ids.every((id) => {
    const el = now().things.find((one) => one.id === id)?.el
    return now().picks.includes(id) && el?.isConnected === true && el.getBoundingClientRect().width > 120
  })
async function saysOpen(is: On, id: string, was: boolean): Promise<void> {
  const name = called(is)
  if (!(await until(() => isSeen(id)))) {
    note(`Couldn’t open ${name}`, 'no')
    return saysIt(
      `You tried to open ${name}, and it did not open. Say so honestly in one sentence, and that it can be pressed below.`,
      `I couldn’t open ${name}. Press it below.`,
    )
  }
  if (is.kind === 'week' || is.kind === 'trip') note(`Opened ${name}`)
  saysIt(
    was
      ? `That is open in front of them already: ${name}. Say so in a few words, and ask what they would like to see of it.`
      : `Open in front of them now is ${name}${is.says === '' ? '' : `: ${is.says.slice(0, 240)}`}. Say in a few words which it is, and do not read it out.`,
    was ? `It’s open already: ${name}.` : `Here’s ${name}.`,
  )
}
/** Everything it takes for that one to be open; which thing it is then. */
function brings(id: string): string | null {
  leavesTwo()
  const thing = thingAt(id)
  if (!thing) return null
  if (thing instanceof LiveTrip && id !== thing.id) {
    const made = id.startsWith(WAY) ? opensRoute(thing) : weekWith(thing)
    opens(made.id)
    return made.id
  }
  opens(thing.id)
  if (thing instanceof Letter && thing.two) thing.turnTo(id === PICTURE ? 'picture' : 'letter')
  if (thing instanceof Letter && id !== PICTURE) thing.open(thing.versions.length > 0)
  return thing.id
}
export function opensOne(id: string): void {
  const [is, was] = [onTable(id), now().open === id]
  rest()
  const at = is && brings(id)
  if (is && at) void saysOpen(is, at, was)
}

/* ── Into the calendar that lies here ── */
const ofRoute = (is: Thing | null | undefined) => (is instanceof LiveRoute ? is.trip : is)
/** The day away they mean: the one they name, the one that is open, or the last one. */
function tripFor(id: string | null): LiveTrip | null {
  const [thing, open] = [id, now().open].map((one) => (one === null ? null : thingAt(one)))
  const last = now().things.findLast((one) => one instanceof LiveTrip && one.versions.length > 0)
  return [thing, open, last].map(ofRoute).find((one) => one instanceof LiveTrip) ?? null
}
/** One thing at a time: how they get home comes first, for it changes what would go into Google's calendar; that is asked after it. */
function asksNext(week: LiveWeek, card: LiveTrip): readonly [string, string] {
  const [aloud, written] = asksHome(card)
  if (aloud !== '') {
    offersLater(card)
    return [aloud, written]
  }
  const google = offersToo(week, card)
  return google === ''
    ? ['', '']
    : [` ${google}`, now().choices.length > 0 ? ' Shall it go into your Google Calendar too?' : '']
}
/** Said: whatever else they want of it in the same breath is part of it, and it stands in their week as it is then. */
export function wantsInto(id: string | null, latest: string): boolean {
  const card = tripFor(id)
  if (!card || card.versions.length === 0) return false
  changesTrip(card, latest, { isForWeek: true })
  return true
}
/** What was planned stands in their week afterwards, and that is looked at before it is said; `news` is what is another way in it since.
 *  False where there is nothing to put there. */
function intoWeek(id: string | null, news = ''): boolean {
  const card = tripFor(id)
  if (!card || card.versions.length === 0) return false
  const is = entersWeek(card)
  rest()
  if (!is) {
    saysIt(
      `You could not put ${card.name} into their week. Say so honestly in one sentence, and ask which day it should be.`,
      `I couldn’t put ${card.name} into your week. Which day should it be?`,
    )
    return true
  }
  opens(is.week.id)
  void until(() => isSeen(is.week.id)).then((isThere) => {
    note(`In the week: ${is.says}`)
    const [aloud, written] = asksNext(is.week, card)
    const first = news === '' ? '' : `This is different now: ${news} Say that first, with exactly these hours. `
    saysIt(
      `${first}${isThere ? 'Their week is open in front of them, and this stands in it now' : 'This stands in their week now'}: ${is.says} Say in one short sentence that it is in their calendar here, and when.${aloud}`,
      `${news === '' ? '' : `${news} `}It’s in your week: ${is.says}${written}`,
    )
  })
  return true
}

/* ── Two of them, next to each other ── */
export function leavesTwo(): void {
  if (now().picks.length > 0) set({ picks: [], up: null })
}
/** The person's own stage has room for two to choose from: here either is opened large with a press or a word. */
export function opensTwo(ids: readonly [string, string]): void {
  const two = ids.flatMap((id) => onTable(id) ?? [])
  const [a, b] = [two[0] && brings(two[0].id), two[1] && brings(two[1].id)]
  const [first, second] = two
  if (!first || !second || !a || !b || a === b) return asksWhich(ids)
  for (const one of now().things) one.open(false)
  set({ open: null, part: null, looks: false, spreads: false, reads: false, up: null })
  asks([a, b].map((id, i) => ({ label: `Open ${called(two[i] ?? first)}`, equal: true, run: () => opensOne(id) })))
  set({ picks: [a, b] })
  const names = `${called(first)} and ${called(second)}`
  note(`Put ${names} next to each other`)
  void until(() => isPairSeen([a, b])).then((isThere) => {
    if (isThere)
      return saysIt(
        `Next to each other in front of them now: ${names}. Either one opens large with a press or a word. Say in a few words that both are there.`,
        `Here are ${names}, next to each other. Press one to open it.`,
      )
    leavesTwo()
    saysIt(
      `You could not put ${names} next to each other. Say so honestly in one sentence.`,
      `I couldn’t put them next to each other.`,
    )
  })
}

/* ── Where it isn't clear ── */
const upper = (name: string): string => `${name.charAt(0).toUpperCase()}${name.slice(1)}`
/** What they want to see is none of what there is: that is said, and what she could do about it. */
function saysNone(some: readonly On[]): void {
  const names = some.map(called).join(', ')
  saysIt(
    `What they want to see does not lie here. What there is besides: ${names || 'nothing yet'}. Say in one short sentence that it isn’t there. If it is something you could make or look up here, such as their week, a trip, a text or photos, offer that; otherwise ask what they mean.`,
    names === '' ? 'There’s nothing else here yet. What would you like to see?' : `That isn’t here. There is ${names}.`,
  )
}
/** One short question, with what it could be to press. */
export function asksWhich(ids: readonly string[] = []): void {
  const all = table()
  const some = (ids.length > 1 ? all.filter(({ id }) => ids.includes(id)) : all.filter(({ isOpen }) => !isOpen)).slice(
    -4,
  )
  rest()
  if (ids.length < 2) return saysNone(some)
  const names = some.map(called)
  asks(some.map((one, i): Act => ({ label: upper(names[i] ?? ''), equal: true, run: () => opensOne(one.id) })))
  saysIt(
    `It is not clear which they mean. What there is: ${names.join(', ')}. Ask in one short question which of these.`,
    `Which one do you mean: ${names.join(', ')}?`,
  )
}

/* ── What is open is known to her, whoever opened it ── */
const EVERY = 200
/** Something else is open or asked by now: the two that lay side by side are put away. */
const areTwoOver = ({ open, picks, choices }: ReturnType<typeof now>): boolean =>
  picks.length > 0 && (open !== null || !choices.some(({ equal }) => equal))
export function followsTable(told: (says: string) => void): void {
  let [last, two] = [now().open, now().picks]
  window.setInterval(() => {
    const { open, picks, things } = now()
    if (areTwoOver(now())) leavesTwo()
    for (const { id, el } of things) el.toggleAttribute('data-shown', id === open)
    if (open === last && picks === two) return
    if (open !== last && last !== null) before = last
    ;[last, two] = [open, picks]
    if (picks.length > 0) return
    const is = onTable(open)
    if (open === null) told('Nothing is open beside them now; all of it lies below, and can be opened again.')
    else if (is)
      told(
        `Open in front of them now: ${called(is)}${is.says === '' ? '' : ` (${is.says.slice(0, 160)})`}. When they say “it” or “this”, they most likely mean that.`,
      )
  }, EVERY)
}
besidesBy((trip, route) => {
  const week = weekOfTrip(trip)
  if (!week) return []
  const press = make('button', { type: 'button' }, `Put your week next to it`)
  press.addEventListener('click', () => opensTwo([week.id, route()]))
  return [press]
})
// Pressed on the trip, or agreed to: the same as when it is said.
changedBy({ enters: (card, news) => void intoWeek(card.id, news) })
