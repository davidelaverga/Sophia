import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { forgetPlaces, keepPlace, middleOf, placeOf, TOP } from './place.ts'

describe('where the person was on Home', () => {
  beforeEach(forgetPlaces)

  it('is the top, with the list shut, until something is kept', () => {
    assert.deepEqual(placeOf('a@x'), TOP)
  })

  it('keeps what changed and leaves the rest as it was', () => {
    keepPlace('a@x', { scrollY: 320 })
    keepPlace('a@x', { waitingOpen: true })
    assert.deepEqual(placeOf('a@x'), { scrollY: 320, waitingOpen: true, front: null })
    keepPlace('a@x', { front: 'mention:m1', scrollY: 0 })
    assert.deepEqual(placeOf('a@x'), { scrollY: 0, waitingOpen: true, front: 'mention:m1' })
  })

  it('is each account’s own: another account on this tab starts at the top', () => {
    keepPlace('a@x', { scrollY: 320, waitingOpen: true })
    assert.deepEqual(placeOf('b@x'), TOP)
  })
})

describe('where a row is scrolled for a card to stand in its middle', () => {
  it('is the card’s middle less half the row', () => {
    assert.equal(middleOf({ left: 400, width: 300 }, { width: 375 }), 363)
  })

  it('is never before the row’s start', () => {
    assert.equal(middleOf({ left: 10, width: 300 }, { width: 375 }), 0)
  })
})
