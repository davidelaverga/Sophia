import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { settledBrief } from '../brief.mjs'

const said = {
  what: 'Dinner at Ada’s',
  size: 'only',
  things: [{ name: 'Dinner at Ada’s', from: 19, usual: 20, len: null, usualLen: 3, isHome: true }],
  isFixed: true,
  where: 'Ancona',
  home: 'Genoa',
  by: 'car',
  limit: null,
  needs: 'none',
  arriveBy: 18.5,
  leave: 12,
  isExact: false,
  breaks: [{ name: 'Break', len: 0.75, way: 'there' }],
  nights: 'unknown',
  homeFrom: null,
  backBy: null,
  free: false,
  wishes: [],
}
describe('what was written down', () => {
  it('is for one thing where only that was named, and for a day where they have wishes', () => {
    assert.equal(settledBrief({ ...said, size: 'unknown' }).size, 'only')
    assert.equal(settledBrief({ ...said, size: 'unknown', things: [], wishes: ['the old town'] }).size, 'day')
    assert.equal(settledBrief({ ...said, size: 'unknown', things: [] }).size, 'unknown')
  })
  it('is a day out where it is open where they go, and nothing there has its hour', () => {
    const lunch = { name: 'Nice lunch', from: null, usual: 13, len: null, usualLen: 2, isHome: false }
    const out = {
      ...said,
      isFixed: false,
      where: 'in the snow',
      arriveBy: null,
      things: [lunch],
      wishes: ['walk a bit'],
    }
    const is = settledBrief(out)
    assert.deepEqual([is.size, is.things, is.wishes], ['day', [], ['walk a bit', 'Nice lunch']])
    assert.equal(settledBrief({ ...out, isFixed: true }).size, 'only')
    assert.equal(settledBrief({ ...out, things: [{ ...lunch, from: 13 }] }).size, 'only')
    assert.equal(settledBrief({ ...out, things: [{ ...lunch, isHome: true }] }).size, 'only')
  })
  it('has everything they said, also what was listed and then left out', () => {
    const told = [
      { words: 'half an hour before', means: 'there by', hour: 18.5 },
      { words: 'we stay over', means: 'stays', hour: null },
      { words: 'back on Sunday at ten', means: 'leave for home', hour: 10 },
    ]
    const is = settledBrief({ ...said, arriveBy: null, told })
    assert.deepEqual([is.arriveBy, is.nights, is.homeFrom, is.backBy, 'told' in is], [18.5, 'one', 10, null, false])
    assert.equal(settledBrief({ ...said, homeFrom: 11, told }).homeFrom, 11)
    assert.equal(settledBrief({ ...said, nights: 'one', homeFrom: 34 }).homeFrom, 10)
    assert.equal(settledBrief({ ...said, nights: 'none', homeFrom: 25 }).homeFrom, 25)
    const four = settledBrief({ ...said, nights: 'one', homeFrom: 4, backBy: 10 })
    assert.deepEqual([four.nights, four.homeFrom, four.backBy], ['none', 28, 34])
  })
  it('keeps the hours they said, also where she tells them others with the plan', () => {
    const lines = [
      { who: 'you', text: 'Seven is the dinner, and I arrive at half past six.' },
      { who: 'sophia', text: 'You leave at 13:00 now. The dinner is from six-thirty to ten.' },
      { who: 'you', text: 'That sounds good.' },
    ]
    const told = [
      { words: 'Seven is the dinner', who: 'person', means: 'begins', hour: 19 },
      { words: 'I arrive at half past six', who: 'person', means: 'there by', hour: 18.5 },
      { words: 'dinner is from six-thirty to ten', who: 'person', means: 'begins', hour: 18.5 },
      { words: 'You leave at 13:00', who: 'sophia', means: 'leave', hour: 13 },
    ]
    const things = (from) => [{ ...said.things[0], from }]
    const was = settledBrief({ ...said, leave: null })
    const hers = { ...said, things: things(18.5), leave: 13, isExact: true, told }
    const is = settledBrief(hers, {}, { lines, was })
    assert.deepEqual([is.things[0].from, is.arriveBy, is.leave, is.isExact], [19, 18.5, null, false])
    // Without a word of theirs for it, an hour they had said stays as well.
    assert.equal(settledBrief({ ...hers, told: [] }, {}, { lines, was }).things[0].from, 19)
    // And what they do say counts at once.
    const later = [{ words: 'dinner at eight after all', who: 'person', means: 'begins', hour: 20 }]
    const more = [...lines, { who: 'you', text: 'It is dinner at eight after all.' }]
    assert.equal(
      settledBrief({ ...hers, things: things(20), told: later }, {}, { lines: more, was }).things[0].from,
      20,
    )
    const agreed = [{ words: 'leave at noon', who: 'agreed', means: 'leave', hour: 12 }]
    assert.equal(settledBrief({ ...hers, leave: 12, told: agreed }, {}, { lines, was }).leave, 12)
  })
  it('takes what comes into it besides at the hour it was found for', () => {
    const was = settledBrief(said)
    const party = { name: 'New Year’s Eve party', from: 24.5, usual: 22, len: 1.5, usualLen: 3, isHome: false }
    const told = [{ words: 'the party from half past twelve', who: 'sophia', means: 'begins', hour: 24.5 }]
    const is = settledBrief({ ...said, things: [...said.things, party], told }, {}, { was })
    assert.deepEqual(
      is.things.map(({ from }) => from),
      [19, 24.5],
    )
  })
  it('takes what else is on that day only where they said nothing themselves', () => {
    const trip = { between: { from: 9, to: 17 }, from: 'Milan' }
    const is = settledBrief({ ...said, leave: null, home: '' }, trip)
    assert.deepEqual([is.leave, is.isExact, is.backBy, is.home], [9, false, 17, 'Milan'])
    assert.equal(settledBrief(said, trip).leave, 12)
  })
})
