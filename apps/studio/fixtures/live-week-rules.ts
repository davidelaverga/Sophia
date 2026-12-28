// Where everything in a week goes, without a model: what has its time stands there, a way out and back stays with what it is for, and what
// only has to happen finds room round it, well spread. What finds none is not put anywhere: it is said, with why, and with the nearest place
// it could have. Pure.
import type { AllDay, Entry, Leg, Part, Put, Room, WeekIs, WeekState } from './live-ask.ts'

export const clock = (hour: number): string => {
  const all = Math.round(hour * 60)
  // What goes on after midnight still belongs to the evening before: 25 is one o'clock.
  return `${String(Math.floor(all / 60) % 24)}:${String(all % 60).padStart(2, '0')}`
}
export const EMPTY: WeekState = { entries: [], put: {}, out: [] }

/** The entry a part of the calendar belongs to: «e2-1», «e4-there», «e1-0~2». */
export const entryOf = (id: string): string => id.split('-')[0] ?? id
export const bare = (id: string): string => id.split('~')[0] ?? id
/** What takes that long has room for something shorter in it, as a working day has for a meeting. */
const LONG = 4
const DAY = { from: 7, to: 24 }
/** So late an evening may go on. */
export const NIGHT = 30
/** Between two things that have nothing to do with each other. */
const BREATH = 0.5
const STEP = 0.25

const end = ({ from, len }: Pick<Part, 'from' | 'len'>) => from + len
/** Counted through from the first day, for an evening may go on into the next. */
const begins = ({ day, from }: Pick<Part, 'day' | 'from'>) => day * 24 + from
const ends = ({ len, ...p }: Pick<Part, 'day' | 'from' | 'len'>) => begins(p) + len
type Time = Pick<Part, 'day' | 'from' | 'len'>
const over = (a: Time, b: Time): boolean => begins(a) < ends(b) && begins(b) < ends(a)
const within = (a: Part, b: Part): boolean =>
  b.len >= LONG && begins(a) >= begins(b) && ends(a) <= ends(b) && a.len < b.len
/** The same time, and neither has room for the other. */
const clash = (a: Part, b: Part): boolean => over(a, b) && !within(a, b) && !within(b, a)
const part = (e: Entry, id: string, at: Put, is: Part['is']): Part => ({ id, entry: e.id, ...at, is })

/** What a part of a day away is in the trip itself: «e2-there», «e2-t1». */
export const legOf = ({ id: entry, planned = [] }: Entry, id: string): Leg | null =>
  planned.find((leg) => `${entry}-${leg.id}` === bare(id)) ?? null

/* ── What has its time ── */
/** Each day of it, and where it was put by itself. */
function setParts(e: Entry, { put, out }: WeekState): Part[] {
  const { from } = e
  return e.days.flatMap((day) => {
    const id = `${e.id}-${String(day)}`
    if (out.includes(id)) return []
    const at = put[id] ?? (from === null ? null : { day, from, len: e.len })
    return at ? [part(e, id, at, 'set')] : []
  })
}
/** Once it is planned, every part of the trip stands at the hour it has there, also on the next day; before that nobody makes a way up. */
export function group(e: Entry, main: Put): Part[] {
  if (!e.planned) return [part(e, `${e.id}-main`, main, 'outing')]
  return e.planned.map(({ id, is, from, len }) => {
    // The night belongs to the evening before, and what comes after it to its own day.
    const later = from < 0 || from >= NIGHT ? Math.floor(from / 24) : 0
    return part(e, `${e.id}-${id}`, { day: main.day + later, from: from - later * 24, len }, is)
  })
}
const inDay = (parts: readonly Part[], last = DAY.to): boolean =>
  parts.every((p) => (p.is === 'set' ? p.from >= 0 && end(p) <= NIGHT : p.from >= 5 && end(p) <= last))
const isFree = (its: readonly Part[], taken: readonly Part[]): boolean =>
  !its.some((p) => taken.some((t) => over(p, t)))

/** Nobody has dinner in the morning: where no hour was said yet, it is the one such a thing usually has. */
const USUAL: readonly (readonly [RegExp, number])[] = [
  [/\b(?:dinner|supper)\b/iu, 19],
  [/\b(?:party|concert|opera|theatre|theater|new year.?s eve|evening|night)\b/iu, 20],
  [/\blunch\b/iu, 12.5],
  [/\b(?:breakfast|brunch)\b/iu, 9.5],
]
const usualFor = ({ name }: Entry): number | null => USUAL.find(([is]) => is.test(name))?.[1] ?? null
/** From the best hour on to those further from it. An hour that was said is that hour. */
function hoursFor(e: Entry): number[] {
  if (e.from !== null) return [e.from]
  const best = usualFor(e) ?? 9.5
  const all = [best, ...Array.from({ length: 73 }, (_, i) => 5 + i * STEP)]
  return all.toSorted((a, b) => Math.abs(a - best) - Math.abs(b - best))
}
/** An outing goes where the day leaves it whole; nearest to the hour that was said, or in the morning. */
function outing(e: Entry, { put }: WeekState, taken: readonly Part[], days: Days): Part[] | null {
  // As it is planned it stands here as well: it isn't moved, and never left out.
  if (e.planned) return group(e, { day: e.days[0] ?? days.first, from: 0, len: e.len })
  const fixed = put[`${e.id}-main`]
  if (fixed) return group(e, fixed)
  const on = (e.days.length > 0 ? e.days : days.all).filter((day) => day >= days.first)
  const tries = hoursFor(e)
  // Who goes out in the evening may be home in the night.
  const last = (e.from ?? usualFor(e) ?? 0) >= 17 ? NIGHT : DAY.to
  for (const day of on)
    for (const from of tries) {
      const parts = group(e, { day, from, len: e.len })
      if (inDay(parts, last) && isFree(parts, taken)) return parts
    }
  return null
}

/* ── What has to find room ── */
interface Days {
  /** Those of the week they mean: what may be on any day finds room there. */
  all: readonly number[]
  /** Nothing new goes on a day that is over, nor before that hour today. */
  first: number
  hour: number
}
const hoursOf = (e: Entry) => ({ from: e.earliest ?? DAY.from, to: e.latest ?? 22.5 })
const liked = (e: Entry): number => e.from ?? e.earliest ?? (e.latest === null ? (usualFor(e) ?? 10) : e.latest - e.len)
/** With a break before and after, except where it was said that it may begin or end just then. */
function hasRoom(e: Entry, at: Put, taken: readonly Part[], breath = BREATH): boolean {
  const before = at.from === e.earliest ? 0 : breath
  const after = end(at) === e.latest ? 0 : breath
  return !taken.some((t) => begins(t) < ends(at) + after && ends(t) + before > begins(at))
}
function bestOn(
  e: Entry,
  day: number,
  taken: readonly Part[],
  { first: today, hour }: Days,
  { hours = hoursOf(e), breath = BREATH } = {},
): Put | null {
  const steps = Math.floor((hours.to - e.len - hours.from) / STEP) + 1
  const [first] = Array.from({ length: Math.max(0, steps) }, (_, i) => ({
    day,
    from: hours.from + i * STEP,
    len: e.len,
  }))
    .filter((at) => (day > today || at.from >= hour) && hasRoom(e, at, taken, breath))
    .toSorted((a, b) => Math.abs(a.from - liked(e)) - Math.abs(b.from - liked(e)))
  return first ?? null
}
/** Every way to take so many of them. */
function some<T>(all: readonly T[], many: number): T[][] {
  if (many === 0) return [[]]
  return all.flatMap((one, i) => some(all.slice(i + 1), many - 1).map((rest) => [one, ...rest]))
}
/** Well spread, where it stood before, and not all on the same evening. */
function worth(e: Entry, chosen: readonly Put[], taken: readonly Part[], was: readonly Part[]): number {
  const gaps = chosen.slice(1).map((p, i) => p.day - (chosen[i]?.day ?? 0))
  const spread = gaps.length > 0 ? 2 * Math.min(...gaps) + 0.2 * ((chosen.at(-1)?.day ?? 0) - (chosen[0]?.day ?? 0)) : 0
  const each = chosen.map(({ day, from }) => {
    const on = taken.filter((t) => t.day === day)
    const isAsBefore = was.some((w) => w.day === day && w.from === from)
    return (
      (isAsBefore ? 5 : 0) -
      Math.abs(from - liked(e)) * 0.3 -
      on.filter(({ is }) => is === 'room').length * 0.5 -
      (on.some(({ is }) => is === 'outing') ? 7 : 0) +
      // An evening out is best before a day off.
      (e.look === 'eat' && from >= 18 && (day === 4 || day === 5) ? 0.4 : 0)
    )
  })
  return spread + each.reduce((a, b) => a + b, 0)
}
interface Found {
  parts: Part[]
  /** So many of them have no room. */
  left: number
}
function finds(e: Entry, week: WeekState, taken: readonly Part[], was: readonly Part[], days: Days): Found {
  const isMine = (id: string) => entryOf(id) === e.id
  const fixed = Object.entries(week.put).filter(([id]) => isMine(id) && !week.out.includes(id))
  const mine = fixed.map(([id, at]) => part(e, id, at, 'room'))
  const many = Math.max(0, e.times - week.out.filter(isMine).length - mine.length)
  const mayBe = (e.days.length > 0 ? e.days : days.all).filter(
    (day) => day >= days.first && !mine.some((p) => p.day === day),
  )
  // Where one stood that was put elsewhere, or taken out, nothing has to be again.
  const stood = was.filter(({ id }) => !(id in week.put) && !week.out.includes(id))
  const places = mayBe.flatMap((day) => bestOn(e, day, taken, days) ?? [])
  const chosen =
    some(places, Math.min(many, places.length))
      .map((is) => ({ is, worth: worth(e, is, taken, stood) }))
      .toSorted((a, b) => b.worth - a.worth)[0]?.is ?? []
  // One that stood there before is still the same one.
  const used = new Set(mine.map(({ id }) => id))
  const old = was.filter(({ id }) => isMine(id) && !used.has(id) && !week.out.includes(id))
  const ids = chosen.map((at) => {
    const is = old.find((w) => w.day === at.day && !used.has(w.id))?.id ?? null
    if (is) used.add(is)
    return is
  })
  let next = 0
  const parts = chosen.map((at, i) => {
    let id = ids[i] ?? old.find((w) => !used.has(w.id))?.id
    while (id === undefined || (ids[i] === null && used.has(id)) || week.out.includes(id)) {
      id = `${e.id}-${String(next)}`
      next += 1
    }
    used.add(id)
    return part(e, id, at, 'room')
  })
  return { parts: [...mine, ...parts], left: many - chosen.length }
}
/** The nearest there is, where nothing goes as they wanted it: closer together than one likes, or else at another hour. */
function offerFor(e: Entry, taken: readonly Part[], mine: readonly Part[], days: Days): Room['offer'] {
  const others = days.all.filter((day) => day >= days.first && !mine.some((p) => p.day === day))
  const may = others.filter((day) => e.days.length === 0 || e.days.includes(day))
  const tight = may.flatMap((day) => bestOn(e, day, taken, days, { breath: 0 }) ?? [])[0]
  if (tight) return { ...tight, isTight: true }
  const [near] = others
    .flatMap((day) => bestOn(e, day, taken, days, { hours: { from: DAY.from, to: 22.5 } }) ?? [])
    .toSorted((a, b) => Math.abs(a.from - liked(e)) - Math.abs(b.from - liked(e)))
  return near ? { ...near, isTight: false } : null
}

/* ── All of it ── */
/** What is long makes room for what is in it, and goes on after: a meeting within a working day. What is short stands beside the other, and so
 *  does whatever is during a drive, which nobody leaves for it. */
function cut(all: readonly Part[]): Part[] {
  return all.flatMap((p) => {
    if (p.is === 'there' || p.is === 'back') return [p]
    const its = all.filter((o) => p.len >= LONG && o.len < LONG && over(o, p))
    if (its.length === 0) return [p]
    let from = p.from
    const pieces: Part[] = []
    for (const o of its.toSorted((a, b) => begins(a) - begins(b))) {
      const at = begins(o) - p.day * 24
      if (at - from >= STEP) pieces.push({ ...p, from, len: at - from })
      from = Math.max(from, at + o.len)
    }
    if (end(p) - from >= STEP) pieces.push({ ...p, from, len: end(p) - from })
    return pieces.map((piece, i) => (i === 0 ? piece : { ...piece, id: `${p.id}~${String(i + 1)}` }))
  })
}
const room = (e: Entry, is: Partial<Room> & Pick<Room, 'why'>): Room => ({
  entry: e.id,
  many: 1,
  with: null,
  at: null,
  offer: null,
  ...is,
})
/** What is in their own calendar is there; then what was put somewhere by itself, and then the longest: the shorter one is what has to be asked about. */
function setsIn(week: WeekState): Omit<WeekIs, 'allDay'> {
  const set = week.entries.filter(({ kind }) => kind === 'set')
  const parts: Part[] = []
  const open: Room[] = []
  const all = set
    .flatMap((e) => setParts(e, week).map((p) => ({ e, p, isPut: p.id in week.put })))
    .toSorted(
      (a, b) =>
        Number(b.e.google !== undefined) - Number(a.e.google !== undefined) ||
        Number(b.isPut) - Number(a.isPut) ||
        b.p.len - a.p.len,
    )
  for (const { e, p, isPut } of all) {
    const other = e.anyway || isPut ? undefined : parts.find((t) => clash(p, t))
    if (other) open.push(room(e, { why: 'clash', with: other, at: p }))
    else parts.push(p)
  }
  for (const e of set) {
    const missing = e.from === null ? e.days.filter((day) => !(`${e.id}-${String(day)}` in week.put)) : []
    if (missing.length > 0 || e.days.length === 0)
      open.push(room(e, { why: 'hour', many: Math.max(1, missing.length), day: missing[0] }))
  }
  return { parts, open }
}
/** What is on a day and has no hour: a holiday, a birthday, something that is closed. */
const allDays = ({ entries, out }: WeekState): AllDay[] =>
  entries
    .filter(({ kind }) => kind === 'day')
    .flatMap((e) => e.days.map((day) => ({ id: `${e.id}-${String(day)}`, entry: e.id, day })))
    .filter(({ id }) => !out.includes(id))
export interface When {
  /** The week they mean, among all the days there are. */
  week: Span
  /** Which of them is today, and how late it is. */
  today?: number
  hour?: number
}
export interface Span {
  from: number
  to: number
}
/** The days away, each whole, after what has its time; one that is planned stands there even where something else is, and that is asked. */
function outingsIn(week: WeekState, sets: readonly Part[], days: Days): { parts: readonly Part[]; open: Room[] } {
  let parts = sets
  const open: Room[] = []
  for (const e of week.entries.filter(({ kind }) => kind === 'outing')) {
    const its = outing(e, week, parts, days)
    if (!its) {
      open.push(room(e, { why: 'room' }))
      continue
    }
    const isFine = e.anyway || `${e.id}-main` in week.put
    const other = isFine ? undefined : parts.find((t) => its.some((p) => over(p, t)))
    if (other) open.push(room(e, { why: 'both', with: other, at: its.find(({ is }) => is === 'outing') ?? null }))
    parts = [...parts, ...its]
  }
  return { parts, open }
}
/** Everything where it belongs, and what is not in the week yet. */
export function laid(week: WeekState, when: When, was: readonly Part[] = []): WeekIs {
  const { from, to } = when.week
  const days: Days = {
    all: Array.from({ length: to - from + 1 }, (_, i) => from + i),
    first: when.today ?? 0,
    hour: when.hour ?? 0,
  }
  const sets = setsIn(week)
  const away = outingsIn(week, sets.parts, days)
  let taken = away.parts
  const open: Room[] = [...sets.open, ...away.open]
  // Their own hours are kept first, and who has the least to choose from comes before the others.
  const isPut = (e: Entry) => Object.keys(week.put).some((id) => entryOf(id) === e.id)
  const flexible = week.entries.filter(({ kind }) => kind === 'flexible')
  const loose = flexible.filter((e) => e.told || isPut(e))
  // What was only named waits until they say more of it, or leave it to her.
  open.push(...flexible.filter((e) => !loose.includes(e)).map((e) => room(e, { why: 'named', many: e.times })))
  const put = Object.entries(week.put).flatMap(([id, at]) => {
    const e = loose.find((one) => one.id === entryOf(id))
    return e && !week.out.includes(id) ? [part(e, id, at, 'room')] : []
  })
  taken = [...taken, ...put]
  const choices = (e: Entry) => days.all.filter((day) => bestOn(e, day, taken, days)).length - e.times
  for (const e of loose.toSorted((a, b) => choices(a) - choices(b))) {
    const others = taken.filter((t) => t.entry !== e.id)
    const { parts, left } = finds(e, week, others, was, days)
    taken = [...others, ...parts]
    if (left > 0) open.push(room(e, { why: 'room', many: left, offer: offerFor(e, taken, parts, days) }))
  }
  return { parts: cut(taken).toSorted((a, b) => a.day - b.day || a.from - b.from), open, allDay: allDays(week) }
}
/** What is at the same time stands beside each other, and not on one another: which place each has, and of how many. */
export function beside(all: readonly (Time & { id: string })[]): Map<string, { at: number; of: number }> {
  const places = new Map<string, { at: number; of: number }>()
  let its: string[] = []
  let until: number[] = []
  const closes = () => {
    for (const id of its) places.set(id, { at: places.get(id)?.at ?? 0, of: until.length })
    its = []
    until = []
  }
  for (const p of all.toSorted((a, b) => begins(a) - begins(b) || b.len - a.len)) {
    if (until.every((one) => one <= begins(p))) closes()
    const free = until.findIndex((one) => one <= begins(p))
    const at = free === -1 ? until.length : free
    until[at] = ends(p)
    places.set(p.id, { at, of: 1 })
    its.push(p.id)
  }
  closes()
  return places
}

/** What has no hour is only on another day. */
const onDay = (e: Entry, id: string, day: number): Entry => ({
  ...e,
  days: [...new Set(e.days.map((one) => (`${e.id}-${String(one)}` === id ? day : one)))].toSorted((a, b) => a - b),
})
interface At {
  now: Entry
  parts: readonly Part[]
  put: WeekState['put']
}
/** Whichever part of a planned day goes to another one, all of it does; another hour is the trip's own to change (live-trip.ts). */
function wholeAt(e: Entry, { parts }: WeekIs, id: string, { day }: Put): At {
  const first = (e.days[0] ?? 0) + day - (parts.find((p) => p.id === id)?.day ?? day)
  return { now: { ...e, days: [first] }, parts: group(e, { day: first, from: 0, len: 0 }), put: {} }
}
/** That one by itself, at a quarter of an hour. */
function aloneAt(e: Entry, id: string, { day, from, len }: Put): At | null {
  const at = { day, from: Math.round(from * 4) / 4, len: Math.max(STEP, len) }
  const parts = e.kind === 'outing' ? group(e, at) : [part(e, id, at, 'set')]
  return inDay(parts) ? { now: e, parts, put: { [id]: at } } : null
}
/** One part elsewhere, by hand or by voice: the week as it is then, or what is there already. */
export function moved(
  week: WeekState,
  is: WeekIs,
  id: string,
  to: Put,
  anyway = false,
): { week: WeekState } | { with: Part | null } {
  const e = week.entries.find((one) => one.id === entryOf(id))
  const own = bare(id)
  if (e?.kind === 'day')
    return { week: { ...week, entries: week.entries.map((one) => (one === e ? onDay(e, id, to.day) : one)) } }
  if (!e) return { with: null }
  const goes = e.planned ? wholeAt(e, is, own, to) : aloneAt(e, own, to)
  if (goes === null) return { with: null }
  const { now, parts, put } = goes
  const firm = is.parts.filter((p) => p.entry !== e.id && (p.is !== 'room' || p.id in week.put))
  const same = is.parts.filter((p) => p.entry === e.id && e.kind !== 'outing' && bare(p.id) !== own)
  const other = [...firm, ...same].find((t) => parts.some((p) => (e.kind === 'set' ? clash(p, t) : over(p, t))))
  if (other && !anyway) return { with: other }
  return {
    week: {
      ...week,
      put: { ...week.put, ...put },
      entries: week.entries.map((one) => (one === e ? { ...now, anyway: anyway || e.anyway } : one)),
    },
  }
}
