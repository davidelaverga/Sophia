// What somebody said becomes the trip as it is then: understood as small changes (live/changes.mjs), done and reckoned by a program, and
// looked at before anybody hears of it. Where what they want can't be, it is asked once more from how it stood before, with why; and where
// it still can't, nothing is changed at all. Without a page or a model of its own: both are given to it.
import type { ChangesTold, Line } from './live-ask.ts'
import {
  changed,
  homeOf,
  newlyWrong,
  newsOf,
  thereOf,
  things,
  type Done,
  type Minute,
  type OneTrip,
} from './live-one-trip.ts'
import { changesOf, logOf, taking, wordsOf, type Offered } from './live-one-words.ts'

export interface Before extends Offered {
  /** What is known of it, in a few words, with its hours. */
  says: string
  isTaken: boolean
}
export interface AskedChanges {
  trip: string
  day: string
  log: string
  options: readonly { id: string; name: string; says: string; isTaken: boolean }[]
  lines: readonly Line[]
  latest: string
  pressed?: string
  /** What was answered before, and why that can't be. */
  wrong: { changes: ChangesTold['changes']; why: readonly string[] } | null
  /** What they asked for, as it was understood, and that less was changed for it. */
  missed?: { asked: readonly string[]; changes: ChangesTold['changes'] }
}
export interface Wish {
  one: OneTrip
  day: string
  /** What was done until now, the newest last. */
  log: readonly Done[]
  options: readonly Before[]
  lines: readonly Line[]
  latest: string
  pressed?: string
  /** What has to be so afterwards, whatever was understood: the option they took, or that it stands in their calendar. */
  takes?: Before | null
  isForWeek?: boolean
}
export interface Became {
  one: OneTrip
  told: ChangesTold
  /** Why nothing was changed, where what they want can't be. */
  wrong: readonly string[]
  /** Why not all of it was done, where only a part of what they want can be. */
  left?: readonly string[]
}
type Asks = (asked: AskedChanges) => Promise<ChangesTold>
/** What only somebody else knows, such as how long the way takes with that stop. */
type Reckons = (is: OneTrip, was: OneTrip) => Promise<OneTrip>

/** It stands in that trip. */
export const isIn = (one: OneTrip, { is }: Offered): boolean =>
  one.parts.some(({ name, place }) => name === is.name || place === is.name)
/** What they pressed or said for sure is so, also where it wasn't heard in their words. */
function ensured(one: OneTrip, { takes: option, isForWeek, options }: Wish): ReturnType<typeof changed> {
  const missed = option && !isIn(one, option) ? [taking(option, one, options)] : []
  const is = changesOf({ changes: missed }, one, options)
  if ('wrong' in is) return is
  return changed(one, [...is.changes, ...(isForWeek && !one.inWeek ? [{ do: 'week' } as const] : [])])
}
function done(wish: Wish, told: ChangesTold): ReturnType<typeof changed> {
  const before = wish.log.at(-1)?.before ?? wish.one
  const is = changesOf(told, wish.one, wish.options)
  if ('wrong' in is) return is
  // Taken back is how it was, but what is in their calendar stays there.
  const from = is.isUndone ? { ...before, inWeek: wish.one.inWeek } : wish.one
  const now = changed(from, is.changes)
  return 'wrong' in now ? now : ensured(now.trip, wish)
}
const isSame = (a: OneTrip, b: OneTrip): boolean => JSON.stringify(a) === JSON.stringify(b)
type Again = Pick<AskedChanges, 'wrong' | 'missed'>
async function tries(wish: Wish, asks: Asks, reckons: Reckons, again: Again): Promise<Became> {
  const { one, day, log, options, lines, latest, pressed } = wish
  const told = await asks({
    trip: wordsOf(one),
    day,
    log: logOf(log),
    options: options.map(({ id, is, says, isTaken }) => ({ id, name: is.name, says, isTaken })),
    lines,
    latest,
    ...(pressed !== undefined && { pressed }),
    ...again,
  })
  const is = done(wish, told)
  if ('wrong' in is) return { one, told, wrong: is.wrong }
  if (isSame(is.trip, one)) return { one, told, wrong: [] }
  const now = await reckons(is.trip, one)
  const why = newlyWrong(one, now)
  return why.length > 0 ? { one, told, wrong: why } : { one: now, told, wrong: [] }
}
/** When each part of it is, and for how long. */
const hoursOf = (trip: OneTrip): Map<string, Minute> =>
  new Map([
    ...[thereOf(trip), homeOf(trip)].flatMap((way, i) => (way ? [[`way ${String(i)}`, way.from] as const] : [])),
    ...things(trip).flatMap(({ id, from, len }) => [[id, from] as const, [`${id} long`, len] as const]),
  ])
/** By how much something is earlier, later, longer or shorter than it was. */
function stepsOf(was: OneTrip, is: OneTrip): Map<string, Minute> {
  const before = hoursOf(was)
  return new Map(
    [...hoursOf(is)].flatMap(([key, at]) =>
      at === (before.get(key) ?? at) ? [] : [[key, at - (before.get(key) ?? at)]],
    ),
  )
}
const LATELY = 3
/** The same step as a moment ago, for the same part: twenty minutes earlier, and twenty minutes earlier again. */
const lastSame = ({ log, one }: Wish, is: OneTrip): Done | undefined => {
  const steps = stepsOf(one, is)
  return log
    .slice(-LATELY)
    .findLast(({ before, after }) => [...stepsOf(before, after)].some(([key, by]) => steps.get(key) === by))
}
/** «That’s why I said twenty minutes earlier»: whoever says it again rarely wants it twice. It is read once more, with what was done already. */
async function unlessTwice(wish: Wish, first: Became, asks: Asks, reckons: Reckons): Promise<Became> {
  const same = first.one === wish.one ? undefined : lastSame(wish, first.one)
  if (!same) return first
  const why = `This is done already: ${newsOf(same).join(' ')} It was done for “${same.words}”, and with these changes the same would be done a second time. Leave it out if they only say again what they had asked for, or why. Give it again only if they want still more of it than was done.`
  const again = await tries(wish, asks, reckons, { wrong: { changes: first.told.changes, why: [why] } })
  return again.wrong.length > 0 ? first : again
}
/** They asked for more than was done for it: the rest is so already, or it was missed. */
const isMissed = ({ changes, asked, question, seeks, anew }: ChangesTold): boolean =>
  asked.length > changes.length && question === '' && seeks === '' && !anew
/** Read once more, with what they asked for before it: more than the first time counts, and never less. */
async function readsAgain(wish: Wish, first: Became, asks: Asks, reckons: Reckons): Promise<Became> {
  const { asked, changes } = first.told
  const then = await tries(wish, asks, reckons, { wrong: null, missed: { asked, changes } })
  // The first time it was seen that this is done already.
  const isTwice = then.one !== wish.one && lastSame(wish, then.one) !== undefined
  const isMore = then.told.changes.length > changes.length && !isTwice
  // Where nothing was done, why it can't be has to be heard.
  return isMore && (then.wrong.length === 0 || changes.length === 0) ? then : first
}
export async function becomes(wish: Wish, asks: Asks, reckons: Reckons = (is) => Promise.resolve(is)): Promise<Became> {
  const { one } = wish
  const first = await tries(wish, asks, reckons, { wrong: null })
  if (first.wrong.length === 0) return (isMissed(first.told) ? readsAgain : unlessTwice)(wish, first, asks, reckons)
  const again = await tries(wish, asks, reckons, { wrong: { changes: first.told.changes, why: first.wrong } })
  // Nothing was found that could be done instead: what they wanted is still what can't be.
  const isLeft = again.wrong.length === 0 && again.one === one && again.told.question === ''
  if (isLeft) return { ...again, wrong: first.wrong }
  const isPart = again.one !== one && again.told.changes.length < first.told.changes.length
  return isPart ? { ...again, left: first.wrong } : again
}
