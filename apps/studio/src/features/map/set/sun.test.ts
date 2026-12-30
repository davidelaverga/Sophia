import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { sunAt, type Sun } from './sun.ts'

const as = ({ by, much }: Sun) => (by === 'early' ? -much : much)

describe('where the sun is by the hour', () => {
  it('is noon’s at noon, and all of the early or the late one at their hours and beyond', () => {
    assert.equal(sunAt(12).much, 0)
    for (const hour of [5, 7.5]) assert.deepEqual(sunAt(hour), { by: 'early', much: 1 })
    for (const hour of [17, 19]) assert.deepEqual(sunAt(hour), { by: 'late', much: 1 })
  })

  it('goes so slowly that in ten minutes nobody sees it', () => {
    for (let hour = 6; hour < 20; hour += 1 / 6) {
      const [is, next] = [sunAt(hour), sunAt(hour + 1 / 6)]
      assert.ok(Math.abs(as(next) - as(is)) < 0.05, String(hour))
      assert.ok(as(next) >= as(is) - 1e-9, String(hour))
    }
  })
})
