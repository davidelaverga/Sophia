import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ago } from './ago.ts'

describe('how long ago', () => {
  it('is said in minutes for a while, by its hour that day, and by its day after that', () => {
    const now = new Date(2026, 11, 25, 21, 30)
    const at = (day: number, hour: number, minute: number) => ago(new Date(2026, 11, day, hour, minute), now)
    assert.deepEqual(
      [at(25, 21, 30), at(25, 21, 29), at(25, 21, 12), at(25, 9, 5), at(24, 23, 0), at(22, 21, 10)],
      ['just now', 'a minute ago', '18 minutes ago', 'at 09:05', 'on December 24', 'on December 22'],
    )
  })
})
