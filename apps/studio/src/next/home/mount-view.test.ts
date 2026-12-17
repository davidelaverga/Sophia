import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { BACK_TO_ROOM, inCallWords, LOCKED_BODY, TODAYS_HOME } from './mount-view.ts'

describe('the words around the pilot’s Home', () => {
  it('names the call that is still going and the way back to it', () => {
    assert.equal(inCallWords('Finch'), 'In a call · Finch')
    assert.equal(BACK_TO_ROOM, 'Back to the room')
  })

  it('says why nothing is read while Personal is locked, and how to get today’s Home back', () => {
    assert.match(LOCKED_BODY, /locked/)
    assert.match(TODAYS_HOME, /today’s Home/)
  })
})
