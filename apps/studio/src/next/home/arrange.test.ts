import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { arrange, glidesOf, UPPER_OF } from './arrange.ts'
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

const places = (entries: Record<string, [number, number]>) =>
  new Map(Object.entries(entries).map(([id, [left, top]]) => [id, { left, top }]))

describe('the cards that glide when the cards change', () => {
  it('glides a card that stayed and stands elsewhere, from where it stood', () => {
    const before = places({ a: [0, 0], b: [0, 300], c: [400, 0] })
    const now = places({ a: [0, 0], c: [0, 300] })
    assert.deepEqual(glidesOf(before, now), [{ id: 'c', dx: 400, dy: -300 }])
  })

  it('glides nothing while the same cards stand: a resize or a card that grew only redraws', () => {
    const before = places({ a: [0, 0], b: [0, 300] })
    assert.deepEqual(glidesOf(before, places({ a: [0, 0], b: [0, 340] })), [])
  })

  it('leaves a card that just arrived to its own entrance, and glides those it moved', () => {
    const before = places({ a: [0, 0], b: [0, 300] })
    const now = places({ new: [0, 0], a: [0, 200], b: [0, 500] })
    assert.deepEqual(glidesOf(before, now), [
      { id: 'a', dx: 0, dy: -200 },
      { id: 'b', dx: 0, dy: -200 },
    ])
  })

  it('does not count a step under two pixels as travel, nor anything on the first arrangement', () => {
    assert.deepEqual(glidesOf(places({ a: [0, 0], b: [0, 300] }), places({ a: [0, 1] })), [])
    assert.deepEqual(glidesOf(places({}), places({ a: [0, 0] })), [])
  })
})

it('the same cards in another order did change: the person moved one, and both are seen to travel', () => {
  const before = new Map([
    ['a', { left: 0, top: 0 }],
    ['b', { left: 300, top: 0 }],
  ])
  const now = new Map([
    ['b', { left: 0, top: 0 }],
    ['a', { left: 300, top: 0 }],
  ])
  assert.deepEqual(glidesOf(before, now), [
    { id: 'b', dx: 300, dy: 0 },
    { id: 'a', dx: -300, dy: 0 },
  ])
  // The same order, moved by a resize: nothing slides.
  const resized = new Map([
    ['a', { left: 10, top: 0 }],
    ['b', { left: 320, top: 0 }],
  ])
  assert.deepEqual(glidesOf(before, resized), [])
})
