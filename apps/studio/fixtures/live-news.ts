// What a finished plan says, in words she may speak: when they leave, where they stop, when they are there and home, and what is different
// from the plan before. It is read off the plan that stands there, never off what somebody meant to do with it. Pure.
import type { PlanBlock, Planned, Wants } from './live-ask.ts'
import { clock } from './live-week-rules.ts'

/** From this hour on it is the next day, and no longer the night. */
const MORNING = 30
/** «at 3:00 in the night», «the next day at 10:00». */
export function whenOf(hour: number): string {
  if (hour >= MORNING) return `the next day at ${clock(hour)}`
  return `at ${clock(hour)}${hour >= 24 ? ' in the night' : ''}`
}
const stopIn = ({ breaks }: Wants, way: 'there' | 'back'): string => {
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
    return `You are home ${whenOf(gets)}${wants ? stopIn(wants, 'back') : ''}.`
  }
  if (wants?.nights === 'one') return 'You stay the night. When you go home isn’t planned yet.'
  return wants ? 'The way home isn’t planned yet.' : ''
}
/** When they leave, when they are there, and when they are home: as it stands in the plan. */
export function waySaid({ blocks, found }: Pick<Planned, 'blocks' | 'found'>): string {
  const wants = found.compared?.wants
  const there = thereIn(blocks)
  if (!there) return ''
  const stop = wants ? stopIn(wants, 'there') : ''
  return `You leave at ${clock(there.from)}${stop}, and are there at ${clock(there.from + there.len)}. ${homeSaid(blocks, wants)}`.trim()
}

const isWay = ({ kind }: PlanBlock): boolean => kind === 'there' || kind === 'back'
const at = (b: PlanBlock) => `${String(b.day)} ${String(b.from)} ${String(b.len)}`
const sameOne = (all: Blocks, b: PlanBlock) =>
  all.find((o) => o.id === b.id && o.kind === b.kind) ?? all.find((o) => o.name === b.name && !isWay(o))
function wayNews(was: Blocks, is: Blocks): string[] {
  const [before, there, homeBefore, back] = [thereIn(was), thereIn(is), backIn(was), backIn(is)]
  return [
    there && (!before || at(before) !== at(there))
      ? `You leave at ${clock(there.from)} now, and are there at ${clock(there.from + there.len)}.`
      : '',
    back && (!homeBefore || at(homeBefore) !== at(back))
      ? `The way home goes ${whenOf(back.from)} now, and you are home at ${clock(back.from + back.len)}.`
      : '',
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
  return [...wayNews(was.blocks, is.blocks), ...changed, ...out].filter((one) => one !== '')
}
/** Not more than one can listen to. */
export const shortly = (news: readonly string[], most = 4): string =>
  [...news.slice(0, most), ...(news.length > most ? ['And some smaller things are different.'] : [])].join(' ')
