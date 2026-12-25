import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { newReports, newsSaid } from './afar-news.ts'

describe('what is new, said from over the room', () => {
  it('that nothing is new is said only once all of it was read', () => {
    assert.equal(newsSaid({ count: 0, read: 'coming' }), null)
    assert.equal(newsSaid({ count: 2, read: 'coming' }), null)
    assert.equal(newsSaid({ count: 0, read: 'here' }), 'Nothing new since you last looked')
    assert.equal(newsSaid({ count: 0, read: 'failed' }), 'See Updates')
  })

  it('says how much there is, and of the shelves how many reports', () => {
    assert.equal(newsSaid({ count: 6, read: 'here' }), '6 new since you last looked')
    assert.equal(newsSaid({ count: 1, read: 'failed' }), '1 new since you last looked')
    assert.deepEqual([1, 2].map(newReports), ['1 new report', '2 new reports'])
  })
})
