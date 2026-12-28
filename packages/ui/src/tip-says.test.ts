import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isSaid } from './tip-says.ts'

describe('what a tip says over a control that has words', () => {
  it('isn’t said again where the control says it, also with something besides', () => {
    assert.equal(isSaid('Brief', 'Brief'), true)
    assert.equal(isSaid('Chat', 'Chat 3'), true)
    assert.equal(isSaid('Settings…', 'Settings'), true)
    assert.equal(isSaid('Camera off', ' Camera\n off '), true)
  })
  it('is said where it tells more, or something else, or the control is only an icon', () => {
    assert.equal(isSaid('Turn your camera on', 'Camera off'), false)
    assert.equal(isSaid('Brief', ''), false)
    assert.equal(isSaid('Chat', 'Chatter'), false)
    assert.equal(isSaid('Close', 'Close the call'), true)
  })
})
