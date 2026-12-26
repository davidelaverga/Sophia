// Crossing by distance (crossing.ts): what is checked is that nobody leaves by chance, and that who means to does.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { crossed, LET_GO, partOf, pinchOf, STILL, turned, type Pull } from './crossing.ts'

interface Step {
  by: number
  after: number
  edge?: boolean
}

/** So many steps, each so long after the last; from a moment at which nothing was going on. */
function turn(from: Pull, steps: readonly Step[], begins = 10_000) {
  let [pull, now] = [from, begins]
  const parts: number[] = []
  for (const { by, after, edge = true } of steps) {
    now += after
    pull = turned(pull, { by, edge, now })
    parts.push(partOf(pull))
    if (partOf(pull) === 1) break
  }
  return { pull, now, parts, crosses: partOf(pull) === 1 }
}
const steps = (n: number, by: number, after: number, edge = true): Step[] =>
  Array.from({ length: n }, () => ({ by, after, edge }))

describe('crossing from one place to the next', () => {
  it('takes a few steps of a wheel, fast or slow, and never one', () => {
    for (const after of [16, 120, 300]) {
      assert.equal(turn(STILL, steps(4, 100, after)).crosses, true, `every ${String(after)} ms`)
      assert.equal(turn(STILL, steps(2, 100, after)).crosses, false)
    }
    assert.equal(turn(STILL, [{ by: 5000, after: 16 }]).crosses, false)
  })

  it('stops at the edge a turn that comes from before it, however much it has left', () => {
    const swipe = [...steps(12, 60, 16, false), ...steps(80, 60, 16)]
    const { crosses, pull, now } = turn(STILL, swipe)
    assert.equal(crosses, false)
    assert.equal(partOf(pull), 0)
    // The next one, from the edge, is meant.
    assert.equal(turn(pull, steps(12, 60, 16), now + 400).crosses, true)
  })

  it('is let go of by waiting, and by turning the other way', () => {
    const half = turn(STILL, steps(2, 100, 60))
    assert.ok(partOf(half.pull) > 0.5)
    assert.equal(turn(half.pull, steps(2, 100, 60), half.now + LET_GO).crosses, false)
    assert.equal(turn(half.pull, steps(2, -100, 60), half.now).crosses, false)
  })

  it('takes one place at a time: what is left of the turn does nothing in the next', () => {
    let pull = crossed(10_000)
    for (let now = 10_016; now < 14_000; now += 16) {
      pull = turned(pull, { by: 80, edge: true, now })
      assert.ok(pull.rest && partOf(pull) === 0, String(now))
    }
    const next = turn(pull, steps(4, 100, 60), 14_400)
    assert.equal(next.crosses, true)
    assert.equal(next.pull.rest, false)
  })

  it('goes with two fingers that close to about half, and not with ones that open', () => {
    assert.equal(pinchOf(300, 160), 1)
    assert.ok(pinchOf(300, 240) > 0 && pinchOf(300, 240) < 0.5)
    assert.equal(pinchOf(300, 400), 0)
  })
})
