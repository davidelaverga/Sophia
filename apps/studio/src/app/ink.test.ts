import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { frontAt, paperAt } from './ink.ts'

const FAR = 1836
describe('ink over the page', () => {
  it('begins as nothing, only goes on, and has all of the page before its time is over', () => {
    assert.equal(frontAt(0, FAR), 0)
    let was = 0
    for (let k = 0.02; k <= 1.0001; k += 0.02) {
      const front = frontAt(Math.min(1, k), FAR)
      assert.ok(front > was)
      was = front
    }
    assert.ok(paperAt(frontAt(0.9, FAR)) > FAR)
  })
  it('has the page that comes under it, never ahead of it', () => {
    for (let k = 0; k <= 1; k += 0.05) {
      const front = frontAt(k, FAR)
      assert.ok(paperAt(front) >= 0 && (front === 0 || paperAt(front) < front))
    }
  })
})
