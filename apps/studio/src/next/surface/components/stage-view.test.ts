import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { STAGE_WORDS, stageLabel } from './stage-view.ts'

describe('the StageList words', () => {
  it('says unknown as "not confirmed", and never as done', () => {
    assert.equal(STAGE_WORDS.unknown, 'not confirmed')
    assert.notEqual(STAGE_WORDS.unknown, STAGE_WORDS.done)
    assert.equal(new Set(Object.values(STAGE_WORDS)).size, 4)
  })

  it('reads a stage with its name, state and time', () => {
    assert.equal(stageLabel({ name: 'Built', state: 'unknown', at: null }), 'Built: not confirmed')
    assert.equal(stageLabel({ name: 'Designed', state: 'done', at: '9:40' }), 'Designed: done, 9:40')
  })
})
