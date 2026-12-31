// Something that was found on the web as a record has it (docs/plans/real-results.md).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { foundAs, type FoundOne } from './found.ts'
import { wrongWith } from './record.ts'

const one = (more: Partial<FoundOne> = {}): FoundOne => ({
  id: 'o1',
  name: 'Lamp',
  town: '',
  venue: '',
  what: 'It stands on the floor.',
  facts: ['$40', ''],
  best: '',
  but: '',
  source: 'https://example.com/lamp',
  picture: '',
  ...more,
})
describe('what was found', () => {
  it('is a record as it is, and what wasn’t found is seen as that', () => {
    const is = foundAs({ title: 'Lamps', rows: ['Price', 'How high'], options: [one(), one({ id: 'o2', facts: [] })] })
    assert.deepEqual(
      is.options.map(({ says }) => says),
      [
        ['$40', null],
        [null, null],
      ],
    )
    const version = { by: 'sophia', what: 'Two', at: '2026-12-30T10:00:00Z', is, check: null, ref: null }
    assert.deepEqual(
      wrongWith({ schema: 1, kind: 'options', id: 'lamps', name: 'Lamps', versions: [version], rests: null }),
      [],
    )
  })
  it('says what sets it apart, or what it is, and where it takes place', () => {
    const says = (more: Partial<FoundOne>) => foundAs({ title: 'x', rows: [], options: [one(more)] }).options[0]?.best
    assert.equal(says({}), 'It stands on the floor.')
    assert.equal(says({ best: 'The cheapest' }), 'The cheapest')
    assert.equal(says({ best: 'The last one', venue: 'The hall', town: 'Vega' }), 'The last one. At The hall, Vega.')
  })
})
