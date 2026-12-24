import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ASIDE_WHO } from './aside-view.ts'

describe('the aside’s mark', () => {
  it('says in words that only this person sees it', () => {
    assert.equal(ASIDE_WHO, 'Only you see this')
  })
})
