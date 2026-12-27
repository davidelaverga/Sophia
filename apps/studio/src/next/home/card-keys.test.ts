import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { cardAfter, movesCard } from './card-keys.ts'

describe('the arrow keys between Home’s cards', () => {
  it('goes to the next card with Down or Right, and back with Up or Left', () => {
    assert.equal(cardAfter('ArrowDown', 0, 5), 1)
    assert.equal(cardAfter('ArrowRight', 3, 5), 4)
    assert.equal(cardAfter('ArrowUp', 2, 5), 1)
    assert.equal(cardAfter('ArrowLeft', 1, 5), 0)
  })

  it('stops at the ends: nothing wraps', () => {
    assert.equal(cardAfter('ArrowDown', 4, 5), null)
    assert.equal(cardAfter('ArrowUp', 0, 5), null)
  })

  it('goes to the first with Home and the last with End, and nowhere when already there', () => {
    assert.equal(cardAfter('Home', 3, 5), 0)
    assert.equal(cardAfter('End', 1, 5), 4)
    assert.equal(cardAfter('Home', 0, 5), null)
    assert.equal(cardAfter('End', 4, 5), null)
  })

  it('leaves every other key alone, and the arrows too when no card has the focus', () => {
    for (const key of ['Enter', ' ', 'Tab', 'a', 'Escape']) assert.equal(cardAfter(key, 1, 5), null, key)
    assert.equal(cardAfter('ArrowDown', -1, 5), null)
    assert.equal(cardAfter('ArrowDown', 5, 5), null)
    assert.equal(cardAfter('ArrowDown', 0, 0), null)
  })
})

/** Alt held with an arrow, and whatever else is held with it. */
const held = (over: Partial<Parameters<typeof movesCard>[0]> = {}) =>
  movesCard({ altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, ...over })

describe('the keys that carry a card, not the focus', () => {
  it('are the same keys with Alt alone', () => {
    assert.equal(held(), true)
    assert.equal(held({ altKey: false }), false)
  })

  it('leave every chord a browser or a system may own alone', () => {
    assert.equal(held({ ctrlKey: true }), false)
    assert.equal(held({ metaKey: true }), false)
    assert.equal(held({ shiftKey: true }), false)
  })
})
