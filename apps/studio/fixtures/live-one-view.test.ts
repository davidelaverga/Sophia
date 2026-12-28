import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Connection, Fixed, PlanBlock, Planned, Wants, Way } from './live-ask.ts'
import { changed, type Change, type OneTrip } from './live-one-trip.ts'
import { blocksOf, legsIn, planOf, tripFrom, tripOf, wantsOf, WHOLE } from './live-one-view.ts'

const dinner: Fixed = { name: 'Dinner at Ada’s', from: 19, usual: 20, len: null, usualLen: 3, isHome: true, place: '' }
const said: Wants = {
  what: 'Dinner at Ada’s',
  size: 'only',
  things: [dinner],
  isFixed: true,
  where: 'Ancona',
  home: 'Genoa',
  by: 'car',
  limit: null,
  needs: 'none',
  arriveBy: 18.5,
  leave: 12,
  isExact: false,
  breaks: [{ name: 'Break', len: 0.75, way: 'there', place: '' }],
  nights: 'unknown',
  homeFrom: null,
  backBy: null,
  free: false,
  wishes: [],
}
const maps = { name: 'Maps', url: 'https://maps.example' }
const drive: Way = { by: 'car', hours: 4.93, km: 500, line: '', traffic: false, source: maps }
const clock = (hour: number): string => {
  const all = Math.round(hour * 60)
  return `${String(Math.floor(all / 60))}:${String(all % 60).padStart(2, '0')}`
}
/** Each part of it, from one hour to another. */
const hours = (blocks: readonly PlanBlock[]): string[] =>
  blocks.map(({ kind, from, len }) => `${kind} ${clock(from)} ${clock(from + len)}`)
function plan(is: Partial<Wants> = {}, way: Way | null = drive): { at: string[]; but: string; one: OneTrip } {
  const { one, but } = tripFrom({ wants: { ...said, ...is }, place: 'Ancona', way, isInWeek: false })
  return { at: hours(blocksOf(one, way ?? undefined)), but, one }
}

const train = (id: string, leaves: number, arrives: number): Connection => ({
  id,
  leaves,
  arrives,
  changes: 0,
  before: 0,
  after: 0.25,
  fare: '',
  rides: [{ line: 'IC', company: '', from: 'Genoa', to: 'Ancona', leaves, arrives, isTrain: true, url: '', stops: 0 }],
})

describe('a trip for one thing only', () => {
  it('is there when they said, with the stop in the way, and has nothing else in it', () => {
    const { at, but } = plan()
    assert.deepEqual(at, ['there 12:50 18:30', 'thing 19:00 22:00'])
    assert.equal(but, '')
  })
  it('goes home in the night, or on the next day', () => {
    assert.equal(plan({ nights: 'none' }).at.at(-1), 'back 22:00 26:55')
    assert.equal(plan({ nights: 'one', homeFrom: 10 }).at.at(-1), 'back 34:00 38:55')
  })
  it('leaves to the minute when they said they leave, and says what doesn’t go together', () => {
    assert.equal(plan({ leave: 12 + 2 / 3, isExact: true, arriveBy: null }).at[0], 'there 12:40 18:20')
    const late = plan({ leave: 15 })
    assert.equal(late.at[0], 'there 15:00 20:40')
    assert.match(late.but, /there at 20:40, and not by 18:30/u)
  })
  it('leaves what begins at its hour there, and says that they would leave too late for it', () => {
    const { at, but } = plan({ leave: 18.5, isExact: true, breaks: [], arriveBy: null })
    assert.deepEqual(at, ['there 13:50 18:45', 'thing 19:00 22:00'])
    assert.match(but, /^Leaving at 18:30 is too late for “Dinner at Ada’s” at 19:00/u)
  })
  it('makes no way up where none was found', () => {
    assert.deepEqual(plan({ nights: 'none' }, null).at, ['thing 19:00 22:00'])
  })
  it('takes the last train that is there in time, and none home where none goes', () => {
    const trains = { there: [train('t1', 8, 13), train('t2', 13, 18), train('t3', 14, 19)], back: [] }
    const { at, but } = plan({ nights: 'none', breaks: [] }, { ...drive, by: 'train', hours: 5, trains })
    assert.deepEqual(at, ['there 13:00 18:00', 'thing 19:00 22:00'])
    assert.equal(but, 'There is no train home at that hour.')
  })
  it('has a stop where it is on the way, and the way round to it only once', () => {
    const at = { town: 'Rimini', source: '', after: 2, of: 5.1, km: 510, key: '' }
    const { one } = plan({ breaks: [{ name: 'Lunch', len: 0.5, way: 'there', place: 'Area Esino Est', at }] })
    const [way] = blocksOf(one, drive)
    assert.deepEqual(
      way?.stops?.map(({ name, place, after }) => [name, place, after]),
      [['Lunch', 'Area Esino Est', 2]],
    )
    assert.deepEqual(hours(way ? [way] : []), ['there 12:55 18:30'])
  })
})

const empty: Planned = {
  title: '',
  why: '',
  days: [{ date: '2027-01-09', name: 'Saturday 9' }],
  hours: { from: 9, to: 22 },
  blocks: [],
  found: { place: 'Ancona', why: '', weather: { says: '', isForecast: false, source: '' }, places: [], days: [] },
}
const after = (one: OneTrip, ...changes: Change[]): OneTrip => {
  const is = changed(one, changes)
  if ('wrong' in is) throw new Error(is.wrong.join(' '))
  return is.trip
}

describe('what is seen of it', () => {
  it('is all made of the one trip: the plan, their week, and what they want of it', () => {
    const { one } = plan({ nights: 'none' })
    const is = after(one, { do: 'shift', id: 'way', by: -20 }, { do: 'length', id: 't1', len: 120 })
    const day = planOf(is, empty)
    assert.deepEqual(hours(day.blocks), ['there 12:30 18:10', 'thing 19:00 21:00', 'back 21:00 25:55'])
    assert.deepEqual(
      legsIn(day, 'Ancona').map(({ id, from, len }) => [id, clock(from), clock(len)]),
      [
        ['there', '12:30', '5:40'],
        ['t1', '19:00', '2:00'],
        ['back', '21:00', '4:55'],
      ],
    )
    const wants = wantsOf(is, said)
    assert.deepEqual([wants.leave, wants.isExact, wants.nights], [12.5, true, 'none'])
    assert.deepEqual(
      wants.things.map(({ name, from, len }) => [name, from, len]),
      [['Dinner at Ada’s', 19, 2]],
    )
    // Read back, it is the same trip.
    const again = tripFrom({ wants, place: 'Ancona', way: drive, isInWeek: false }).one
    assert.deepEqual(hours(blocksOf(again, drive)), hours(day.blocks))
  })
})

const block = (id: string, name: string, from: number, len: number, is: Partial<PlanBlock> = {}): PlanBlock => ({
  id,
  name,
  from,
  len,
  note: '',
  kind: 'thing',
  by: 'none',
  look: 'out',
  day: 0,
  place: null,
  state: 'own',
  open: null,
  source: '',
  ...is,
})

describe('a day with a program', () => {
  const wants: Wants = { ...said, size: 'day', things: [], arriveBy: null, leave: null, breaks: [], nights: 'none' }
  const blocks = [
    block('b1', 'Drive to Ancona', 8, 5, { kind: 'there', by: 'car' }),
    block('b2', 'Walk by the sea', 13, 2, { note: 'Along the old pier' }),
    block('b3', 'Coffee in town', 15.5, 1, { look: 'eat' }),
    block('b4', 'Way home', 17, 5, { kind: 'back', by: 'car' }),
  ]
  const one = tripOf({ wants, place: 'Ancona', way: drive, isInWeek: true }, { blocks })
  it('is what was planned, with the real way', () => {
    const is = blocksOf(one, drive)
    assert.deepEqual(hours(is), ['there 8:05 13:00', 'thing 13:00 15:00', 'thing 15:30 16:30', 'back 17:00 21:55'])
    assert.equal(is[1]?.note, 'Along the old pier')
  })
  it('stands in their week as one, from the first of it to the last', () => {
    assert.deepEqual(
      legsIn({ one, blocks: blocksOf(one, drive) }, 'Ancona').map(({ id, name, from, len }) => [id, name, from, len]),
      [
        ['there', 'Drive to Ancona', 8 + 5 / 60, 295 / 60],
        [WHOLE, 'Ancona', 13, 3.5],
        ['back', 'Way home', 17, 295 / 60],
      ],
    )
  })
  it('changes one by one, and the rest of it stays', () => {
    const is = after(one, { do: 'start', id: 't2', at: 16 * 60 })
    assert.deepEqual(hours(blocksOf(is, drive)).slice(0, 3), [
      'there 8:05 13:00',
      'thing 13:00 15:00',
      'thing 16:00 17:00',
    ])
    assert.equal(blocksOf(is, drive)[1]?.note, 'Along the old pier')
  })
})
