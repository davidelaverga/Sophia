import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { DesignProgress, NativeTask, ResearchProgress } from '@sophia/contracts'
import { nativeDesignOutcome } from './native-design-outcome.ts'

describe('native static design completion', () => {
  it('uses the authorized reason when the completed Research handoff could never start HTML', () => {
    const reason = 'The HTML was not designed: no capture renderer was asking for work when the report was published'
    assert.deepEqual(nativeDesignOutcome('succeeded', { state: 'not_started', reason }, undefined), {
      message: `${reason}.`,
      clear: true,
    })
    assert.deepEqual(nativeDesignOutcome('succeeded', { state: 'not_started' }, undefined), {
      message: 'The static design didn’t start.',
      clear: true,
    })
  })

  it('can clear a terminal failed handoff even if there is no linked Design detail', () => {
    assert.deepEqual(nativeDesignOutcome('succeeded', { state: 'failed' }, undefined), {
      message: 'The static design wasn’t published.',
      clear: true,
    })
  })

  it('keeps ongoing, published and outcome-unknown work held across both generations of progress data', () => {
    const pending: readonly NonNullable<ResearchProgress['html']>['state'][] = ['requested', 'designing', 'published']
    for (const state of pending) assert.equal(nativeDesignOutcome('succeeded', { state }, undefined).clear, false)
    const active: readonly NativeTask['state'][] = ['pending', 'running', 'outcome_unknown', 'succeeded']
    for (const state of active) assert.equal(nativeDesignOutcome(state, undefined, undefined).clear, false)
    assert.equal(nativeDesignOutcome('outcome_unknown', { state: 'not_started' }, undefined).clear, false)
    const used: readonly DesignProgress['state'][] = ['designing', 'reviewing', 'published']
    for (const state of used) assert.equal(nativeDesignOutcome('succeeded', undefined, state).clear, false)
  })

  it('keeps explicit clear for terminal Research or linked Design failure, cancellation and supersession', () => {
    for (const state of ['failed', 'cancelled'] as const) {
      assert.equal(nativeDesignOutcome(state, undefined, undefined).clear, true)
    }
    for (const state of ['failed', 'cancelled', 'superseded'] as const) {
      assert.equal(nativeDesignOutcome('succeeded', undefined, state).clear, true)
    }
  })
})
