// What a model says of somebody's week is only taken where it may be: what stands in their Google Calendar is looked at and never changed.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { weeks } from '../week.mjs'

const days = Array.from({ length: 7 }, (_, i) => ({ name: `Day ${String(i)}`, date: `2026-12-${String(28 - 7 + i)}` }))
const entry = (id, more = {}) => ({
  id,
  name: 'Dentist',
  days: [1],
  from: 9,
  len: 1,
  earliest: null,
  latest: null,
  times: 1,
  ...more,
})
const none = { entries: [], gone: [], puts: [], outs: [], trip: '', start: '', ask: '' }
const known = [entry('g77', { isGoogles: true }), entry('e1', { name: 'Work' })]
const told = (says, seen = () => undefined) =>
  weeks({
    shaped: (_what, asked) => {
      seen(asked)
      return Promise.resolve({ ...none, ...says })
    },
    talk: () => '',
    model: 'x',
  }).week({
    days,
    entries: known,
    parts: '',
    open: '',
    lines: [],
    latest: 'Move the dentist to Friday',
    pressed: null,
  })

void describe('a week with what stands at Google', () => {
  void it('changes nothing of it, whatever the model gives', async () => {
    const is = await told({
      entries: [entry('g77', { days: [4] }), entry('e1', { name: 'Work', days: [2] })],
      gone: ['g77', 'e1'],
      puts: [{ id: 'g77-1', day: 4, from: 9, len: 1 }],
      outs: ['g77-1'],
    })
    assert.deepEqual(
      is.entries.map(({ id }) => id),
      ['e1'],
    )
    assert.deepEqual([is.gone, is.puts, is.outs], [['e1'], [], []])
  })
  void it('gives a new one an id of its own, and none of Google’s', async () => {
    const is = await told({ entries: [entry('new', { name: 'Workout' })] })
    assert.equal(is.entries[0].id, 'e2')
  })
  void it('says only of what was read there that it can’t be changed here', async () => {
    const ask = (name) => `The ${name} is in your Google Calendar, and I can only look at it. Shall we leave it there?`
    assert.equal((await told({ ask: ask('dentist') })).ask, ask('dentist'))
    // It was put there from here.
    assert.equal((await told({ ask: ask('work') })).ask, '')
    assert.equal((await told({ ask: 'Which of the two?' })).ask, 'Which of the two?')
  })
  void it('tells the model which are Google’s', async () => {
    let asked = null
    await told({}, (is) => (asked = is))
    assert.match(asked.content, /g77: .*"isGoogles":true/u)
  })
})
