import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { EXPIRED_NOTE, expiredRow, HELD_MS, LET_GO, LET_GO_HELD, UNDO } from './home-view.ts'
import { UNDO_HOLD, UNDO_MS } from '../../features/resources/undo-hold.ts'

describe('an expired row’s note and press', () => {
  it('offers to let it go, with why it is still here', () => {
    assert.deepEqual(expiredRow(false), { note: EXPIRED_NOTE, press: LET_GO })
  })

  it('while that is held, says it was let go and offers the way back in the press’s place', () => {
    assert.deepEqual(expiredRow(true), { note: LET_GO_HELD, press: UNDO })
    assert.notEqual(expiredRow(true).press, expiredRow(false).press)
  })

  it('names the way back as the Studio does, and offers it as long', () => {
    assert.equal(UNDO, UNDO_HOLD.act)
    assert.equal(HELD_MS, UNDO_MS)
  })
})
