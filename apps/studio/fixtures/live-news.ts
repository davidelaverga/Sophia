// What a finished plan says, in words she may speak: when they leave, where they stop, when they are there and home, and what is different
// from the plan before. It is read off the plan that stands there, never off what somebody meant to do with it. Pure.
import type { PlanBlock, Planned, Wants } from './live-ask.ts'
import { stopCalled } from './live-legs.ts'
import { clock } from './live-week-rules.ts'

/** From this hour on it is the next day, and no longer the night. */
const MORNING = 30
/** «at 3:00 in the night», «the next day at 10:00». */
export function whenOf(hour: number): string {
  if (hour >= MORNING) return `the next day at ${clock(hour)}`
  return `at ${clock(hour)}${hour >= 24 ? ' in the night' : ''}`
}
/** «Lunch at Area Conero Ovest from 14:15 to 15:00», each stop that has its place and its hour. */
export const stopsSaid = ({ from, stops = [] }: Pick<PlanBlock, 'from' | 'stops'>): string[] =>
  stops.map((s) => `${stopCalled(s)} from ${clock(from + s.after)} to ${clock(from + s.after + s.len)}`)
const stopIn = ({ breaks }: Wants, way: 'there' | 'back', b: PlanBlock): string => {
  const named = stopsSaid(b)
  if (named.length > 0) return `, with ${named.join(' and ')}`
  const all = breaks.filter((one) => one.way === way).reduce((sum, { len }) => sum + len, 0)
  return all === 0 ? '' : `, with ${String(Math.round(all * 60))} minutes for ${breaks.length > 1 ? 'stops' : 'a stop'}`
}
type Blocks = readonly PlanBlock[]
const thereIn = (blocks: Blocks) => blocks.find(({ kind }) => kind === 'there')
const backIn = (blocks: Blocks) => blocks.findLast(({ kind }) => kind === 'back')
function homeSaid(blocks: Blocks, wants: Wants | undefined): string {
  const back = backIn(blocks)
  if (back) {
    const gets = back.from + back.len
    if (back.from >= MORNING) return `You set off for home ${whenOf(back.from)}, and are home at ${clock(gets)}.`
    return `You are home ${whenOf(gets)}${wants ? stopIn(wants, 'back', back) : ''}.`
  }
  if (wants?.nights === 'one') return 'You stay the night. When you go home isn’t planned yet.'
  return wants ? 'The way home isn’t planned yet.' : ''
}
/** When they leave, when they are there, and when they are home: as it stands in the plan. */
export function waySaid({ blocks, found }: Pick<Planned, 'blocks' | 'found'>): string {
  const wants = found.compared?.wants
  const there = thereIn(blocks)
  if (!there) return ''
  const stop = wants ? stopIn(wants, 'there', there) : ''
  return `You leave at ${clock(there.from)}${stop}, and are there at ${clock(there.from + there.len)}. ${homeSaid(blocks, wants)}`.trim()
}

const isWay = ({ kind }: PlanBlock): boolean => kind === 'there' || kind === 'back'
const at = (b: PlanBlock) => `${String(b.day)} ${String(b.from)} ${String(b.len)}`
const sameOne = (all: Blocks, b: PlanBlock) =>
  all.find((o) => o.id === b.id && o.kind === b.kind) ?? all.find((o) => o.name === b.name && !isWay(o))
const placesIn = ({ stops = [] }: Pick<PlanBlock, 'stops'>) => stops.map(({ place }) => place)
/** A stop that is new, at another hour or gone. */
function stopNews(was: PlanBlock | undefined, is: PlanBlock | undefined): string[] {
  if (!is) return []
  const old = was ? stopsSaid(was) : []
  return [
    ...stopsSaid(is)
      .filter((one) => !old.includes(one))
      .map((one) => `On the way ${is.kind === 'back' ? 'home' : 'there'}: ${one}.`),
    ...placesIn(was ?? {})
      .filter((place) => !placesIn(is).includes(place))
      .map((place) => `The stop at ${place} is out.`),
  ]
}
const withoutHour = ({ found }: Planned): string[] =>
  (found.compared?.wants.breaks ?? []).flatMap(({ place, at: known }) => (place !== '' && !known ? [place] : []))
/** A place they chose whose hour could not be reckoned is no part of the plan yet: that is said. */
function notReckoned(was: Planned, is: Planned): string[] {
  const before = withoutHour(was)
  return withoutHour(is).flatMap((place) =>
    before.includes(place)
      ? []
      : [`${place} is noted as your stop, but I couldn’t work out when you would be there, so it has no hour yet.`],
  )
}
/** A stop that has no place yet only makes the way longer, and that is said with it. */
const unnamed = ({ found }: Planned, way: 'there' | 'back', b: PlanBlock): string =>
  found.compared && stopsSaid(b).length === 0 ? stopIn(found.compared.wants, way, b) : ''
const endOf = ({ from, len }: PlanBlock): number => from + len
/** «still get there», where only what is on the way is different. */
function getsThere(was: PlanBlock | undefined, is: PlanBlock): string {
  const isAsBefore = was !== undefined && endOf(was) === endOf(is)
  if (is.kind === 'back') return `are ${isAsBefore ? 'still ' : ''}home at ${clock(endOf(is))}.`
  return `${isAsBefore ? 'still get' : 'are'} there at ${clock(endOf(is))}.`
}
/** When they set off now, and when they are there. */
function goesNow(was: PlanBlock | undefined, is: PlanBlock | undefined, plan: Planned): string[] {
  if (!is) return []
  const [stops, gets] = [stopNews(was, is), getsThere(was, is)]
  if (was && at(was) === at(is)) {
    // The place is given up and the time for it stays: that is said, or they take it for gone.
    const stays = is.kind === 'back' ? '' : unnamed(plan, 'there', is)
    if (stops.length === 0) return []
    return [...stops, stays === '' ? `You ${gets}` : `You leave at ${clock(is.from)} as before${stays}, and ${gets}`]
  }
  const goes =
    is.kind === 'back'
      ? `The way home goes ${whenOf(is.from)} now${unnamed(plan, 'back', is)}, and you`
      : `You leave at ${clock(is.from)} now${unnamed(plan, 'there', is)}, and`
  return [...stops, `${goes} ${gets}`]
}
const breaksThere = ({ found }: Planned) => (found.compared?.wants.breaks ?? []).filter(({ way }) => way === 'there')
/** Time for a stop that had no place yet, and is gone: it makes them leave later, so it is said. */
function unplacedOut(old: Planned, plan: Planned): string[] {
  const its = breaksThere(old).filter(({ place }) => place === '')
  if (its.length === 0 || breaksThere(plan).length > 0) return []
  const all = its.reduce((sum, { len }) => sum + len, 0)
  return [`The ${String(Math.round(all * 60))} minutes for a stop on the way are out.`]
}
function wayNews(old: Planned, plan: Planned): string[] {
  const [homeBefore, back] = [backIn(old.blocks), backIn(plan.blocks)]
  return [
    ...unplacedOut(old, plan),
    ...goesNow(thereIn(old.blocks), thereIn(plan.blocks), plan),
    ...goesNow(homeBefore, back, plan),
    homeBefore && !back ? 'The way home is out.' : '',
  ]
}
const thingsIn = ({ blocks }: Planned) => blocks.filter((b) => b.kind === 'thing')
/** Everything that is another way now than it was, each in a sentence; none where nothing is. */
export function newsOf(was: Planned, is: Planned): string[] {
  const [old, now] = [thingsIn(was), thingsIn(is)]
  const day = (b: PlanBlock) => (is.days.length > 1 ? `${is.days[b.day]?.name ?? ''}, ` : '')
  const changed = now.flatMap((b) => {
    const one = sameOne(old, b)
    if (!one) return [`New is ${b.name}: ${day(b)}${clock(b.from)}.`]
    if (one.day !== b.day || one.from !== b.from) return [`${b.name}: ${day(b)}${clock(b.from)} now.`]
    return one.len === b.len ? [] : [`${b.name} goes until ${clock(b.from + b.len)} now.`]
  })
  const out = old.filter((b) => !sameOne(now, b)).map(({ name }) => `${name} is out.`)
  return [...wayNews(was, is), ...notReckoned(was, is), ...changed, ...out].filter((one) => one !== '')
}
/** What is told to her of them, as it is said to them. */
export const toYou = (says: string): string =>
  says
    .replaceAll(/\bThey\b/gu, 'You')
    .replaceAll(/\bthey\b/gu, 'you')
    .replaceAll(/\btheir\b/gu, 'your')
/** Not more than one can listen to. */
export const shortly = (news: readonly string[], most = 4): string =>
  [...news.slice(0, most), ...(news.length > most ? ['And some smaller things are different.'] : [])].join(' ')
