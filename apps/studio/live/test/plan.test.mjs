// The rules of a plan, without a model: node --test live/test/plan.test.mjs
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { mailOf } from '../mail.mjs'
import { calendar, daysOf } from '../plan.mjs'
import { asLines, calendarFile, faults, isNamed, settledPlan } from '../plan-rules.mjs'

const days = daysOf({ start: '2027-01-15', days: 3 })
const place = (id, more = {}) => ({
  id,
  name: `Place ${id}`,
  what: 'a place',
  known: true,
  hours: [],
  note: '',
  source: 'https://example.com/a',
  ...more,
})
const found = {
  place: 'Camogli',
  weather: { says: '' },
  travel: { says: '' },
  places: [
    place('f1', {
      hours: [
        { date: '2027-01-15', from: 19.5, until: 22.5 },
        { date: '2027-01-16', from: 12.5, until: 14 },
      ],
    }),
    place('f2', { known: false, source: '' }),
  ],
}
const block = (name, day, from, len, more = {}) => ({
  id: 'new',
  name,
  note: '',
  kind: 'thing',
  by: 'none',
  said: false,
  look: 'own',
  day,
  from,
  len,
  place: null,
  ...more,
})
const there = block('Train there', 0, 9, 2, { kind: 'there', by: 'train' })
const back = block('Train home', 2, 16, 2, { kind: 'back', by: 'train' })
const plan = (blocks, more = {}) =>
  settledPlan({ title: 'A weekend', why: 'Because.', blocks }, { found, days, ...more })

describe('a plan', () => {
  it('knows the days by their names', () => {
    assert.deepEqual(
      days.map(({ name }) => name),
      ['Friday 15', 'Saturday 16', 'Sunday 17'],
    )
    assert.match(calendar('2026-12-26', 2), /2026-12-26 Saturday \(today\)\n2026-12-27 Sunday/u)
  })
  it('finds nothing wrong with one that works', () => {
    assert.deepEqual(faults(plan([there, block('Dinner', 0, 19.5, 2, { place: 'f1' }), back])), [])
  })
  it('finds what is closed, at the same time, before the arrival and after the way home', () => {
    const wrong = faults(
      plan([
        there,
        block('Early', 0, 10, 1.5),
        block('Dinner', 1, 19.5, 2, { place: 'f1' }),
        block('A', 1, 10, 2),
        block('B', 1, 11, 1),
        back,
        block('Late', 2, 19, 1),
      ]),
    ).join(' ')
    for (const is of [
      /“Early” is before they get there/u,
      /“Dinner” is not open then .* Saturday 16 12:30 to 14:00/u,
      /“A” .* and “B” .* same time/u,
      /“Late” is after they leave/u,
    ])
      assert.match(wrong, is)
  })
  it('leaves out what can’t be, and never the way there and back', () => {
    const is = plan([there, block('Early', 0, 10, 1.5), block('Walk', 1, 10, 2), back], { strict: true })
    assert.deepEqual(
      is.blocks.map(({ name }) => name),
      ['Train there', 'Walk', 'Train home'],
    )
  })
  it('says what is not certain', () => {
    const is = plan([
      there,
      block('Lunch', 0, 12, 1, { place: 'f2' }),
      block('Dinner', 0, 19.5, 2, { place: 'f1' }),
      block('Walk', 1, 9, 1),
    ])
    assert.deepEqual(
      is.blocks.map(({ state }) => state),
      ['simulated', 'unsure', 'checked', 'own'],
    )
    assert.match(asLines(is), /Train there \[there, train\], time simulated/u)
  })
  it('takes a time as theirs only where they named it', () => {
    const states = (said) => plan([{ ...there, from: 10.5, said: true }], { said }).blocks[0].state
    assert.equal(states('From Milan, by train.'), 'simulated')
    assert.equal(states('The train leaves at ten thirty.'), 'said')
    assert.equal(states('We get in at 12:30.'), 'said')
    assert.equal(isNamed('at quarter to nine in the evening', 20.75), true)
    assert.equal(isNamed('in the evening', 20), false)
  })
  it('keeps what was there under its id, with its note', () => {
    const was = plan([{ ...block('Walk', 1, 9, 1), note: 'By the water' }])
    const [{ id }] = was.blocks
    const is = plan([{ ...block('Walk', 1, 10, 1), id }, block('New', 1, 12, 1)], { was })
    assert.deepEqual(
      is.blocks.map((b) => [b.id, b.note]),
      [
        [id, 'By the water'],
        ['b2', ''],
      ],
    )
  })
})
describe('taken along', () => {
  const is = {
    ...plan([
      there,
      block('Free', 0, 12, 3, { kind: 'free' }),
      block('Dinner; late, long', 0, 22.5, 1.5),
      block('Dinner', 1, 12.5, 1.5, { place: 'f1' }),
    ]),
    id: 'p',
    made: '2026-12-26T12:00:00Z',
  }
  it('is a calendar file with every part but what is free, the same each time', () => {
    const file = calendarFile(is)
    assert.equal(file, calendarFile(is))
    assert.equal(file.match(/BEGIN:VEVENT/gu).length, 3)
    assert.match(file, /DTSTART:20270115T090000\r\nDTEND:20270115T110000\r\nSUMMARY:Train there \(simulated time\)/u)
    assert.match(file, /DTEND:20270116T000000\r\nSUMMARY:Dinner\\; late\\, long/u)
    assert.ok(file.split('\r\n').every((line) => Buffer.byteLength(line) <= 75))
  })
  it('stands in the mail, with what is simulated said there', () => {
    const { html, text } = mailOf(
      { name: 'Mara', subject: 'Us', paragraphs: [], says: '', plan: { ...is, title: 'A <b> weekend' } },
      null,
    )
    assert.match(text, /Friday 15\n {2}9:00 {2}Train there, simulated time/u)
    assert.ok(html.includes('A &lt;b&gt; weekend') && !html.includes('A <b> weekend'))
  })
})
