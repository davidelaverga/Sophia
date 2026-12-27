// The days a calendar goes over. Today is always among them, for "tomorrow" is a day like any other; the week they mean is only the part
// of them that is seen first, and that what may be on any day finds room in. Pure.
import type { Found } from './live-ask.ts'
import type { Span } from './live-week-rules.ts'

type Days = Found['days']
const DAY = 86_400_000
/** So many weeks can be told of without turning to others. */
const WEEKS = 5
/** Further than this they are looking at another time altogether. */
const FAR = 60
const noon = (date: string) => Date.parse(`${date}T12:00:00Z`)
const later = (date: string, days: number) => new Date(noon(date) + days * DAY).toISOString().slice(0, 10)
/** Monday is 0. */
export const weekday = (date: string): number => (new Date(noon(date)).getUTCDay() + 6) % 7
export const apart = (from: string, to: string): number => Math.round((noon(to) - noon(from)) / DAY)
/** The day it is where they are. */
export const dateOf = (now = new Date()): string => now.toLocaleDateString('en-CA')

/** How late it is there. The page's own light may be another hour's (`map=at-11`), and what stands in a calendar is not. */
export const hourOf = (now = new Date()): number =>
  ((((now.getTime() / 60_000 - now.getTimezoneOffset()) % 1440) + 1440) % 1440) / 60

/** «Monday 28», for each. */
export const daysFrom = (start: string, many: number): Days =>
  Array.from({ length: many }, (_, i) => {
    const date = later(start, i)
    const name = new Date(noon(date)).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })
    return { date, name: `${name} ${String(Number(date.slice(8)))}` }
  })
/** To a Sunday, some weeks on. */
const until = (first: string, least: number): number => {
  const many = Math.max(least, WEEKS * 7)
  return many + ((7 - ((weekday(first) + many) % 7)) % 7)
}
export interface Around {
  days: Days
  week: Span
}
/** From the Monday of this week, or from today at the weekend, when most speak of the week that comes. */
export function daysAround(today: string, start: string, many: number): Around {
  const own = weekday(today) > 4 ? today : later(today, -weekday(today))
  const first = start < own || apart(own, start) > FAR ? start : own
  const from = apart(first, start)
  return { days: daysFrom(first, until(first, from + many)), week: { from, to: from + many - 1 } }
}
/** The week that day is in, from Monday on, or from today where that is later. */
export function weekOfDay(today: string, date: string): Around {
  const monday = later(date, -weekday(date))
  const start = monday < today && today <= date ? today : monday
  return daysAround(today, start, apart(start, later(monday, 6)) + 1)
}
/** It is another week they mean: the days stay the same ones, and go on as far as that. */
export function weekAt(days: Days, start: string, many: number): Around | null {
  const first = days[0]?.date ?? start
  const from = apart(first, start)
  if (from < 0 || from > 365) return null
  const least = until(first, from + many)
  return { days: least > days.length ? daysFrom(first, least) : days, week: { from, to: from + many - 1 } }
}
/** What is seen of them first: that week, and today with it where it is just before. */
export function firstSeen({ from, to }: Span, today: number): Span {
  const isNear = to - from === 6 && today < from && from - today <= 2
  return { from: isNear ? today : from, to }
}
