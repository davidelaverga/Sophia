import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isNewYear, moonAt } from './moon.ts'

/** How far from a phase, the short way round, in days. */
const off = (at: string, phase: number) => {
  const by = Math.abs(moonAt(new Date(at)) - phase)
  return Math.min(by, 1 - by) * 29.53
}

describe('the moon in the window', () => {
  it('is new at an eclipse of the sun, and full at one of the moon', () => {
    // 12 August 2026 and 3 March 2026.
    assert.ok(off('2026-08-12T17:46:00Z', 0) < 0.8)
    assert.ok(off('2026-03-03T11:34:00Z', 0.5) < 0.8)
  })
  it('has fireworks under it as the year begins, and on no other night', () => {
    assert.ok(isNewYear(new Date(2026, 11, 31, 23, 59)) && isNewYear(new Date(2027, 0, 1, 0, 5)))
    assert.ok(!isNewYear(new Date(2026, 11, 31, 22, 0)) && !isNewYear(new Date(2027, 0, 1, 0, 30)))
  })
})
