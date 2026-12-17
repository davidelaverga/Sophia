import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { arrange, UPPER_OF } from './arrange.ts'
import type { Stood } from './arrange.ts'

const at = (top: number, bottom: number): Stood => ({ top, bottom })

describe('the arrangement of the cards on a desk', () => {
  it('knows which card stands above each lower card', () => {
    assert.deepEqual(UPPER_OF, { 3: 1, 4: 2 })
  })

  it('raises each lower card to stand the gap under the card above it, on its own side', () => {
    // lead, upper left, upper right, lower left, lower right: the grid's rows are shared, so the left is far below.
    const cards = [at(0, 500), at(0, 200), at(0, 340), at(360, 560), at(360, 520)]
    const out = arrange(cards, 24, 560)
    assert.deepEqual(out.rises, [0, 0, 0, -136, 0])
    // the lower right is already under its own neighbour by more than the gap; the lowest edge is now 520
    assert.equal(out.slack, 40)
  })

  it('never lowers a card: a card already under its neighbour by less than the gap stays where it is', () => {
    const cards = [at(0, 300), at(0, 200), at(0, 200), at(210, 400), at(210, 400)]
    assert.deepEqual(arrange(cards, 24, 400).rises, [0, 0, 0, 0, 0])
  })

  it('gives back the room under the lowest card, and none when the floor is not below it', () => {
    const cards = [at(0, 500), at(0, 200), at(0, 200), at(300, 600), at(300, 600)]
    const out = arrange(cards, 20, 700)
    assert.deepEqual(out.rises, [0, 0, 0, -80, -80])
    assert.equal(out.slack, 180)
    assert.equal(arrange(cards, 20, 100).slack, 0)
  })

  it('rounds to whole pixels', () => {
    const out = arrange([at(0, 100), at(0, 100.4), at(0, 100), at(200.2, 300), at(200, 300)], 20, 400)
    assert.deepEqual(
      out.rises.map((r) => Number.isInteger(r)),
      [true, true, true, true, true],
    )
    assert.equal(out.rises[3], -80)
  })

  it('leaves a lower card alone when its upper card, or it, is missing', () => {
    const missing = arrange([at(0, 500), null, at(0, 200), at(400, 600), at(300, 500)], 24, 600)
    assert.deepEqual(missing.rises, [0, 0, 0, 0, -76])
    assert.deepEqual(arrange([at(0, 500), at(0, 200), at(0, 200), null], 24, 600).rises, [0, 0, 0, 0])
  })

  it('works with fewer than five cards, and with none', () => {
    assert.deepEqual(arrange([at(0, 100)], 24, 300), { rises: [0], slack: 200 })
    assert.deepEqual(arrange([], 24, 300), { rises: [], slack: 0 })
    assert.deepEqual(arrange([null, null], 24, 300), { rises: [0, 0], slack: 0 })
  })
})
