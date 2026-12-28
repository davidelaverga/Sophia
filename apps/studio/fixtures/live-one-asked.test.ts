// What was understood of a sentence becomes the trip: the hours as people say them, one place instead of the other, and nothing half done.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ChangesTold, ToldChange } from './live-ask.ts'
import { becomes, isIn, type AskedChanges, type Became, type Before, type Wish } from './live-one-asked.ts'
import { clock, thereOf, things, type OneTrip } from './live-one-trip.ts'
import { changesOf, logOf, taking, wordsOf } from './live-one-words.ts'

const at = (hour: number, minute = 0): number => hour * 60 + minute
const dinner: OneTrip = {
  home: 'Genoa',
  where: 'Ancona',
  size: 'only',
  by: 'car',
  drive: { there: at(5), back: at(5) },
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
const told = (is: Partial<ToldChange>): ToldChange => ({
  do: 'set',
  id: '',
  what: 'none',
  hour: null,
  minute: null,
  day: 'none',
  how: 'none',
  minutes: null,
  text: '',
  option: '',
  because: '',
  ...is,
})
const says = (changes: readonly Partial<ToldChange>[], more: Partial<ChangesTold> = {}): ChangesTold => ({
  asked: ['something'],
  changes: changes.map(told),
  question: '',
  seeks: '',
  anew: false,
  ...more,
})
const area = (id: string, name: string, after: number): Before => ({
  id,
  of: 'options-1',
  is: { name, place: '', town: 'Italy', source: '', after: at(after), adds: 0, own: null, fits: null },
  isStop: true,
  way: 'there',
  as: 'lunch',
  says: '',
  isTaken: false,
})
const [ovest, est] = [area('o1', 'Area Conero Ovest', 2), area('o2', 'Area Esino Est', 3)]
const songs: Before = {
  ...area('o3', 'Night of Songs', 0),
  of: 'options-2',
  is: {
    name: 'Night of Songs',
    place: 'Piazza Roma',
    town: 'Ancona',
    source: '',
    after: null,
    adds: null,
    own: { from: at(17), until: at(28) },
    fits: { from: at(24), until: at(28) },
  },
  isStop: false,
  as: 'an event after midnight',
}
const options = [ovest, est, songs]
const wish = (is: Partial<Wish> = {}): Wish => ({
  one: dinner,
  day: 'Thursday 31 December 2026',
  log: [],
  options,
  lines: [],
  latest: 'x',
  ...is,
})
/** Answered like this, one after another, and all that was asked. */
async function goes(
  is: Partial<Wish>,
  ...answers: readonly ChangesTold[]
): Promise<Became & { asked: AskedChanges[] }> {
  const asked: AskedChanges[] = []
  const all = [...answers]
  const became = await becomes(wish(is), (one) => {
    asked.push(one)
    return Promise.resolve(all.shift() ?? says([]))
  })
  return { ...became, asked }
}
const leaves = (one: OneTrip): string => clock(thereOf(one)?.from ?? 0)
const stops = (one: OneTrip): string[] =>
  one.parts.flatMap((p) => (p.kind === 'stop' ? [`${p.name} ${p.place} ${String(p.len)}`] : []))
const hours = (one: OneTrip): string[] =>
  things(one).map(({ name, from, len }) => `${name} ${clock(from)} ${clock(from + len)}`)

void describe('the trip in words', () => {
  void it('has each part with its id and its hours, for whoever has to understand what they say of it', () => {
    const words = wordsOf(dinner)
    assert.match(words, /^way: they drive from Genoa to Ancona, leave 12:45 .*there at 18:30/mu)
    assert.match(words, /^s1: stop on the way there, Break \(no place chosen\).*45 minutes$/mu)
    assert.match(words, /^t1: Dinner at Ada’s, they are there 19:00 to 22:00$/mu)
    assert.match(words, /^calendar: the trip is not in it yet$/mu)
  })
  void it('has what was done before with their words, and nothing where nothing was', async () => {
    const { one } = await goes({}, says([{ id: 'way', what: 'start', hour: 12, minute: 40 }]))
    const done = { before: dinner, after: one, words: 'I leave at twenty to one' }
    assert.match(
      logOf([{ ...done, after: dinner }, done]),
      /^[^\n]*12:40 now, and not at 12:45[^\n]*“I leave at twenty to one”$/u,
    )
  })
})

void describe('what they said', () => {
  void it('is that very hour, and the hour after midnight is of that same night', async () => {
    const { one } = await goes({}, says([{ id: 'way', what: 'start', hour: 12, minute: 40, how: 'exactly' }]))
    assert.equal(leaves(one), '12:40')
    const late = await goes({}, says([{ id: 't1', what: 'end', hour: 0, minute: 30 }]))
    assert.deepEqual(hours(late.one), ['Dinner at Ada’s 19:00 0:30'])
  })
  void it('takes an event with the hours they asked for, and not with those it begins at', async () => {
    const { one } = await goes({}, says([{ do: 'add', id: 'thing', option: 'o3' }]))
    assert.deepEqual(hours(one), ['Dinner at Ada’s 19:00 22:00', 'Night of Songs 0:00 4:00'])
  })
  void it('is there an hour later where they say that, whatever hour it is they get there now', async () => {
    const later = [
      { id: 't1', what: 'start', hour: 20 },
      { do: 'shift', id: 'way', what: 'arrive', minutes: 60 },
    ] as const
    const { one, asked } = await goes({}, says(later))
    assert.deepEqual([asked.length, leaves(one), clock(thereOf(one)?.until ?? 0)], [1, '13:45', '19:30'])
  })
  void it('puts the lunch into the break they spoke of, and another place in place of the first', async () => {
    const first = await goes({}, says([{ do: 'add', id: 'stop', option: 'o1', text: 'lunch' }]))
    assert.deepEqual(stops(first.one), ['Lunch Area Conero Ovest 45'])
    const other = await goes({ one: first.one }, says([{ do: 'add', id: 'stop', option: 'o2', text: 'lunch' }]))
    assert.deepEqual(stops(other.one), ['Lunch Area Esino Est 45'])
  })
  void it('has a place on the way at the hour the way brings them there, and not at the one it was told with', async () => {
    const took = [
      { id: 's1', what: 'place', option: 'o1', text: 'lunch' },
      { id: 's1', what: 'start', option: 'o1', hour: 13, minute: 37 },
    ] as const
    const { one, asked } = await goes({}, says(took))
    assert.deepEqual([asked.length, stops(one), one.leave], [1, ['Break Area Conero Ovest 45'], null])
    // Called by its name alone, it is that one as well; an hour of their own for it is another hour for setting off.
    const named = (hour: number, minute: number) =>
      goes(
        {},
        says([
          { id: 's1', what: 'place', text: 'Area Conero Ovest' },
          { id: 's1', what: 'start', hour, minute },
        ]),
      )
    assert.equal((await named(14, 40)).one.leave, null)
    assert.deepEqual(leaves((await named(14, 0)).one), '12:00')
  })
  void it('is one step, also where it was understood twice in one sentence', async () => {
    const later = { do: 'shift', id: 't1', what: 'start', minutes: 30 } as const
    assert.deepEqual(hours((await goes({}, says([later, later]))).one), ['Dinner at Ada’s 19:30 22:30'])
  })
  void it('that needs an hour nobody gave is not guessed', () => {
    assert.deepEqual(changesOf(says([{ id: 't1', what: 'start' }]), dinner, options), {
      wrong: ['Nobody has said when “t1” is.'],
    })
  })
  void it('taken back is as it was, but for what stands in their calendar', async () => {
    const { one } = await goes({}, says([{ id: 't1', what: 'start', hour: 20 }]))
    const now = { ...one, inWeek: true }
    const back = await goes(
      { one: now, log: [{ before: dinner, after: now, words: 'at eight' }] },
      says([{ do: 'undo' }]),
    )
    assert.deepEqual([hours(back.one), back.one.inWeek], [['Dinner at Ada’s 19:00 22:00'], true])
  })
})

void describe('nothing half done', () => {
  const impossible = says([
    { id: 't1', what: 'start', hour: 20 },
    { do: 'remove', id: 't9' },
  ])
  void it('is asked once more with why, and stays as it was if it still can’t be', async () => {
    const { one, wrong, asked } = await goes({}, impossible, impossible)
    assert.equal(one, dinner)
    assert.ok(wrong.length > 0)
    assert.deepEqual([asked.length, asked[1]?.wrong?.changes.length], [2, 2])
    // Only a part of it can be: that is done, and why the rest isn't is not kept quiet.
    const then = await goes({}, impossible, says([{ id: 't1', what: 'start', hour: 20 }]))
    assert.deepEqual([hours(then.one), then.wrong, then.left], [['Dinner at Ada’s 20:00 23:00'], [], wrong])
  })
  void it('is asked once more where they wanted something and nothing came of it', async () => {
    const { asked, one } = await goes({}, says([]), says([{ id: 't1', what: 'start', hour: 20 }]))
    assert.deepEqual([asked.length, asked[1]?.missed?.asked], [2, ['something']])
    assert.deepEqual(hours(one), ['Dinner at Ada’s 20:00 23:00'])
    assert.equal((await goes({}, says([], { asked: [] }))).asked.length, 1)
    // The same where one of two was left out, and what was right the first time stays.
    const [eight, late] = [
      { id: 't1', what: 'start', hour: 20 },
      { id: 'way', what: 'start', hour: 12, minute: 30 },
    ] as const
    const two = { asked: ['dinner at eight', 'leave at half past twelve'] }
    const both = await goes({}, says([eight], two), says([eight, late], two))
    assert.deepEqual([hours(both.one), leaves(both.one)], [['Dinner at Ada’s 20:00 23:00'], '12:30'])
    const less = await goes({}, says([eight], two), says([], two))
    assert.deepEqual([hours(less.one), less.asked.length], [['Dinner at Ada’s 20:00 23:00'], 2])
  })
  void it('is not done a second time because they say once more why they wanted it', async () => {
    const earlier = says([{ do: 'shift', id: 'way', what: 'start', minutes: -20 }])
    const { one } = await goes({}, earlier)
    assert.equal(leaves(one), '12:25')
    const log = [{ before: dinner, after: one, words: 'twenty minutes earlier' }]
    assert.equal(leaves((await goes({ one, log }, says([]), earlier)).one), '12:25')
    // Understood as the same step once more, it is asked whether they want it twice: with what was done, and for which words.
    const twice = says([{ id: 'way', what: 'start', hour: 12, minute: 5 }])
    const not = await goes({ one, log }, twice, says([]))
    assert.deepEqual([leaves(not.one), not.wrong], ['12:25', []])
    assert.match(not.asked[1]?.wrong?.why.join(' ') ?? '', /done already: .*12:25.*“twenty minutes earlier”/u)
    // Another twenty minutes are another twenty minutes.
    assert.equal(leaves((await goes({ one, log }, earlier, earlier)).one), '12:05')
  })
  void it('has what they pressed in it, and in their calendar, whatever else was understood', async () => {
    const { one } = await goes({ takes: songs, isForWeek: true }, says([], { asked: [] }))
    assert.deepEqual([isIn(one, songs), one.inWeek], [true, true])
    assert.equal(taking(est, dinner, options).do, 'add')
  })
})
