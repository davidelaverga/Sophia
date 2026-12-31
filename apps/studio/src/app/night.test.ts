import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { nightOf } from './night.ts'

const at = (hour: number) => new Date(2026, 11, 28, hour)

describe('one night for all of the pilot', () => {
  it('goes by the hour while nobody chose', () => {
    assert.deepEqual(
      [5, 6, 12, 18, 19, 23].map((hour) => nightOf('hour', at(hour))),
      [true, false, false, false, true, true],
    )
  })
  it('is as it was chosen, at any hour', () => {
    assert.deepEqual([nightOf('dark', at(12)), nightOf('light', at(23))], [true, false])
  })
  it('follows the system where that was asked for', () => {
    assert.deepEqual([nightOf('system', at(12), false), nightOf('system', at(23), true)], [true, false])
  })
})
