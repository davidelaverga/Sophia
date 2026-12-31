// The line of who one could be (lineup.ts): it goes round, it is let go to the one it was going to, and it comes to rest.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { heldAt, letGo, offOf, oneAt, placeOf, sprung, standsAt } from './lineup.ts'
import { anyLook } from './look.ts'
import { coloursOf, onOf, optionsOf, PARTS } from './parts.ts'

describe('the line of who one could be', () => {
  it('has the middle one whole, and those beside it smaller the farther', () => {
    assert.deepEqual(standsAt(0), { x: 0, size: 1, there: 1 })
    const sizes = [0, 1, 2, 3].map((n) => standsAt(n).size)
    assert.deepEqual(
      sizes,
      sizes.toSorted((a, b) => b - a),
    )
    assert.equal(standsAt(-1).x, -standsAt(1).x)
    assert.equal(standsAt(9).there, 0)
  })

  it('goes round with three or more, and has two ends with two', () => {
    assert.deepEqual([oneAt(8, 8), oneAt(-1, 8), oneAt(3, 2), oneAt(-1, 2)], [0, 7, 1, 0])
    assert.equal(offOf(7, 0, 8).off, -1)
    assert.equal(offOf(1, 0, 2).off, 1)
  })

  it('shows nobody where they go from one end to the other', () => {
    assert.equal(offOf(4, 0, 8).there, 0)
    assert.equal(offOf(2, 0, 4).there, 0)
    assert.equal(offOf(1, 0, 3).there, 1)
  })

  it('goes to one by the shorter way', () => {
    assert.equal(placeOf(7, 0, 8), -1)
    assert.equal(placeOf(0, 7, 8), 8)
    assert.equal(placeOf(1, 0, 2), 1)
  })

  it('gives a little past an end, and is let go to the one it was going to', () => {
    assert.ok(heldAt(1.8, 2) < 1.45)
    assert.equal(heldAt(5.5, 8), 5.5)
    assert.equal(letGo({ at: 1.3, speed: 4 }, 8), 2)
    assert.equal(letGo({ at: 1.3, speed: 4 }, 2), 1)
  })

  it('comes to rest where it was told, however late a frame is', () => {
    let is = { at: 0, speed: 0 }
    for (let n = 0; n < 60; n += 1) is = sprung(is, 3, n % 9 === 0 ? 400 : 16)
    assert.deepEqual(is, { at: 3, speed: 0 })
  })
})

describe('the parts of a figure', () => {
  it('knows which of each someone has, and puts on what is picked', () => {
    const look = anyLook(() => 0.4)
    for (const part of PARTS)
      optionsOf(part).forEach(({ wears }, i) => assert.equal(onOf(part, { ...look, ...wears }), i, part))
  })

  it('has colours only for what has one', () => {
    const look = anyLook(() => 0.4)
    assert.equal(coloursOf('hair', { ...look, hair: 'none' }), null)
    assert.equal(coloursOf('hair', { ...look, hair: 'scarf' })?.name, 'Headscarf color')
    assert.equal(coloursOf('clothes', look)?.of, 'colour')
    assert.equal(coloursOf('skin', look), null)
  })
})
