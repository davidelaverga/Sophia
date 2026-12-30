import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { pillWords, SENDING_WORDS } from './pill-view.ts'

describe('the PillButton words', () => {
  it('shows its label at rest and Sending… while busy', () => {
    assert.equal(pillWords('Approve B2', false), 'Approve B2')
    assert.equal(pillWords('Approve B2', true), SENDING_WORDS)
    assert.equal(SENDING_WORDS, 'Sending…')
  })
})
