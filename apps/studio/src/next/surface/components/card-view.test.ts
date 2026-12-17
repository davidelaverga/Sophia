import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CLOSE_WORDS, EVIDENCE_MEANING, EVIDENCE_WORDS, OPEN_WORDS } from './card-view.ts'

describe('the Card words', () => {
  it('labels all three evidence levels, each differently and each explained', () => {
    assert.deepEqual(Object.values(EVIDENCE_WORDS), ['live', 'replayed', 'simulated'])
    assert.equal(new Set(Object.values(EVIDENCE_MEANING)).size, 3)
    assert.ok(EVIDENCE_MEANING.simulated.includes('not a real record'))
  })

  it('names the opener and the closer by what they do', () => {
    assert.equal(OPEN_WORDS, 'Open')
    assert.equal(CLOSE_WORDS, 'Close')
  })
})
