// The one trip (live-one-trip.ts) in words for whoever has to understand what a sentence means for it (live/changes.mjs), and what they
// answer, as the small changes it knows. Hours are told and answered as a clock shows them, and each part by its id. Pure.
import type { ChangesTold, ToldChange } from './live-ask.ts'
import {
  DAY,
  HOME,
  homeOf,
  newsOf,
  stopsOn,
  thereOf,
  things,
  WAY,
  whenOf,
  type Change,
  type Done,
  type Minute,
  type OneTrip,
  type Part,
  type Stop,
  type Taken,
  type Way,
} from './live-one-trip.ts'

/* ── In words ── */
const HOW: Partial<Record<OneTrip['by'], string>> = { car: 'drive', train: 'go by train' }
function wayLine(one: OneTrip, is: Way | null): string {
  if (!is) return `way: from ${one.home || 'home'} to ${one.where}; how long it takes is not known`
  const why = one.leave?.isExact ? 'they said so' : 'reckoned from when they want to be there'
  const by = one.arrive === null ? '' : `; they want to be there by ${whenOf(one.arrive)}`
  return `way: they ${HOW[one.by] ?? 'go'} from ${one.home || 'home'} to ${one.where}, leave ${whenOf(is.from)} (${why}), there at ${whenOf(is.until)}${by}`
}
const stopLines = (is: Way | null, where: string): string[] =>
  (is?.stops ?? []).map(
    ({ stop: { id, name, place, len }, from }) =>
      `${id}: stop on the way ${where}, ${name}${place === '' ? ' (no place chosen)' : ` at ${place}`}, ${whenOf(from)} to ${whenOf(from + len)}, ${String(len)} minutes`,
  )
function homeLine({ night, homeBy, by }: OneTrip, home: Way | null): string {
  const goes = by === 'train' ? 'go' : 'drive'
  const until = homeBy === null ? '' : `; they want to be home by ${whenOf(homeBy)}`
  const hour = home ? `at ${whenOf(home.from)}, home at ${whenOf(home.until)}` : 'at an hour that is open'
  if (night === 'open') return 'home: not known whether they stay the night'
  return `home: they ${night === 'stays' ? `stay the night, and ${goes} home` : `${goes} home that night,`} ${hour}${until}`
}
/** All of it as it stands now, each part with its id. */
export function wordsOf(one: OneTrip): string {
  const [there, home] = [thereOf(one), homeOf(one)]
  return [
    wayLine(one, there),
    ...stopLines(there, 'there'),
    ...things(one).map(({ id, name, place, from, len, fromIs, own }) => {
      const where = place === '' || place === name ? '' : ` at ${place}`
      const guess = fromIs === 'guessed' && one.size === 'only' ? ' (the hour is only a guess)' : ''
      const by = own && own.from !== from ? ` (it begins at ${whenOf(own.from)} by itself)` : ''
      return `${id}: ${name}${where}, they are there ${whenOf(from)} to ${whenOf(from + len)}${guess}${by}`
    }),
    homeLine(one, home),
    ...stopLines(home, 'home'),
    `calendar: ${one.inWeek ? 'the trip stands in it, always as it is here' : 'the trip is not in it yet'}`,
  ].join('\n')
}
/** What was done until now and for which words, the newest last. */
export const logOf = (all: readonly Done[]): string =>
  all
    .flatMap((done) => {
      const news = newsOf(done)
      return news.length === 0 ? [] : [`${news.join(' ')}${done.words === '' ? '' : ` That was for: “${done.words}”`}`]
    })
    .slice(-8)
    .join('\n')

/* ── What was answered ── */
/** One of those before them that they could take. */
export interface Offered {
  id: string
  /** Those that were found together are one instead of the other. */
  of: string
  is: Taken
  isStop: boolean
  way: Stop['way']
  /** What it is for, such as a lunch. */
  as: string
}
const NIGHTS: Readonly<Record<string, OneTrip['night']>> = { one: 'stays', none: 'home' }
/** Before that hour nobody has a program: it is the night after. */
const DAWN = 5
function minuteOf({ hour, minute, day }: ToldChange): Minute | null {
  if (hour === null) return null
  const h = ((Math.floor(hour) % 24) + 24) % 24
  const isNext = day === 'next day' || (day === 'night after' ? h < 12 : h < DAWN)
  return h * 60 + (minute ?? Math.round((hour % 1) * 60)) + (isNext ? DAY : 0)
}
/** Half past ten, for something there before they even set off, is the one in the evening. */
function hourThere(told: ToldChange, one: OneTrip): Minute | null {
  const at = minuteOf(told)
  const there = thereOf(one)
  const isMeantLater = at !== null && there && at < there.from && at < DAY / 2 && at + DAY / 2 >= there.until
  return isMeantLater ? at + DAY / 2 : at
}
const sets = (at: Minute | null, { how }: ToldChange) => (at === null ? null : { at, isExact: how !== 'earliest' })
/** On the way there or home. */
function onWay(told: ToldChange): Change | string {
  const at = minuteOf(told)
  if (told.what === 'start') return { do: 'leave', is: sets(at, told) }
  return told.what === 'arrive' || told.what === 'end'
    ? { do: 'arrive', by: at }
    : 'How long the way takes is looked up, and not said.'
}
function onWayHome(told: ToldChange, { night }: OneTrip): Change {
  if (told.what === 'night') return { do: 'night', is: NIGHTS[told.text] ?? 'open' }
  const is = minuteOf(told)
  // Who stays the night goes home on the day after, also without a word of it.
  const at = is !== null && is < DAY && night === 'stays' && told.day !== 'that day' ? is + DAY : is
  return told.what === 'arrive' || told.what === 'end' ? { do: 'homeBy', by: at } : { do: 'home', is: sets(at, told) }
}
const KNOWN = /\b(?:lunch|dinner|supper|breakfast|brunch|coffee|snack|break|rest|pause)\b/iu
const capital = (word: string): string => `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}`
/** What a stop is called: what they do there, and never by its place. */
const calledFor = (text: string, option: Offered | undefined, isOpen: Stop | undefined): string => {
  if (!option) return text.trim() || 'Break'
  const is = KNOWN.exec(text)?.[0] ?? KNOWN.exec(option.as)?.[0]
  return is ? capital(is) : (isOpen?.name ?? 'Stop')
}
const named = (name: string): Taken => ({ name, place: name, town: '', source: '' })
/** Another place for it, or none any more. */
function placeOf({ id, text }: ToldChange, part: Part | undefined, option: Offered | undefined): Change {
  if (option) return { do: 'place', id, to: option.is }
  if (text.trim() !== '') return { do: 'place', id, to: named(text.trim()) }
  return { do: 'place', id, to: null, ...(part?.kind === 'stop' && { name: 'Break' }) }
}
/** So long, or as long as the clock was given for it. */
const lengthOf = ({ minutes, hour, minute }: ToldChange): Minute | null =>
  minutes ?? (hour === null ? null : hour * 60 + (minute ?? 0))
const PLAIN = /^(?:break|stop|pause|rest)$/iu
function renamed({ id, text }: ToldChange, part: Part | undefined): readonly Change[] | string {
  const name = text.trim()
  // Only a break any more, and not the lunch there: the place for it is given up.
  if (part?.kind === 'stop' && PLAIN.test(name)) return [{ do: 'place', id, to: null, name: 'Break' }]
  return name === '' ? 'It needs a name.' : [{ do: 'name', id, name }]
}
function onPart(told: ToldChange, one: OneTrip, option: Offered | undefined): readonly Change[] | string {
  const { id, what } = told
  const part = one.parts.find((p) => p.id === id)
  if (what === 'place') {
    // Something else to go to takes the place of it, with its own name and hours.
    const isOther = option !== undefined && part?.kind === 'thing'
    return isOther ? [{ do: 'remove', id }, addedThing(told, one, option)] : [placeOf(told, part, option)]
  }
  if (what === 'name') return renamed(told, part)
  return what === 'length' ? longFor(told) : hourFor(told, one, part)
}
function longFor(told: ToldChange): readonly Change[] | string {
  const len = lengthOf(told)
  return len === null ? 'Nobody has said how long.' : [{ do: 'length', id: told.id, len }]
}
function hourFor(told: ToldChange, one: OneTrip, part: Part | undefined) {
  const { id, what } = told
  const at = part?.kind === 'thing' ? hourThere(told, one) : minuteOf(told)
  if (at === null) return `Nobody has said when “${id}” is.`
  return [what === 'end' ? ({ do: 'end', id, at } as const) : ({ do: 'start', id, at } as const)]
}
const addedThing = (told: ToldChange, one: OneTrip, option: Offered | undefined): Change => ({
  do: 'thing',
  name: option?.is.name ?? told.text.trim(),
  from: hourThere(told, one),
  len: told.minutes,
  at: option?.is ?? null,
})
/** Where they stop already for the same: all that was found together is one instead of the other. */
const insteadOf = (option: Offered, stops: readonly Stop[], options: readonly Offered[]): Stop | undefined =>
  stops.find(({ place }) =>
    options.some(({ is, of, isStop }) => isStop && of === option.of && is.name === place && place !== option.is.name),
  )
const lengthened = (id: string, len: Minute | null): Change[] => (len === null ? [] : [{ do: 'length', id, len }])
function addedStop(
  told: ToldChange,
  one: OneTrip,
  option: Offered | undefined,
  options: readonly Offered[],
): readonly Change[] {
  const way = option?.way ?? (/home|back/iu.test(told.id) ? 'back' : 'there')
  const stops = stopsOn(one, way)
  const instead = option && insteadOf(option, stops, options)
  if (instead) return [{ do: 'place', id: instead.id, to: option.is }, ...lengthened(instead.id, told.minutes)]
  const open = stops.find(({ place }) => place === '')
  return [{ do: 'stop', way, name: calledFor(told.text, option, open), len: told.minutes, at: option?.is ?? null }]
}
function added(told: ToldChange, one: OneTrip, options: readonly Offered[]): readonly Change[] {
  const option = offered(told, options)
  const isStop = option?.isStop ?? told.id.startsWith('stop')
  return isStop ? addedStop(told, one, option, options) : [addedThing(told, one, option)]
}
function setOf(told: ToldChange, one: OneTrip, option: Offered | undefined): readonly Change[] | string {
  if (told.id === WAY) {
    const is = onWay(told)
    return typeof is === 'string' ? is : [is]
  }
  return told.id === HOME ? [onWayHome(told, one)] : onPart(told, one, option)
}
/** There an hour later, or home: that is when they arrive, and when they set off follows from it. */
function arrivesBy({ id, what }: ToldChange, minutes: Minute, one: OneTrip): Change | null {
  if (what !== 'arrive' && what !== 'end') return null
  const is = id === WAY ? thereOf(one) : id === HOME ? homeOf(one) : null
  return is && { do: id === WAY ? 'arrive' : 'homeBy', by: is.until + minutes }
}
function shifted(told: ToldChange, one: OneTrip): readonly Change[] | string {
  const { id, what, minutes } = told
  if (minutes === null) return 'Nobody has said by how much.'
  const arrives = arrivesBy(told, minutes, one)
  if (arrives) return [arrives]
  const part = what === 'length' ? one.parts.find((p) => p.id === id) : undefined
  return [part ? { do: 'length', id, len: part.len + minutes } : { do: 'shift', id, by: minutes }]
}
/** The one of those before them that is meant: by its number, or called by its name. */
const offered = ({ option, text }: ToldChange, options: readonly Offered[]): Offered | undefined =>
  options.find(({ id }) => id === option) ?? options.findLast(({ is }) => is.name === text.trim())
/** So near to the hour it was told with that it is that one, and none of their own. */
const NEARLY = 10
/**
 * When they are at a place on the way follows from the way. Taken together with the place, the hour it was told with is no wish of theirs, and
 * would only set them off a few minutes off the hour.
 */
function isToldWith(told: ToldChange, all: readonly ToldChange[], one: OneTrip, options: readonly Offered[]): boolean {
  if (told.do !== 'set' || told.what !== 'start') return false
  const place = all.find(({ do: is, id, what }) => is === 'set' && id === told.id && what === 'place')
  const option = place && offered(place, options)
  const [at, there] = [minuteOf(told), thereOf(one)]
  if (!option?.isStop) return false
  if (told.option === option.id) return true
  return at !== null && there !== null && Math.abs(there.from + (option.is.after ?? -DAY) - at) <= NEARLY
}
function changesFor(told: ToldChange, one: OneTrip, options: readonly Offered[]): readonly Change[] | string {
  if (told.do === 'calendar') return [{ do: 'week' }]
  if (told.do === 'add') return added(told, one, options)
  if (told.do === 'remove') return [told.id === HOME ? { do: 'night', is: 'open' } : { do: 'remove', id: told.id }]
  if (told.do === 'shift') return shifted(told, one)
  const option = offered(told, options)
  return told.do === 'set' ? setOf(told, one, option) : []
}
/** It was pressed, or it is certain that they took it: as if they had said so, and in place of another that was found with it. */
export function taking(option: Offered, one: OneTrip, options: readonly Offered[]): ToldChange {
  const others = options.filter(({ of, id }) => of === option.of && id !== option.id).map(({ is }) => is.name)
  const was = one.parts.find((p) => others.includes(p.kind === 'stop' ? p.place : p.name))
  return {
    ...(was
      ? { do: 'set', id: was.id, what: 'place' }
      : { do: 'add', id: option.isStop ? (option.way === 'back' ? 'stop home' : 'stop') : 'thing', what: 'none' }),
    hour: null,
    minute: null,
    day: 'none',
    how: 'none',
    minutes: null,
    text: option.as,
    option: option.id,
    because: '',
  }
}
/** Told for each of two reasons, half an hour later is half an hour later, and no whole one. */
const isTwice = ({ do: is, id, what }: ToldChange, before: readonly ToldChange[]): boolean =>
  is === 'shift' && before.some((one) => one.do === 'shift' && one.id === id && one.what === what)
/** The changes they ask for, as the trip knows them; or why one of them can't be understood. */
export function changesOf(
  { changes }: Pick<ChangesTold, 'changes'>,
  one: OneTrip,
  options: readonly Offered[],
): { changes: Change[]; isUndone: boolean } | { wrong: string[] } {
  const all = changes
    .filter((told, i) => !isToldWith(told, changes, one, options) && !isTwice(told, changes.slice(0, i)))
    .map((told) => changesFor(told, one, options))
  const wrong = all.filter((is) => typeof is === 'string')
  if (wrong.length > 0) return { wrong }
  return {
    changes: all.flatMap((is) => (typeof is === 'string' ? [] : is)),
    isUndone: changes.some(({ do: is }) => is === 'undo'),
  }
}
