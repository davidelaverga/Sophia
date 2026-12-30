import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isOther, NO_TINT, tintOf } from './tint.ts'

/** So many dots of each colour, one after another, as a canvas has them. */
const dots = (...all: [n: number, red: number, green: number, blue: number][]) =>
  all.flatMap(([n, ...rgb]) => Array.from({ length: n }, () => [...rgb, 255]).flat())

describe('what colour a shared screen lights the room in', () => {
  it('is none for a page of text, for a dark one and for nothing', () => {
    assert.ok(tintOf(dots([90, 255, 255, 255], [10, 30, 30, 34]))[3] < 0.05)
    assert.ok(tintOf(dots([100, 0, 0, 0]))[3] === 0)
    assert.deepEqual(tintOf([]), NO_TINT)
  })

  it('is its own, as light as it can be', () => {
    const [red, green, blue, much] = tintOf(dots([100, 20, 60, 200]))
    assert.equal(blue, 1)
    assert.ok(red < 0.2 && green < 0.4)
    assert.equal(much, 1)
  })

  it('is seen on a page that is mostly white, and less than where it is all there is', () => {
    const some = tintOf(dots([85, 255, 255, 255], [15, 240, 90, 40]))
    assert.ok(some[0] === 1 && some[2] < some[0])
    assert.ok(some[3] > 0.3 && some[3] < 1, String(some[3]))
  })

  it('is another only where one would see it', () => {
    const page = tintOf(dots([85, 255, 255, 255], [15, 240, 90, 40]))
    assert.equal(isOther(page, tintOf(dots([86, 255, 255, 255], [15, 240, 90, 40]))), false)
    assert.equal(isOther(page, tintOf(dots([85, 255, 255, 255], [15, 40, 90, 240]))), true)
  })
})
