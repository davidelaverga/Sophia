import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  BACK_TO_ROOM,
  inCallWords,
  LEAVE_CALL_FIRST,
  LOCK_NOW,
  LOCKED_BODY,
  readsNeeds,
  TODAYS_HOME,
  todaysHomeChoice,
} from './mount-view.ts'

describe('the words around the pilot’s Home', () => {
  it('names the call that is still going and the way back to it', () => {
    assert.equal(inCallWords('Finch'), 'In a call · Finch')
    assert.equal(BACK_TO_ROOM, 'Back to the room')
  })

  it('says why nothing is read while Personal is locked, and how to get today’s Home back', () => {
    assert.match(LOCKED_BODY, /locked/)
    assert.match(TODAYS_HOME, /today’s Home/)
  })

  it('offers the way back to today’s Home as a press, and while a call is live only as words (it reloads the page)', () => {
    assert.deepEqual(todaysHomeChoice(false), { kind: 'button', label: TODAYS_HOME })
    assert.deepEqual(todaysHomeChoice(true), { kind: 'words', text: 'Leave the call to go back to today’s Home' })
    assert.equal(LEAVE_CALL_FIRST, 'Leave the call to go back to today’s Home')
  })

  it('says Lock now as the places do', () => {
    assert.equal(LOCK_NOW, 'Lock now')
  })

  it('reads needs only where today’s Home serves them and the padlock is open', () => {
    assert.equal(readsNeeds(true, false), true)
    assert.equal(readsNeeds(false, false), false)
    assert.equal(readsNeeds(true, true), false)
  })
})
