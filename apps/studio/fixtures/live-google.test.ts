// What is read from somebody's Google Calendar, and what is put there. The hours are theirs, wherever this runs.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PlanBlock, Planned } from './live-ask.ts'
import {
  entriesFrom,
  eventId,
  eventSaid,
  eventsOf,
  isMovedThere,
  standsAsPut,
  type GEvent,
} from './live-google-rules.ts'
import { daysAround } from './live-week-days.ts'
import { EMPTY, laid } from './live-week-rules.ts'

const { days, week } = daysAround('2026-12-28', '2026-12-28', 7)
const two = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0')
/** As Google writes it, with the hour they have there and how far that is from Greenwich. */
function at(date: string, hour: string): string {
  const off = -new Date(`${date}T${hour}:00`).getTimezoneOffset()
  return `${date}T${hour}:00${off < 0 ? '-' : '+'}${two(off / 60)}:${two(off % 60)}`
}
const event = (
  id: string,
  summary: string,
  date: string,
  [from, to]: readonly [string, string],
  more = {},
): GEvent => ({
  id,
  summary,
  status: 'confirmed',
  start: { dateTime: at(date, from) },
  end: { dateTime: at(date, to) },
  htmlLink: `https://www.google.com/calendar/event?eid=${id}`,
  ...more,
})
const wholeDay = (summary: string, start: string, end: string): GEvent => ({
  id: 'w',
  summary,
  start: { date: start },
  end: { date: end },
})

void describe('what stands in their Google Calendar', () => {
  void it('has its day and its hours', () => {
    const [e] = entriesFrom([event('a', 'Dentist', '2026-12-29', ['11:30', '12:15'])], days)
    assert.deepEqual([e?.name, e?.kind, e?.days, e?.from, e?.len], ['Dentist', 'set', [1], 11.5, 0.75])
  })
  void it('is one where it repeats, on each of its days', () => {
    const its = ['2026-12-28', '2026-12-30'].map((date) =>
      event(`r_${date}`, 'Stand-up', date, ['09:00', '09:30'], { recurringEventId: 'r' }),
    )
    assert.deepEqual(
      entriesFrom(its, days).map((e) => e.days),
      [[0, 2]],
    )
  })
  void it('ends for a whole day before the day Google names', () => {
    const [e] = entriesFrom([wholeDay('Away', '2026-12-30', '2027-01-01')], days)
    assert.deepEqual([e?.kind, e?.days, e?.from], ['day', [2, 3], null])
  })
  void it('may begin before the days that are seen', () => {
    assert.deepEqual(entriesFrom([wholeDay('Away', '2026-12-20', '2026-12-30')], days)[0]?.days, [0, 1])
  })
  void it('goes on into the night', () => {
    const late: GEvent = {
      id: 'n',
      summary: 'Party',
      start: { dateTime: at('2026-12-31', '22:00') },
      end: { dateTime: at('2027-01-01', '02:00') },
    }
    const [e] = entriesFrom([late], days)
    assert.deepEqual([e?.days, e?.from, e?.len], [[3], 22, 4])
  })
  void it('leaves out what they said no to, what is cancelled, and what was put there from here', () => {
    const no = { attendees: [{ self: true, responseStatus: 'declined' }] }
    const its = [
      event('a', 'Dinner', '2026-12-29', ['20:00', '22:00'], no),
      event('b', 'Call', '2026-12-29', ['10:00', '11:00'], { status: 'cancelled' }),
      event('c', 'Drive', '2026-12-29', ['12:00', '13:00']),
    ]
    assert.deepEqual(
      entriesFrom(its, days, (id) => id === 'c'),
      [],
    )
  })
  void it('says no more than that there is something, where it has no name', () => {
    const { summary: _, ...hidden } = event('a', '', '2026-12-29', ['10:00', '11:00'])
    assert.equal(entriesFrom([hidden], days)[0]?.name, 'Busy')
  })
  void it('keeps its id each time it is read, whatever else came', () => {
    const [a, b] = [
      event('a', 'Dentist', '2026-12-29', ['11:30', '12:15']),
      event('b', 'Call', '2026-12-28', ['10:00', '11:00']),
    ]
    assert.equal(entriesFrom([a], days)[0]?.id, entriesFrom([b, a], days)[1]?.id)
  })
  void it('is there first: what is told for the same hour is asked about, and not put over it', () => {
    const [google] = entriesFrom([event('a', 'Dentist', '2026-12-29', ['10:00', '10:45'])], days)
    assert.ok(google)
    const { google: _, ...plain } = google
    const workout = { ...plain, id: 'e1', name: 'Workout', from: 10, len: 1, anyway: false }
    const { parts, open } = laid({ ...EMPTY, entries: [google, workout] }, { week, today: 0, hour: 8 }, [])
    assert.deepEqual([parts.map((p) => p.entry), open.map((o) => o.entry)], [[google.id], ['e1']])
    assert.equal(open[0]?.why, 'clash')
  })
  void it('is what the rest goes around', () => {
    const [google] = entriesFrom([event('a', 'Dentist', '2026-12-29', ['18:00', '20:00'])], days)
    assert.ok(google)
    const { google: _, ...plain } = google
    const workout = { ...plain, id: 'e1', name: 'Workout', kind: 'flexible' as const, days: [1], from: 18, len: 1 }
    const { parts } = laid({ ...EMPTY, entries: [google, workout] }, { week, today: 0, hour: 8 }, [])
    const its = parts.find((p) => p.entry === 'e1')
    assert.ok(!its || its.from + its.len <= 18 || its.from >= 20)
  })
})

const block = (id: string, name: string, more: Partial<PlanBlock>): PlanBlock => ({
  id,
  name,
  note: '',
  kind: 'thing',
  by: 'none',
  look: 'own',
  day: 0,
  from: 12,
  len: 1,
  place: null,
  state: 'said',
  open: null,
  source: '',
  ...more,
})
const plan = (blocks: PlanBlock[]): Planned => ({
  title: 'Dinner at Ada’s',
  why: '',
  days: [
    { name: 'Saturday 2', date: '2027-01-02' },
    { name: 'Sunday 3', date: '2027-01-03' },
  ],
  hours: { from: 8, to: 24 },
  blocks,
  found: { place: '', why: '', weather: { says: '', isForecast: false, source: '' }, places: [], days: [] },
})
const dinner = plan([
  block('t1', 'Drive to Ancona', { kind: 'there', by: 'car', from: 12.75, len: 5.75 }),
  block('b1', 'Dinner', { from: 21, len: 5 }),
  block('b2', 'Free', { kind: 'free', from: 19, len: 2 }),
])
void describe('what goes into their Google Calendar', () => {
  const its = eventsOf(dinner, '1234abcd-ef01', 'Europe/Rome', () => false)
  void it('is everything that has its time, and no free time', () => {
    assert.deepEqual(
      its.map(({ summary }) => summary),
      ['Drive to Ancona', 'Dinner'],
    )
    assert.deepEqual(its[0]?.start, { dateTime: '2027-01-02T12:45:00', timeZone: 'Europe/Rome' })
    assert.deepEqual(its[0]?.end, { dateTime: '2027-01-02T18:30:00', timeZone: 'Europe/Rome' })
  })
  void it('ends on the next day after midnight', () => {
    assert.deepEqual(its[1]?.end, { dateTime: '2027-01-03T02:00:00', timeZone: 'Europe/Rome' })
  })
  void it('has an id Google takes, the same each time, and another for each part', () => {
    const again = eventsOf(dinner, '1234abcd-ef01', 'Europe/Rome', () => false)
    assert.deepEqual(
      again.map(({ id }) => id),
      its.map(({ id }) => id),
    )
    assert.equal(new Set(its.map(({ id }) => id)).size, 2)
    for (const { id } of its) assert.match(id, /^[a-v0-9]{5,1024}$/u)
    assert.ok(its.every(({ id }) => id.startsWith(eventId('1234abcd-ef01', ''))))
  })
  void it('leaves out what is Google’s already', () => {
    assert.equal(eventsOf(dinner, '1', 'Europe/Rome', (id) => id === 'b1').length, 1)
  })
  void it('says of a time that was not looked up that it is simulated', () => {
    const train = plan([block('t1', 'Train', { kind: 'there', by: 'train', state: 'simulated' })])
    assert.match(eventsOf(train, '1', 'Europe/Rome', () => false)[0]?.description ?? '', /simulated/u)
  })
  void it('is listed with its hours before anybody presses', () => {
    const [drive] = its
    assert.ok(drive)
    assert.match(eventSaid(drive), /^Drive to Ancona: Sat 2 Jan, 12:45 to 18:30$/u)
    const [all] = eventsOf(plan([block('b1', 'Holiday', { allDay: true })]), '1', 'Europe/Rome', () => false)
    assert.ok(all)
    assert.deepEqual([all.start, all.end], [{ date: '2027-01-02' }, { date: '2027-01-03' }])
    assert.match(eventSaid(all), /all day$/u)
  })
  void it('is known to have been moved in Google itself', () => {
    const [drive] = eventsOf(dinner, '1', Intl.DateTimeFormat().resolvedOptions().timeZone, () => false)
    assert.ok(drive)
    const same = event(drive.id, 'Drive', '2027-01-02', ['12:45', '18:30'])
    assert.equal(isMovedThere(drive, same), false)
    assert.equal(isMovedThere(drive, { ...same, start: { dateTime: at('2027-01-02', '13:45') } }), true)
    assert.equal(isMovedThere(drive, { ...same, end: { dateTime: at('2027-01-02', '19:30') } }), true)
  })
  void it('counts as in only with the name and the hours it was put there with', () => {
    const [drive] = eventsOf(dinner, '1', Intl.DateTimeFormat().resolvedOptions().timeZone, () => false)
    assert.ok(drive)
    const same = event(drive.id, 'Drive to Ancona', '2027-01-02', ['12:45', '18:30'])
    const others = [undefined, { ...same, status: 'cancelled' }, { ...same, summary: 'Drive' }]
    assert.equal(standsAsPut(drive, same), true)
    assert.deepEqual(
      others.map((one) => standsAsPut(drive, one)),
      [false, false, false],
    )
    assert.equal(standsAsPut(drive, { ...same, end: { dateTime: at('2027-01-02', '18:15') } }), false)
  })
})
