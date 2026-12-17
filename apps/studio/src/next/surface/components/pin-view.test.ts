import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { markerName, markerTip, stateWord } from './pin-view.ts'

describe('the PinNote words', () => {
  it('says resolved or not resolved in a word', () => {
    assert.equal(stateWord(true), 'Resolved')
    assert.equal(stateWord(false), 'Not resolved')
  })

  it('names the marker by note, author, version and state', () => {
    assert.equal(
      markerName({ index: 2, author: 'Mara', versionLabel: 'B2', resolved: true }),
      'Note 2, Mara, B2, resolved',
    )
    assert.equal(
      markerName({ index: 1, author: 'Ines', versionLabel: 'B2', resolved: false }),
      'Note 1, Ines, B2, not resolved',
    )
  })

  it('says what pressing the marker does', () => {
    assert.equal(markerTip(false), 'Select note')
    assert.equal(markerTip(true), 'Deselect note')
  })
})
