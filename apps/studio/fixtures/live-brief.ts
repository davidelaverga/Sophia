// What she understood of a day away before she plans it (live/brief.mjs), and which one or two things she still has to ask because they
// would change it: when they have to be there, whether they stay the night. What stays open is not made up, and stands beside the plan as
// what it is. Pure.
import type { Break, Fixed, Missing, Wants } from './live-ask.ts'
import { clock } from './live-week-rules.ts'

export const EVENING = 17
const hourOf = ({ from, usual }: Fixed): number => from ?? usual
/** It ends late enough that they could stay. */
const isLate = ({ things, arriveBy, homeFrom }: Wants): boolean =>
  Math.max(arriveBy ?? 0, homeFrom ?? 0, ...things.map(hourOf)) >= EVENING
const hasNoHours = ({ things, arriveBy, leave, backBy, homeFrom }: Wants): boolean =>
  [arriveBy, leave, backBy, homeFrom, ...things.map(({ from }) => from)].every((one) => one === null)
/** What would change the plan and isn't known: at most two at a time, each asked once, and none who leaves all of it to her. */
export function opens(wants: Wants, asked: readonly Missing[] = []): Missing[] {
  if (wants.free) return []
  const { size, things, arriveBy, nights, homeFrom, backBy } = wants
  const all: readonly (readonly [Missing, boolean])[] = [
    ['what', size === 'unknown'],
    ['hour', size === 'only' && arriveBy === null && !things.some(({ from }) => from !== null)],
    ['night', size !== 'day' && nights === 'unknown' && homeFrom === null && backBy === null && isLate(wants)],
    ['times', size !== 'only' && hasNoHours(wants)],
  ]
  return all.flatMap(([what, isOpen]) => (isOpen && !asked.includes(what) ? [what] : [])).slice(0, 2)
}

/** Each as it is told to whoever decides what the answer means, and as she asks it. */
const QUESTION: Readonly<Record<Missing, { about: string; asks: string }>> = {
  where: {
    about: 'where they want to go, or what kind of place',
    asks: 'where would you like to go, or shall I choose',
  },
  when: { about: 'when it should be', asks: 'when should it be' },
  from: {
    about: 'where they set off from, and how they want to travel',
    asks: 'where do you set off from, and by car or by train',
  },
  what: { about: 'what they go there for, or what they like to do there', asks: 'what would you like to do there' },
  hour: { about: 'when they have to be there', asks: 'when do you have to be there' },
  night: {
    about: 'whether they go home that night or stay over, and when they go home',
    asks: 'do you drive home that night, or stay over',
  },
  times: {
    about: 'when they want to set off, and be home again',
    asks: 'from when until when do you have time',
  },
}
export const aboutOf = (some: readonly Missing[]): string => some.map((one) => QUESTION[one].about).join('; and ')
/** Both in one sentence: «When do you have to be there, and do you drive home that night, or stay over?» */
export function asksOf(some: readonly Missing[], by?: Wants['by']): string {
  const all = some.map((one) => QUESTION[one].asks).join(', and ')
  const said = by === 'train' ? all.replace('drive home', 'go home') : all
  return said === '' ? '' : `${said.charAt(0).toUpperCase()}${said.slice(1)}?`
}

/* ── What she understood, for them to see and to put right ── */
const minutes = (hours: number): string => {
  const all = Math.round(hours * 60)
  if (all < 60) return `${String(all)}-minute`
  return all % 60 === 0 ? `${String(all / 60)}-hour` : `${(all / 60).toFixed(1)}-hour`
}
const breakOf = ({ len, way, name }: Break): string => {
  const what = /^(?:break|stop|pause)$/iu.test(name) ? 'stop' : `stop (${name.toLowerCase()})`
  return `a ${minutes(len)} ${what} on the way ${way === 'back' ? 'home' : 'there'}`
}
const hasWords = (one: string): boolean => one !== ''
function homeOf(wants: Wants): string[] {
  const { nights, homeFrom, backBy } = wants
  const isNight = nights === 'one'
  return [
    isNight ? 'you stay the night' : '',
    nights === 'none' && isLate(wants) ? 'home the same night' : '',
    homeFrom === null ? '' : `back from ${clock(homeFrom)}${isNight ? ' the next day' : ''}`,
    backBy === null || isNight ? '' : `home by ${clock(backBy)}`,
  ]
}
export function understood(wants: Wants): string[] {
  const { size, what, things, arriveBy, leave, isExact, breaks, limit, wishes } = wants
  const at = things.flatMap(({ name, from }) => (from === null ? [] : [`${name} at ${clock(from)}`]))
  return [
    ...(at.length > 0 ? at : [what]),
    size === 'only' ? 'nothing else planned' : '',
    leave === null ? '' : `leave ${isExact ? 'at' : 'from'} ${clock(leave)}`,
    arriveBy === null ? '' : `there by ${clock(arriveBy)}`,
    ...breaks.map(breakOf),
    limit === null ? '' : `at most ${String(Math.round(limit * 60))} minutes away`,
    ...homeOf(wants),
    ...wishes,
  ].filter(hasWords)
}
/** What nobody has said, and the plan leaves open. */
export function leftOpen({ size, nights, homeFrom, backBy, things, arriveBy }: Wants): string[] {
  const isNight = size === 'only' && homeFrom === null && backBy === null
  const [first] = things
  return [
    isNight && nights === 'unknown' ? 'when you go home' : '',
    isNight && nights === 'one' ? 'when you go home the next day' : '',
    size === 'only' && first?.from === null && arriveBy === null
      ? `the hour: ${clock(first.usual)} is only my guess`
      : '',
  ].filter((one) => one !== '')
}
const bones = ({ size, arriveBy, leave, isExact, nights, homeFrom, backBy, breaks, things, by, limit }: Wants) =>
  JSON.stringify([
    [size, arriveBy, leave, isExact, nights, homeFrom, backBy, by, limit],
    breaks.map(({ len, way }) => [len, way]),
    things.map(({ from, len }) => [from, len]),
  ])
/** Whether something of it is different, apart from how it is called. */
export const isSameBrief = (a: Wants, b: Wants): boolean => bones(a) === bones(b)
