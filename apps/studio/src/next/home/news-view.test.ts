import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { movedWords, newsOf, steppedBack } from './news-view.ts'

const quiet = { refreshFailed: false, rereading: false, arrived: 0, moved: 0 }
const kinds = (input: Partial<typeof quiet>) => newsOf({ ...quiet, ...input }).map((item) => item.kind)

describe('what Home says about itself as it changes', () => {
  it('says nothing when nothing changed, and nothing about a re-read that is only out', () => {
    assert.deepEqual(newsOf(quiet), [])
    assert.deepEqual(kinds({ rereading: true }), [], 'the usual re-read every few seconds is not news')
  })

  it('says a failed re-read with the way to read again, until one succeeds', () => {
    const [item, ...rest] = newsOf({ ...quiet, refreshFailed: true })
    assert.deepEqual(rest, [])
    assert.equal(item?.kind, 'stale')
    assert.match(item?.words ?? '', /read last/)
    assert.equal(item?.press, 'Try again')
  })

  it('answers the press at once: while the read is out, the line says so and offers no second press', () => {
    const [item] = newsOf({ ...quiet, refreshFailed: true, rereading: true })
    assert.equal(item?.kind, 'reading')
    assert.equal(item?.press, null)
    assert.match(item?.words ?? '', /^Reading/)
  })

  it('says what arrived and what stepped back, by their count', () => {
    assert.deepEqual(
      newsOf({ ...quiet, arrived: 2, moved: 1 }).map((item) => item.words),
      ['2 new things arrived.', '1 thing moved to Everything waiting.'],
    )
    assert.equal(movedWords(3), '3 things moved to Everything waiting.')
  })

  it('puts the most pressing first: what was read may be old before what is new in it', () => {
    assert.deepEqual(kinds({ refreshFailed: true, arrived: 1, moved: 1 }), ['stale', 'arrived', 'moved'])
  })
})

describe('the cards that stepped back', () => {
  it('are those that stood in front and now wait', () => {
    assert.deepEqual(steppedBack(['a', 'b', 'c'], ['c', 'x']), ['c'])
  })

  it('are not those that left Home altogether, nor those that were waiting already', () => {
    assert.deepEqual(steppedBack(['a', 'b'], ['x']), [])
    assert.deepEqual(steppedBack([], ['x']), [])
  })
})
