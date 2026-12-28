import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shareOf, strokeAt } from './live-board-hand.ts'

test('she goes over all of a sheet, a row to the right and the next one back, with no jump', () => {
  assert.deepEqual(strokeAt(0), { x: 0, y: 0.125 })
  assert.deepEqual(strokeAt(1), { x: 0, y: 0.875 })
  let before = strokeAt(0)
  for (let i = 1; i <= 400; i += 1) {
    const now = strokeAt(i / 400)
    assert.ok(Math.abs(now.x - before.x) < 0.02 && Math.abs(now.y - before.y) <= 0.25, String(i))
    assert.ok(now.x >= 0 && now.x <= 1)
    before = now
  }
})

test('how far she is comes from what is written, and is never all of it before it is there', () => {
  assert.equal(shareOf(), 0)
  assert.ok(shareOf(9000) > 0.35 && shareOf(9000) < 0.5)
  assert.equal(shareOf(90_000), 0.95)
})
