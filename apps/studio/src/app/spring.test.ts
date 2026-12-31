import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { lapse, Spring } from './spring.ts'

before(() => {
  Object.assign(globalThis, { window: { matchMedia: () => ({ matches: false }) } })
})

describe('the time that what moves is told', () => {
  it('is never less than nothing, nor more than a stall is worth', () => {
    assert.equal(lapse(1016, 1000), 16)
    // A late page gives a frame the time it was meant for, before the last one looked at the clock.
    assert.equal(lapse(200, 1000), 0)
    assert.equal(lapse(9000, 1000), 50)
    assert.equal(lapse(9000, 1000, 200), 200)
  })
  it('a spring doesn’t go back in time: it isn’t thrown away from where it goes', () => {
    const s = new Spring(20, 62, 9.5).to(96)
    for (const dt of [0.016, -0.8, -1.4, 0.016]) s.step(dt)
    assert.ok(s.x >= 20 && s.x <= 96, String(s.x))
    for (let i = 0; i < 200; i += 1) s.step(0.016)
    assert.equal(Math.round(s.x), 96)
  })
})
