import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ApiError } from '../../../api/client.ts'
import type { ShownTurn } from '../../../api/personal.ts'
import { isThere, whyOf } from './use-sent.ts'

const turn = (seq: number, text: string, author: 'person' | 'sophia' = 'person') => ({ seq, text, author }) as ShownTurn

describe('why a message isn’t with her', () => {
  it('is told apart: refused, broken off, or by a session that is over', () => {
    assert.equal(whyOf(new ApiError(500, 'internal', 'x', 'never')), 'refused')
    assert.equal(whyOf(new ApiError(0, 'outcome_unknown', 'x', 'same_admission_key')), 'unconfirmed')
    assert.equal(whyOf(new ApiError(401, 'unauthenticated', 'x', 'reauthorize')), 'ended')
    assert.equal(whyOf(new Error('x')), 'refused')
  })

  it('is left to where it is said, for a space that was emptied or where she can’t answer', () => {
    assert.equal(whyOf(new ApiError(409, 'request_erased', 'x', 'never')), null)
    const none = 'Sophia can’t answer here yet. Nothing was kept.'
    assert.equal(whyOf(new ApiError(503, 'unavailable', none, 'never')), null)
  })

  it('knows one that got there after all by its words, and only after it went', () => {
    const missed = { text: 'Yes', after: 3 }
    assert.equal(isThere([turn(2, 'Yes'), turn(3, 'And?', 'sophia')], missed), false)
    assert.equal(isThere([turn(2, 'Yes'), turn(4, 'Yes', 'sophia')], missed), false)
    assert.equal(isThere([turn(2, 'Yes'), turn(4, 'Yes')], missed), true)
  })
})
