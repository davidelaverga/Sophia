import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { frameName, MEDIA_NOTE } from './media-view.ts'

describe('the Media words', () => {
  it('says the picture is simulated and not loaded', () => {
    assert.ok(MEDIA_NOTE.startsWith('simulated'))
  })
  it('names the frame by its alternative text', () => {
    assert.equal(frameName('The Finch home screen'), 'Picture: The Finch home screen')
  })
})
