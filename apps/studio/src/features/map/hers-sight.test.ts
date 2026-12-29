import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { wayIn } from './hers-sight.ts'

describe('what she speaks of is brought into sight', () => {
  it('stays where it is while most of it is seen', () => {
    assert.equal(wayIn({ top: 200, bottom: 300 }, 140, 700), 0)
    assert.equal(wayIn({ top: 640, bottom: 740 }, 140, 710), 0)
    assert.equal(wayIn({ top: 120, bottom: 220 }, 140, 700), 0)
  })
  it('comes up by no more than it takes, and down as well', () => {
    assert.equal(wayIn({ top: 1459, bottom: 1510 }, 140, 700), -(1510 + 32 - 700))
    assert.equal(wayIn({ top: -300, bottom: -200 }, 140, 700), 140 + 18 + 300)
  })
  it('has its top in sight where all of it doesn’t go in', () => {
    assert.equal(wayIn({ top: 900, bottom: 1900 }, 140, 700), -(900 - 140 - 18))
  })
})
