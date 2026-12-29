import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AT_REST } from './alive.ts'
import { ALONE, asleep, dozes } from './dozing.ts'

/** So long alone, by steps of a tenth of a second. */
const after = (is: number, alone: number, night: boolean, ms: number) => {
  let much = is
  for (let t = 0; t < ms; t += 100) much = dozes(much, alone, night, 100)
  return much
}

describe('one’s own figure while one is away', () => {
  it('nods off once it is alone for long, sooner once it is dark', () => {
    assert.equal(after(0, ALONE.day - 1, false, 9000), 0)
    assert.equal(after(0, ALONE.day + 1, false, 9000), 1)
    assert.equal(after(0, ALONE.night + 1, false, 9000), 0)
    assert.equal(after(0, ALONE.night + 1, true, 9000), 1)
  })
  it('wakes much sooner than it falls asleep', () => {
    assert.ok(after(0, ALONE.day + 1, false, 300) < 0.2)
    assert.equal(after(1, 0, false, 300), 0)
  })
  it('sleeps with its head down and its eyes shut, and is itself awake', () => {
    const { pose, up } = asleep({ ...AT_REST, yaw: 0.5 }, 1, 1000)
    assert.ok(pose.blink > 0.8 && pose.pitch > 0.15 && pose.yaw === 0 && Math.abs(up) < 0.01)
    const awake = { ...AT_REST, yaw: 0.5 }
    assert.deepEqual(asleep(awake, 0, 1000), { pose: awake, up: 0 })
  })
})
