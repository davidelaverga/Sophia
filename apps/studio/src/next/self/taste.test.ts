import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { forgets, isSame, knows, learns, lookOf, PLAIN, UNKNOWN } from './taste.ts'

const WARM = { paper: 'peach', letters: 'book' } as const

describe('how the person likes things', () => {
  it('is plain until something of it is known', () => {
    assert.equal(knows(null), false)
    assert.equal(knows(UNKNOWN), false)
    assert.deepEqual(lookOf(null), PLAIN)
    assert.deepEqual(lookOf(UNKNOWN), PLAIN)
  })
  it('is what was chosen, and says where each part of it comes from', () => {
    const taste = learns(UNKNOWN, WARM, 'You chose it for the letter')
    assert.ok(knows(taste))
    assert.deepEqual(lookOf(taste), WARM)
    assert.equal(taste.paper?.from, 'You chose it for the letter')
    // Only the paper is another: the letters were known already, and from where.
    const now = learns(taste, { paper: 'mint', letters: 'book' }, 'You chose it for the weekend')
    assert.deepEqual(
      [now.paper?.from, now.letters?.from],
      ['You chose it for the weekend', 'You chose it for the letter'],
    )
  })
  it('forgets one part, and the rest stays', () => {
    const taste = forgets(learns(UNKNOWN, WARM, 'x'), 'paper')
    assert.deepEqual(lookOf(taste), { paper: 'white', letters: 'book' })
    assert.ok(knows(taste))
    assert.equal(knows(forgets(taste, 'letters')), false)
  })
  it('knows whether one thing is as she starts from, or its own', () => {
    assert.ok(isSame(WARM, { ...WARM }))
    assert.equal(isSame(WARM, { ...WARM, letters: 'plain' }), false)
  })
})
