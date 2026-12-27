import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Entry, Part, WeekState } from './live-ask.ts'
import { beside, clock, laid, moved } from './live-week-rules.ts'

const entry = (id: string, name: string, is: Partial<Entry>): Entry => ({
  id,
  name,
  kind: 'set',
  look: 'own',
  days: [],
  from: null,
  len: 1,
  lenSaid: false,
  times: 1,
  earliest: null,
  latest: null,
  where: '',
  home: '',
  by: 'none',
  told: true,
  anyway: false,
  took: '',
  ...is,
})
/** A full week: work, four workouts, three meetings, a dinner and a hike. */
const work = entry('e5', 'Work', { days: [0, 1, 2, 3, 4], from: 9, len: 9 })
const gym = entry('e1', 'Workout', { kind: 'flexible', times: 4, earliest: 18, latest: 20 })
const tuesday = entry('e2', 'Meeting', { days: [1], from: 19 })
const thursday = entry('e6', 'Meeting', { days: [3], from: 19.25 })
const saturday = entry('e7', 'Meeting', { days: [5], from: 15 })
const dinner = entry('e3', 'Dinner with Sam', { kind: 'flexible', look: 'eat', from: 20, len: 2 })
const hike = entry('e4', 'Hike', { kind: 'outing', look: 'out', days: [6], len: 5, by: 'car', drive: 1.25 })
const WEEK = { week: { from: 0, to: 6 } }
const week = (...entries: Entry[]): WeekState => ({ entries, put: {}, out: [] })
const at = (parts: readonly Part[], id: string) =>
  parts.filter((p) => p.entry === id).map((p) => `${String(p.day)} ${clock(p.from)}-${clock(p.from + p.len)}`)
const isApart = (parts: readonly Part[]) =>
  parts.every((a) =>
    parts.every((b) => a === b || a.day !== b.day || a.from >= b.from + b.len || b.from >= a.from + a.len),
  )

describe('a week', () => {
  const whole = week(gym, tuesday, dinner, hike, work, thursday, saturday)
  const is = laid(whole, WEEK)
  it('has all of it, each where it can be', () => {
    assert.deepEqual(is.open, [])
    assert.deepEqual(
      at(is.parts, 'e5'),
      [0, 1, 2, 3, 4].map((day) => `${String(day)} 9:00-18:00`),
    )
    assert.deepEqual(at(is.parts, 'e2'), ['1 19:00-20:00'])
    assert.deepEqual(at(is.parts, 'e6'), ['3 19:15-20:15'])
    assert.deepEqual(at(is.parts, 'e7'), ['5 15:00-16:00'])
    assert.deepEqual(at(is.parts, 'e4'), ['6 8:15-9:30', '6 9:30-14:30', '6 14:30-15:45'])
    const workouts = is.parts.filter((p) => p.entry === 'e1')
    assert.equal(workouts.length, 4)
    assert.ok(workouts.every((p) => p.from >= 18 && p.from + p.len <= 20 && ![1, 3].includes(p.day)))
    assert.equal(is.parts.filter((p) => p.entry === 'e3').length, 1)
    assert.ok(isApart(is.parts))
  })
  it('stays as it stood when something else comes in', () => {
    const more = { ...whole, entries: [...whole.entries, entry('e8', 'Dentist', { days: [2], from: 18, len: 1 })] }
    const now = laid(more, WEEK, is.parts)
    const stood = is.parts.filter((p) => p.is === 'room' && p.day !== 2)
    for (const p of stood)
      assert.ok(
        now.parts.some((n) => n.id === p.id && n.day === p.day && n.from === p.from),
        p.id,
      )
    assert.ok(isApart(now.parts))
  })
  it('says what finds no room, and the nearest there is', () => {
    const { parts, open } = laid(week(work, tuesday, { ...gym, days: [0, 1, 2, 3, 4], times: 5 }, thursday), WEEK)
    assert.deepEqual(at(parts, 'e1'), ['0 18:00-19:00', '2 18:00-19:00', '4 18:00-19:00'])
    assert.equal(open.length, 1)
    assert.deepEqual(
      [open[0]?.why, open[0]?.many, open[0]?.offer],
      ['room', 2, { day: 1, from: 18, len: 1, isTight: true }],
    )
  })
  it('leaves room in a working day, and asks where two things meet', () => {
    const inside = laid(week(work, entry('e9', 'Review', { days: [1], from: 11 })), WEEK)
    assert.deepEqual(at(inside.parts, 'e5').slice(1, 3), ['1 9:00-11:00', '1 12:00-18:00'])
    const across = week(work, entry('e9', 'Dentist', { days: [1], from: 17.5 }))
    assert.deepEqual(
      laid(across, WEEK).open.map(({ entry: e, why }) => [e, why]),
      [['e9', 'clash']],
    )
    const anyway = laid({ ...across, entries: [work, { ...across.entries[1], anyway: true } as Entry] }, WEEK)
    assert.deepEqual(at(anyway.parts, 'e5')[1], '1 9:00-17:30')
    assert.ok(isApart(anyway.parts))
  })
  it('knows what has no hour yet, and puts nothing on a day that is over', () => {
    assert.deepEqual(
      laid(week(entry('e1', 'Call', { days: [2] })), WEEK).open.map(({ why, day }) => [why, day]),
      [['hour', 2]],
    )
    assert.ok(laid(week({ ...gym, times: 2 }), { ...WEEK, today: 4 }).parts.every(({ day }) => day >= 4))
  })
  it('moves one, by the same rules for hand and voice', () => {
    const own = is.parts.find((p) => p.entry === 'e1' && p.day === 2)?.id ?? ''
    const early = moved(whole, is, own, { day: 3, from: 7, len: 1 })
    assert.ok('week' in early)
    const now = laid(early.week, WEEK, is.parts)
    assert.ok(now.parts.some((p) => p.id === own && p.day === 3 && p.from === 7))
    assert.equal(now.parts.filter((p) => p.entry === 'e1').length, 4)
    // The other three stay where they were.
    for (const p of is.parts.filter(({ entry: e, id }) => e === 'e1' && id !== own))
      assert.ok(
        now.parts.some((n) => n.id === p.id && n.day === p.day && n.from === p.from),
        p.id,
      )
    const into = moved(whole, is, own, { day: 1, from: 10, len: 1 })
    assert.equal('with' in into && into.with?.entry, 'e5')
    // The whole outing goes along with its way.
    const later = moved(whole, is, 'e4-there', { day: 6, from: 9.25, len: 1.25 })
    assert.ok('week' in later)
    assert.deepEqual(at(laid(later.week, WEEK).parts, 'e4'), ['6 9:15-10:30', '6 10:30-15:30', '6 15:30-16:45'])
    // What only found room makes way for what is put there.
    const where = is.parts.find((p) => p.entry === 'e3')
    const put = moved(whole, is, 'e7-5', { day: where?.day ?? 0, from: where?.from ?? 0, len: 1 })
    assert.ok('week' in put)
    assert.ok(isApart(laid(put.week, WEEK, is.parts).parts))
  })
  it('takes out one, and keeps the others', () => {
    const now = laid({ ...whole, out: ['e5-0', 'e1-0'] }, WEEK, is.parts)
    assert.equal(now.parts.filter((p) => p.entry === 'e5').length, 4)
    assert.equal(now.parts.filter((p) => p.entry === 'e1').length, 3)
  })
})

describe('a calendar with today in it', () => {
  // Saturday is 0; their week is Monday to Sunday, 2 to 8.
  const when = { week: { from: 2, to: 8 }, today: 0, hour: 22 }
  it('puts something on tomorrow, and finds room for the rest in the week they mean', () => {
    const tomorrow = entry('e1', 'Meeting', { days: [1], from: 21 })
    const is = laid(week(tomorrow, entry('e2', 'Workout', { kind: 'flexible', times: 3 })), when)
    assert.deepEqual(at(is.parts, 'e1'), ['1 21:00-22:00'])
    assert.ok(is.parts.filter((p) => p.entry === 'e2').every((p) => p.day >= 2 && p.day <= 8))
  })
  it('finds no room in hours that are over', () => {
    const now = { week: { from: 0, to: 0 }, today: 0, hour: 15.5 }
    const [walk] = laid(week(entry('e1', 'Walk', { kind: 'flexible' })), now).parts
    assert.ok(walk && walk.from >= 15.5)
  })
  it('keeps what goes on after midnight with the evening before', () => {
    const late = entry('e1', 'Dinner', { days: [5], from: 19, len: 4 })
    const party = entry('e2', 'Party', { days: [5], from: 24, len: 3 })
    const is = laid(week(late, party), when)
    assert.deepEqual(is.open, [])
    assert.deepEqual(at(is.parts, 'e2'), ['5 0:00-3:00'])
    // Early on the day after is the same time.
    const early = laid(week(party, entry('e3', 'Flight', { days: [6], from: 2 })), when)
    assert.equal(early.open[0]?.why, 'clash')
  })
  it('has what lasts all day in a row of its own, in nobody’s way', () => {
    const closed = entry('e1', 'Gym closed', { kind: 'day', days: [6], len: 24 })
    const is = laid(week(closed, entry('e2', 'Lunch', { days: [6], from: 13 })), when)
    assert.deepEqual(is.allDay, [{ id: 'e1-6', entry: 'e1', day: 6 }])
    assert.deepEqual([is.open.length, is.parts.length], [0, 1])
  })
  it('puts what is at the same time beside each other', () => {
    const places = beside([
      { id: 'a', day: 0, from: 10, len: 2 },
      { id: 'b', day: 0, from: 11, len: 2 },
      { id: 'c', day: 0, from: 12, len: 1 },
      { id: 'd', day: 0, from: 14, len: 1 },
    ])
    assert.deepEqual(places.get('a'), { at: 0, of: 2 })
    assert.deepEqual(places.get('b'), { at: 1, of: 2 })
    assert.deepEqual(places.get('c'), { at: 0, of: 2 })
    assert.deepEqual(places.get('d'), { at: 0, of: 1 })
  })
})

describe('a day away that is planned', () => {
  // Five hours to a dinner in another town, and no way home planned: they stay, or it is still open.
  const dinnerAway = entry('e8', 'Ancona', {
    kind: 'outing',
    look: 'eat',
    days: [5],
    at: 18.5,
    len: 3,
    by: 'car',
    drive: 5.75,
    back: null,
    what: 'Dinner at Ada’s',
  })
  it('stands at its hours, and no way home is made up for it', () => {
    const { parts, open } = laid(week(dinnerAway), WEEK)
    assert.deepEqual(open, [])
    assert.deepEqual(at(parts, 'e8'), ['5 12:45-18:30', '5 18:30-21:30'])
  })
  it('may go on after midnight', () => {
    const { parts, open } = laid(week({ ...dinnerAway, len: 7.5 }), WEEK)
    assert.deepEqual(open, [])
    assert.deepEqual(at(parts, 'e8'), ['5 12:45-18:30', '5 18:30-2:00'])
  })
  it('is not pushed out by something at the same time: both stand there, and it is asked', () => {
    const { parts, open } = laid(week(dinnerAway, saturday), WEEK)
    assert.deepEqual(at(parts, 'e7'), ['5 15:00-16:00'])
    assert.ok(parts.some((p) => p.id === 'e8-main' && p.from === 18.5))
    assert.deepEqual(
      open.map(({ entry: id, why, with: other }) => [id, why, other?.entry]),
      [['e8', 'both', 'e7']],
    )
    assert.deepEqual(laid(week({ ...dinnerAway, anyway: true }, saturday), WEEK).open, [])
  })
})
