import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PlanBlock, Planned, Wants } from './live-ask.ts'
import { asksOf, isSameBrief, leftOpen, opens, understood } from './live-brief.ts'
import { newsOf, waySaid } from './live-news.ts'

const dinner = { name: 'Dinner at Ada’s', from: 19, usual: 20, len: null, usualLen: 3, isHome: true }
const wants = (is: Partial<Wants> = {}): Wants => ({
  what: 'Dinner at Ada’s',
  size: 'only',
  things: [dinner],
  isFixed: true,
  where: 'Ancona',
  home: 'Genoa',
  by: 'car',
  limit: null,
  needs: 'none',
  arriveBy: null,
  leave: null,
  isExact: false,
  breaks: [],
  nights: 'unknown',
  homeFrom: null,
  backBy: null,
  free: false,
  wishes: [],
  ...is,
})
const day = (is: Partial<Wants> = {}) => wants({ what: 'Hike', size: 'day', things: [], isFixed: false, ...is })

describe('what she asks before she plans a day away', () => {
  it('is whether they stay the night, for a dinner far away whose hour is known', () => {
    assert.deepEqual(opens(wants()), ['night'])
    assert.deepEqual(opens(wants({ nights: 'none' })), [])
    assert.deepEqual(opens(wants({ backBy: 26 })), [])
  })
  it('is the hour as well where nobody said it, both in one question', () => {
    const open = opens(wants({ things: [{ ...dinner, from: null }] }))
    assert.deepEqual(open, ['hour', 'night'])
    assert.equal(asksOf(open), 'When do you have to be there, and do you drive home that night, or stay over?')
  })
  it('is no night for something at noon', () => {
    assert.deepEqual(opens(wants({ things: [{ ...dinner, from: 13 }] })), [])
  })
  it('is from when until when for a day out, unless they said something of it', () => {
    assert.deepEqual(opens(day()), ['times'])
    assert.deepEqual(opens(day({ leave: 12 })), [])
    assert.deepEqual(opens(wants({ size: 'unknown', things: [], what: '' })), ['what', 'times'])
  })
  it('is nothing twice, and nothing at all where she is to plan all of it', () => {
    assert.deepEqual(opens(wants(), ['night']), [])
    assert.deepEqual(opens(day({ free: true })), [])
  })
})

describe('what she understood', () => {
  const said = wants({
    arriveBy: 18.5,
    leave: 12,
    breaks: [{ name: 'Break', len: 0.75, way: 'there' }],
  })
  it('stands there in their words, with their hours', () => {
    assert.deepEqual(understood(said), [
      'Dinner at Ada’s at 19:00',
      'nothing else planned',
      'leave from 12:00',
      'there by 18:30',
      'a 45-minute stop on the way there',
    ])
  })
  it('leaves open what nobody said', () => {
    assert.deepEqual(leftOpen(said), ['when you go home'])
    assert.deepEqual(leftOpen({ ...said, nights: 'one', homeFrom: 10 }), [])
  })
  it('is another one once an hour, a break or the night is', () => {
    assert.equal(isSameBrief(said, { ...said, what: 'Dinner' }), true)
    assert.equal(isSameBrief(said, { ...said, breaks: [] }), false)
    assert.equal(isSameBrief(said, { ...said, nights: 'one' }), false)
  })
})

const block = (is: Partial<PlanBlock> & Pick<PlanBlock, 'id' | 'name' | 'kind' | 'from' | 'len'>): PlanBlock => ({
  note: '',
  by: 'none',
  look: 'own',
  day: 0,
  place: null,
  state: 'own',
  open: null,
  source: '',
  ...is,
})
const planned = (is: Wants, ...blocks: PlanBlock[]): Planned => ({
  title: is.what,
  why: '',
  days: [{ date: '2027-01-09', name: 'Saturday 9' }],
  hours: { from: 9, to: 24 },
  blocks,
  found: {
    place: 'Ancona',
    why: '',
    weather: { says: '', isForecast: false, source: '' },
    places: [],
    days: [],
    compared: { wants: is, home: null, spots: [], looked: '' },
  },
})
const there = block({ id: 'b1', name: 'Drive to Ancona', kind: 'there', from: 12.75, len: 5.75 })
const eats = block({ id: 'b2', name: 'Dinner at Ada’s', kind: 'thing', from: 19, len: 3 })
const home = block({ id: 'b3', name: 'Way home', kind: 'back', from: 22, len: 5 })
const stop = [{ name: 'Break', len: 0.75, way: 'there' as const }]

describe('what she says of a finished plan', () => {
  it('is what stands in it, with the stop, and what isn’t planned', () => {
    const is = planned(wants({ breaks: stop }), there, eats)
    assert.equal(
      waySaid(is),
      'You leave at 12:45, with 45 minutes for a stop, and are there at 18:30. The way home isn’t planned yet.',
    )
  })
  it('tells the night from the next day', () => {
    assert.match(
      waySaid(planned(wants({ nights: 'none' }), there, eats, home)),
      /You are home at 3:00 in the night\.$/u,
    )
    assert.match(
      waySaid(planned(wants({ nights: 'one' }), there, eats, { ...home, from: 34 })),
      /You set off for home the next day at 10:00, and are home at 15:00\.$/u,
    )
  })
  it('is only what is another way than before', () => {
    const was = planned(wants(), there, eats, home)
    assert.deepEqual(newsOf(was, was), [])
    const is = planned(wants(), { ...there, from: 13, len: 5 }, eats)
    assert.deepEqual(newsOf(was, is), ['You leave at 13:00 now, and are there at 18:00.', 'The way home is out.'])
  })
})
