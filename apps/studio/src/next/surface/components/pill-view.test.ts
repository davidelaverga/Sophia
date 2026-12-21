import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AGAIN_WORDS, pillWords, SENDING_WORDS } from './pill-view.ts'

describe('the PillButton words', () => {
  it('shows its label at rest and Sending… while busy', () => {
    assert.equal(pillWords('Approve B2', false), 'Approve B2')
    assert.equal(pillWords('Approve B2', true), SENDING_WORDS)
    assert.equal(SENDING_WORDS, 'Sending…')
  })

  it('says Try again where the press may be made again, and Sending… once it is', () => {
    assert.equal(pillWords('Mark seen', false, true), AGAIN_WORDS)
    assert.equal(AGAIN_WORDS, 'Try again')
    assert.equal(pillWords('Mark seen', true, true), SENDING_WORDS)
  })
})
