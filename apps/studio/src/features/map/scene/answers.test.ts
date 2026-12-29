import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LASTS, moodOf } from './answers.ts'

describe('her light, as what is asked goes', () => {
  it('is as she is where nothing is asked, and once what ended has been seen', () => {
    assert.deepEqual(moodOf(null, 5000), { size: 1, gives: 1 })
    assert.deepEqual(moodOf({ is: 'done', at: 0 }, LASTS.done + 1), { size: 1, gives: 1 })
  })
  it('breathes for as long as it is on its way, and begins from how she was', () => {
    assert.equal(moodOf({ is: 'works', at: 0 }, 0).size, 1)
    const all = Array.from({ length: 60 }, (_, i) => moodOf({ is: 'works', at: 0 }, i * 500).size)
    assert.ok(Math.max(...all) > 1.03 && Math.min(...all) < 0.97)
  })
  it('gives more as it got there, and less as it was lost', () => {
    assert.ok(moodOf({ is: 'done', at: 0 }, 60).gives > 1.5)
    assert.ok(moodOf({ is: 'lost', at: 0 }, 200).gives < 0.5)
  })
})
