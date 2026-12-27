import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { firstThatFits, shiftOf, type Wide } from './foot-fit.ts'

const at = (more: Partial<Wide>): Wide => ({ stage: 1000, side: 40, gap: 20, left: 0, middle: 300, right: 0, ...more })

describe('the foot on one line', () => {
  it('has its middle part in the middle of the window wherever there is room for that', () => {
    assert.equal(shiftOf(at({ left: 200, right: 100 })), 0)
  })
  it('moves it only as far as what is beside it asks', () => {
    assert.equal(shiftOf(at({ left: 400 })), 110)
    assert.equal(shiftOf(at({ right: 380 })), -90)
  })
  it('says there is no room when there is none', () => {
    assert.equal(shiftOf(at({ left: 400, right: 300 })), null)
    assert.equal(shiftOf(at({ left: 300, right: 280 })), 10)
  })
  it('gives way one step at a time, and says so where even the last is too much', () => {
    const wide = [900, 700, 500, 300]
    assert.deepEqual(
      firstThatFits(3, (n) => at({ left: 200, middle: wide[n] ?? 0 })),
      { step: 1, shift: 110 },
    )
    assert.deepEqual(
      firstThatFits(1, (n) => at({ left: 600, middle: wide[n] ?? 0 })),
      null,
    )
  })
})
