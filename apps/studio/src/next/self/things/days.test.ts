import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { dayAt, shortDay, tracksOf } from './days.ts'

describe('how wide the days are', () => {
  it('is the same for each where there are few', () => {
    const { share } = tracksOf(3, (day) => day === 1)
    assert.deepEqual(
      share.map((one) => one.toFixed(3)),
      ['0.333', '0.333', '0.333'],
    )
  })
  it('is more for those that matter where there are many, and all of them fill it', () => {
    const { share, before } = tracksOf(9, (day) => [0, 6, 7].includes(day))
    assert.ok((share[0] ?? 0) > (share[1] ?? 1) * 2)
    assert.ok(Math.abs(share.reduce((sum, one) => sum + one, 0) - 1) < 1e-9)
    assert.equal(before[0], 0)
    assert.ok(Math.abs((before[8] ?? 0) + (share[8] ?? 0) - 1) < 1e-9)
  })
  it('says which day a hand is over, also past the last', () => {
    const tracks = tracksOf(9, (day) => [0, 6, 7].includes(day))
    for (let day = 0; day < 9; day++) {
      const middle = (tracks.before[day] ?? 0) + (tracks.share[day] ?? 0) / 2
      assert.equal(dayAt(tracks, middle), day)
    }
    assert.equal(dayAt(tracks, 1.4), 8)
    assert.equal(dayAt(tracks, -0.2), 0)
  })
  it('has a short name of its own', () => assert.deepEqual(shortDay('Saturday 9'), ['Saturday', 'Sat', '9']))
})
