import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  changed,
  clock,
  homeOf,
  newsOf,
  stopsOn,
  thereOf,
  things,
  WAY,
  whenOf,
  wrongWith,
  type Change,
  type OneTrip,
  type Part,
  type Taken,
} from './live-one-trip.ts'

const at = (hour: number, minute = 0): number => hour * 60 + minute
/** A dinner at seven in Ancona, from Genoa, there by half past six, with a break of 45 minutes on the way. */
const dinner: OneTrip = {
  home: 'Genoa',
  where: 'Ancona',
  size: 'only',
  by: 'car',
  drive: { there: at(4, 45), back: at(4, 45) },
  trains: null,
  leave: null,
  arrive: at(18, 30),
  night: 'stays',
  homeFrom: null,
  homeBy: null,
  parts: [
    {
      id: 's1',
      kind: 'stop',
      way: 'there',
      name: 'Break',
      place: '',
      town: '',
      source: '',
      after: null,
      adds: 0,
      len: 45,
    },
    {
      id: 't1',
      kind: 'thing',
      name: 'Dinner at Ada’s',
      place: '',
      source: '',
      from: at(19),
      fromIs: 'theirs',
      len: at(3),
      lenIs: 'guessed',
      own: null,
      isHome: true,
      shown: null,
    },
  ],
  inWeek: false,
}
const lunch: Taken = {
  name: 'Area Esino Est',
  place: '',
  town: 'Esino',
  source: 'https://example.org/esino',
  after: at(1, 38),
}
/** It goes on from five in the afternoon, and what they asked for begins at half past twelve in the night. */
const concert: Taken = {
  name: 'Night of Songs',
  place: 'Piazza Roma',
  town: 'Ancona',
  source: 'https://example.org/songs',
  own: { from: at(17), until: at(26) },
  fits: { from: at(24, 30), until: at(26) },
}
const after = (trip: OneTrip, ...changes: Change[]): OneTrip => {
  const is = changed(trip, changes)
  if ('wrong' in is) throw new Error(is.wrong.join(' '))
  return is.trip
}
const refused = (trip: OneTrip, ...changes: Change[]): readonly string[] => {
  const is = changed(trip, changes)
  return 'wrong' in is ? is.wrong : []
}
/** Everything one can see of it, each with its hour. */
function seen(trip: OneTrip): string[] {
  const [there, home] = [thereOf(trip), homeOf(trip)]
  return [
    there ? `leaves ${clock(there.from)}` : '',
    ...(there?.stops ?? []).map(({ stop, from }) => `${stop.name} ${stop.place} ${clock(from)}`),
    there ? `there ${clock(there.until)}` : '',
    ...things(trip).map(({ name, from, len }) => `${name} ${whenOf(from)} to ${clock(from + len)}`),
    home ? `home from ${whenOf(home.from)}` : '',
  ].filter((one) => one !== '')
}

void test('the whole evening, one change after another: each is there, and all the rest is as it was', () => {
  assert.deepEqual(seen(dinner), ['leaves 13:00', 'Break  15:23', 'there 18:30', 'Dinner at Ada’s 19:00 to 22:00'])
  const withLunch = after(
    dinner,
    { do: 'shift', id: WAY, by: -20 },
    { do: 'stop', way: 'there', name: 'Lunch', len: null, at: lunch },
  )
  // The break they had asked for is this lunch, as long as it was, and twenty minutes are twenty minutes.
  const way = ['leaves 12:40', 'Lunch Area Esino Est 14:18', 'there 18:10']
  assert.deepEqual(seen(withLunch), [...way, 'Dinner at Ada’s 19:00 to 22:00'])
  const withSongs = after(withLunch, { do: 'thing', name: '', from: null, len: null, at: concert })
  const all = [...way, 'Dinner at Ada’s 19:00 to 22:00', 'Night of Songs 0:30 in the night after to 2:00']
  assert.deepEqual(seen(withSongs), all)
  // In the calendar it is the same trip, and it goes on being it.
  const inWeek = after(withSongs, { do: 'week' })
  assert.deepEqual(seen(inWeek), all)
  assert.ok(after(inWeek, { do: 'length', id: 't1', len: at(4) }).inWeek)
})

void test('nobody is late by a few minutes, for no way is known that well', () => {
  assert.equal(
    clock(thereOf(after(dinner, { do: 'leave', is: { at: at(13, 5), isExact: true } }))?.until ?? 0),
    '18:35',
  )
  assert.match(
    refused(dinner, { do: 'leave', is: { at: at(13, 10), isExact: true } }).join(' '),
    /18:40, and not by 18:30/u,
  )
})
void test('what can’t be is not done, not even half of it, and why is said', () => {
  // Half past twelve at noon, where the night was meant.
  assert.match(
    refused(dinner, { do: 'thing', name: 'A walk', from: at(0, 30), len: 60, at: null }).join(' '),
    /before they are there/u,
  )
  assert.match(refused(dinner, { do: 'leave', is: { at: at(15), isExact: true } }).join(' '), /and not by 18:30/u)
  assert.match(
    refused(dinner, { do: 'thing', name: '', from: at(27), len: null, at: concert }).join(' '),
    /is from 17:00 to 2:00 in the night after, and not at 3:00/u,
  )
  assert.deepEqual(refused(dinner, { do: 'remove', id: 't9' }).length, 1)
})

void test('the newer word counts where two of their own hours don’t go together', () => {
  const early = after(dinner, { do: 'leave', is: { at: at(12, 40), isExact: true } })
  assert.equal(seen(after(early, { do: 'arrive', by: at(18) }))[0], 'leaves 12:30')
})

void test('a stop at another hour is another hour for setting off, unless it is still open where they stop', () => {
  const later = after(dinner, { do: 'start', id: 's1', at: at(16) })
  assert.deepEqual(seen(later).slice(0, 3), ['leaves 13:00', 'Break  16:00', 'there 18:30'])
  const withLunch = after(dinner, { do: 'stop', way: 'there', name: 'Lunch', len: null, at: lunch })
  const earlier = after(withLunch, { do: 'start', id: 's1', at: at(14) })
  assert.deepEqual(seen(earlier).slice(0, 3), ['leaves 12:22', 'Lunch Area Esino Est 14:00', 'there 17:52'])
})

void test('a length nobody gave makes room, and comes back when the room does; one of theirs does not', () => {
  const drinks: Change = { do: 'thing', name: 'Drinks with Sam', from: at(21), len: at(1), at: null }
  const both = after(dinner, drinks)
  assert.deepEqual(seen(both).slice(-2), ['Dinner at Ada’s 19:00 to 21:00', 'Drinks with Sam 21:00 to 22:00'])
  assert.equal(seen(after(both, { do: 'remove', id: 't2' })).at(-1), 'Dinner at Ada’s 19:00 to 22:00')
  const theirs = after(dinner, { do: 'length', id: 't1', len: at(3) })
  assert.match(refused(theirs, drinks).join(' '), /goes on until 22:00, and “Drinks with Sam” is at 21:00/u)
  const home = after(dinner, { do: 'homeBy', by: at(26) })
  assert.deepEqual(seen(home).slice(-2), ['Dinner at Ada’s 19:00 to 21:15', 'home from 21:15'])
})

const train = (id: string, from: number, until: number) => ({ id, from, until, before: 10, after: 15 })
void test('by train they go when one goes: in time, the next one in that direction, or none', () => {
  const trip: OneTrip = {
    ...dinner,
    parts: dinner.parts.slice(1),
    drive: { there: null, back: null },
    trains: {
      there: [train('t1', at(8), at(13)), train('t2', at(13), at(18)), train('t3', at(14), at(19))],
      back: [train('t4', at(21), at(26)), train('t5', at(22, 30), at(27, 30))],
    },
  }
  assert.equal(thereOf(trip)?.train, 't2')
  assert.equal(thereOf(after(trip, { do: 'shift', id: WAY, by: -30 }))?.train, 't1')
  assert.match(refused(trip, { do: 'shift', id: WAY, by: 30 }).join(' '), /and not by 18:30/u)
  assert.deepEqual(refused(after(trip, { do: 'shift', id: WAY, by: -30 }), { do: 'shift', id: WAY, by: -30 }), [
    'There is no earlier train.',
  ])
  const home = after(trip, { do: 'night', is: 'home' })
  assert.equal(homeOf(home)?.train, 't5')
  assert.deepEqual(refused(home, { do: 'thing', name: 'Drinks', from: at(23), len: 60, at: null }), [
    'There is no train home at that hour.',
  ])
  assert.equal(refused(trip, { do: 'stop', way: 'there', name: 'Lunch', len: null, at: lunch }).length, 1)
})

void test('what is new is told with how it was, and nothing where nothing is', () => {
  const is = after(dinner, { do: 'shift', id: WAY, by: -20 })
  assert.deepEqual(newsOf({ before: dinner, after: is }), [
    'They set off at 12:40 now, and not at 13:00.',
    'They are there at 18:10 now, and not at 18:30.',
    'Break is at 15:03 now, and was at 15:23.',
  ])
  assert.deepEqual(newsOf({ before: is, after: is }), [])
})

/* ── In any order ── */
/** The same numbers in every run. */
function dice(seed: number): (most: number) => number {
  let is = seed
  return (most) => {
    is = (is * 1_103_515_245 + 12_345) % 2_147_483_648
    return Math.floor((is / 2_147_483_648) * most)
  }
}
function anyChange(trip: OneTrip, roll: (most: number) => number): Change {
  const any = <T>(all: readonly [T, ...T[]]): T => all[roll(all.length)] ?? all[0]
  const { id } = trip.parts[roll(trip.parts.length)] ?? { id: 't1' }
  const len = 15 + roll(200)
  return any<Change>([
    { do: 'leave', is: any([null, { at: at(6) + roll(at(14)), isExact: roll(2) === 0 }]) },
    { do: 'arrive', by: any([null, at(12) + roll(at(8))]) },
    { do: 'shift', id: any([WAY, id]), by: roll(180) - 90 },
    { do: 'start', id: any([WAY, id]), at: at(8) + roll(at(18)) },
    { do: 'length', id, len },
    { do: 'end', id, at: at(20) + roll(at(7)) },
    { do: 'place', id, to: any([null, lunch, concert]) },
    {
      do: 'stop',
      way: any(['there', 'back']),
      name: any(['Lunch', 'Coffee']),
      len: any([null, len]),
      at: any([null, lunch]),
    },
    {
      do: 'thing',
      name: any(['Dinner at Ada’s', 'A walk', 'Drinks with Sam']),
      from: at(10) + roll(at(18)),
      len: any([null, len]),
      at: null,
    },
    { do: 'thing', name: '', from: null, len: null, at: concert },
    { do: 'remove', id },
    { do: 'night', is: any(['stays', 'home', 'open']) },
    { do: 'home', is: any([null, { at: at(22) + roll(at(20)), isExact: roll(2) === 0 }]) },
    { do: 'homeBy', by: any([null, at(22) + roll(at(20))]) },
    { do: 'week' },
  ])
}
/** It takes that one: a stop on that way or a thing of that name, new or as it was. */
const takes = (change: Change, now: Part | undefined): boolean =>
  (change.do === 'stop' && now?.kind === 'stop' && now.way === change.way && now.name === change.name) ||
  (change.do === 'thing' && now?.kind === 'thing' && now.name === (change.at?.name ?? change.name))
/** What has to be so after any change that was done. */
function holds(trip: OneTrip, change: Change, is: OneTrip, says: string): void {
  assert.deepEqual(wrongWith(is), [], says)
  for (const part of trip.parts) {
    const now = is.parts.find(({ id }) => id === part.id)
    // What the change isn't about is as it was, word for word and to the minute.
    if (!('id' in change && change.id === part.id) && !takes(change, now)) assert.deepEqual(now, part, says)
  }
  assert.ok(is.inWeek || !trip.inWeek, says)
  // The way is as long as it is driven and stopped on, whatever was said.
  const there = thereOf(is)
  const stops = stopsOn(is, 'there').reduce((all, { len }) => all + len, 0)
  assert.equal((there?.until ?? 0) - (there?.from ?? 0), at(4, 45) + stops, says)
  // Said again, it is so already.
  if (change.do !== 'shift' && change.do !== 'remove') assert.deepEqual(after(is, change), is, says)
}
void test('in five hundred talks of twenty changes nothing is lost, nothing else moves, and nothing impossible stands there', () => {
  let [done, not] = [0, 0]
  for (let talk = 0; talk < 500; talk += 1) {
    const roll = dice(talk + 1)
    let trip = dinner
    for (let i = 0; i < 20; i += 1) {
      const change = anyChange(trip, roll)
      const says = `talk ${String(talk)}, ${JSON.stringify(change)}`
      const is = changed(trip, [change])
      if ('wrong' in is) {
        not += 1
        assert.ok(is.wrong.length > 0, says)
      } else {
        done += 1
        holds(trip, change, is.trip, says)
        ;({ trip } = is)
      }
    }
  }
  // Both happen often enough to say something.
  assert.ok(done > 2000 && not > 1000, `${String(done)} done, ${String(not)} not`)
})
