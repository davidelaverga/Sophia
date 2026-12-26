import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { timeLeft } from './time-left.ts'

const NOW = Date.parse('2026-12-21T12:00:00Z')
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString()

describe('what is left of the time a need gives', () => {
  it('goes from all of it to none', () => {
    assert.equal(timeLeft({ at: at(0), expiresAt: at(60) }, NOW), 1)
    assert.equal(timeLeft({ at: at(-45), expiresAt: at(15) }, NOW), 0.25)
  })

  it('is never more than all of it, when the two clocks differ', () => {
    assert.equal(timeLeft({ at: at(5), expiresAt: at(60) }, NOW), 1)
  })

  it('is none without a deadline, past it, or with times that cannot be read', () => {
    assert.equal(timeLeft({ at: at(-5), expiresAt: null }, NOW), null)
    assert.equal(timeLeft({ at: at(-60), expiresAt: at(-1) }, NOW), null)
    assert.equal(timeLeft({ at: 'soon', expiresAt: at(5) }, NOW), null)
    assert.equal(timeLeft({ at: at(9), expiresAt: at(5) }, NOW), null)
  })
})
