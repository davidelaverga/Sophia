// What stands in somebody's Google Calendar as their week has it, and a plan as Google takes it. Only what is needed is read (a name and its
// hours), and what is Google's is theirs: here it is only looked at. Pure.
import type { Entry, PlanBlock, Planned } from './live-ask.ts'
import { legsOf } from './live-legs.ts'
import { entryOf } from './live-week-rules.ts'

/** As much of an event as is asked for. */
export interface GEvent {
  id: string
  status?: string
  summary?: string
  start?: { date?: string; dateTime?: string }
  end?: { date?: string; dateTime?: string }
  htmlLink?: string
  recurringEventId?: string
  eventType?: string
  attendees?: readonly { self?: boolean; responseStatus?: string }[]
}
export const FIELDS =
  'nextPageToken,items(id,status,summary,start,end,htmlLink,recurringEventId,eventType,attendees(self,responseStatus))'

const DAY = 86_400_000
/** The day and the hour a moment has where they are. */
export function localOf(when: string): { date: string; hour: number } {
  const at = new Date(when)
  const is = new Date(at.getTime() - at.getTimezoneOffset() * 60_000)
  return { date: is.toISOString().slice(0, 10), hour: is.getUTCHours() + is.getUTCMinutes() / 60 }
}
const daysTo = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY)
const isTheirs = ({ status, eventType, attendees }: GEvent): boolean =>
  status !== 'cancelled' &&
  eventType !== 'workingLocation' &&
  !(attendees ?? []).some(({ self, responseStatus }) => self === true && responseStatus === 'declined')

interface When {
  day: number
  from: number | null
  len: number
}
/** On which of the days it is, and from when until when; a whole day has no hour, and so has what goes on for longer than one. */
function whensOf({ start, end }: GEvent, dates: readonly string[]): When[] {
  const wholeDays = (first: string, last: string): When[] =>
    dates.flatMap((date, day) => (date >= first && date <= last ? [{ day, from: null, len: 24 }] : []))
  if (start?.date) {
    // The day it ends on is no longer one of them.
    const last = localOf(`${end?.date ?? start.date}T12:00:00`).date
    const before = new Date(Date.parse(`${last}T12:00:00Z`) - DAY).toISOString().slice(0, 10)
    return wholeDays(start.date, before < start.date ? start.date : before)
  }
  if (!start?.dateTime || !end?.dateTime) return []
  const [from, to] = [localOf(start.dateTime), localOf(end.dateTime)]
  const len = daysTo(from.date, to.date) * 24 + to.hour - from.hour
  if (len >= 24) return wholeDays(from.date, to.date)
  const day = dates.indexOf(from.date)
  return day === -1 ? [] : [{ day, from: from.hour, len: Math.max(0.25, len) }]
}
/** The same one has the same id each time it is read. */
const idOf = (key: string): string => {
  let sum = 7
  for (const sign of key) sum = (sum * 31 + (sign.codePointAt(0) ?? 0)) % 2_147_483_647
  return `g${String(sum)}`
}
/** Each as an entry of their week; what repeats at the same hour is one, on several days. */
export function entriesFrom(
  events: readonly GEvent[],
  days: Planned['days'],
  isOurs: (id: string) => boolean = () => false,
): Entry[] {
  const dates = days.map(({ date }) => date)
  const all = events.filter((one) => isTheirs(one) && !isOurs(one.id))
  const each = all.flatMap((one) => whensOf(one, dates).map((when) => ({ one, when })))
  const same = Map.groupBy(each, ({ one, when }) =>
    [one.recurringEventId ?? one.id, one.summary ?? '', when.from, when.len].join('|'),
  )
  return [...same].flatMap(([key, some]) => {
    const [first] = some
    if (!first) return []
    const { one, when } = first
    return [
      {
        id: idOf(key),
        name: (one.summary ?? '').trim().slice(0, 60) || 'Busy',
        kind: when.from === null ? 'day' : 'set',
        look: 'own',
        days: [...new Set(some.map((it) => it.when.day))].toSorted((a, b) => a - b),
        from: when.from,
        len: when.len,
        lenSaid: true,
        times: 1,
        earliest: null,
        latest: null,
        where: '',
        home: '',
        by: 'none',
        told: true,
        // Two of theirs may well be at the same time: that is not for her to settle.
        anyway: true,
        took: '',
        google: one.htmlLink ?? '',
      } satisfies Entry,
    ]
  })
}
export const isGoogles = ({ google }: Entry): boolean => google !== undefined

/* ── The other way ── */
const HEX = /[^0-9a-f]/gu
/** An id Google takes, always the same for the same part: put there again it is that event, and no second one. */
export const eventId = (plan: string, part: string): string =>
  `sophia${plan.replaceAll(HEX, '')}${Array.from(part, (sign) => (sign.codePointAt(0) ?? 0).toString(16).padStart(2, '0')).join('')}`
/** «2027-01-02T12:45:00», at the hour the clock shows there; an evening may go on into the next day. */
function moment(date: string, hour: number): string {
  const all = Math.round(hour * 60)
  return new Date(Date.parse(`${date}T00:00:00Z`) + all * 60_000).toISOString().slice(0, 19)
}
export interface GInsert {
  id: string
  summary: string
  description?: string
  start: { dateTime: string; timeZone: string } | { date: string }
  end: { dateTime: string; timeZone: string } | { date: string }
}
/** Which part it is, whichever id a new plan gives it; a stop on the way is one of its own, between two drives. */
function partsOf(blocks: readonly PlanBlock[]): { part: string; b: PlanBlock }[] {
  const many = new Map<string, number>()
  const partOf = (b: PlanBlock): string => {
    if (b.kind === 'thing') return b.id
    const key = `${b.id.split('-')[0] ?? ''}${b.kind}`
    many.set(key, (many.get(key) ?? 0) + 1)
    return b.id.includes('-') ? b.id : `${b.kind}${String(many.get(key))}`
  }
  return blocks.flatMap((whole) => {
    const part = partOf(whole)
    return legsOf(whole).map(({ leg, b }) => ({ part: leg === '' ? part : `${part}-${leg}`, b }))
  })
}
/** What would go there: everything with a time but what is free, and nothing that is Google's already. */
export function eventsOf(plan: Planned, key: string, timeZone: string, isOut: (id: string) => boolean): GInsert[] {
  const its = plan.blocks.filter((b) => b.kind !== 'free' && !isOut(b.id))
  return partsOf(its).flatMap(({ part, b }): GInsert[] => {
    const date = plan.days[b.day]?.date
    if (date === undefined) return []
    const id = eventId(key, part)
    const more = [
      b.state === 'simulated' ? 'This time is simulated: check the real timetable.' : '',
      b.state === 'unsure' ? 'The opening hours are not checked.' : '',
      b.note,
      b.source,
    ].filter((one) => one !== '')
    const words = { id, summary: b.name, ...(more.length > 0 && { description: more.join('\n') }) }
    if (b.allDay === true) return [{ ...words, start: { date }, end: { date: moment(date, 24).slice(0, 10) } }]
    return [
      {
        ...words,
        start: { dateTime: moment(date, b.from), timeZone },
        end: { dateTime: moment(date, b.from + b.len), timeZone },
      },
    ]
  })
}
/** «Drive to Ancona: Sat 2 Jan, 12:45 to 18:30», for them to see what would go there. */
export function eventSaid({ summary, start, end }: GInsert): string {
  const date = dateOf({ start })
  const day = new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
  const hours =
    'dateTime' in start && 'dateTime' in end
      ? `, ${start.dateTime.slice(11, 16)} to ${end.dateTime.slice(11, 16)}`
      : ', all day'
  return `${summary}: ${day.replace(',', '')}${hours}`
}
const isAt = (put: GInsert['start'], now: GEvent['start']): boolean =>
  'date' in put
    ? now?.date === put.date
    : now?.dateTime !== undefined && new Date(now.dateTime).getTime() === new Date(put.dateTime).getTime()
/** They have moved it in Google itself since it was put there. */
export const isMovedThere = ({ start, end }: GInsert, now: GEvent): boolean =>
  !isAt(start, now.start) || !isAt(end, now.end)
/** Read again after it was put there: it has that name and those hours, and nothing less counts as being in. */
export const standsAsPut = (put: GInsert, now: GEvent | undefined): boolean =>
  now !== undefined && now.status !== 'cancelled' && now.summary === put.summary && !isMovedThere(put, now)
/** The day it begins on, as it was put there. */
export const dateOf = ({ start }: Pick<GInsert, 'start'>): string =>
  'date' in start ? start.date : start.dateTime.slice(0, 10)
/** Which parts of a week are Google's. */
export const outOf =
  (entries: readonly Entry[]) =>
  (id: string): boolean =>
    entries.some((e) => e.id === entryOf(id) && isGoogles(e))
