import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ACTION_NAMES, ACTIONS, actionInput, isActionName, resolveAction, resolveTarget } from './actions.ts'

const candidates = [{ id: 'approval-wanted:7f3a0c1e' }, { id: 'reply:5d21c8a0' }]

describe('the action vocabulary', () => {
  it('has the twelve names of the contract, each with words and a record flag', () => {
    assert.deepEqual(
      [...ACTION_NAMES],
      [
        'openFocus',
        'closeFocus',
        'openRecord',
        'markSeen',
        'letIn',
        'joinRoom',
        'openApproval',
        'approveVersion',
        'sendToBuild',
        'pinComment',
        'regenerate',
        'tryAgain',
      ],
    )
    for (const name of ACTION_NAMES) {
      assert.ok(ACTIONS[name].words.length > 10, name)
      assert.equal(typeof ACTIONS[name].changesRecord, 'boolean')
    }
    assert.equal(Object.keys(ACTIONS).length, 12)
  })

  it('marks the writes and the one action not served in this pilot', () => {
    const writes = ACTION_NAMES.filter((n) => ACTIONS[n].changesRecord)
    assert.deepEqual(writes, ['markSeen', 'letIn', 'approveVersion', 'sendToBuild', 'pinComment', 'tryAgain'])
    assert.deepEqual(
      ACTION_NAMES.filter((n) => !ACTIONS[n].served),
      ['regenerate'],
    )
  })

  it('knows a name only when it is one of the twelve', () => {
    assert.equal(isActionName('markSeen'), true)
    for (const other of ['', 'MarkSeen', 'setState', 'constructor', 'toString', 7, null, undefined, {}]) {
      assert.equal(isActionName(other), false, typeof other)
    }
  })
})

describe('an action resolves its target from the candidate, not from the spec', () => {
  const id = 'approval-wanted:7f3a0c1e'

  it('hands the handler only the action and the card’s candidate id', () => {
    assert.deepEqual(actionInput({ action: 'approveVersion' }, id), { action: 'approveVersion', candidateId: id })
  })

  it('drops every parameter a spec supplies, whatever it is called', () => {
    const asked = {
      action: 'approveVersion',
      params: { candidateId: 'reply:5d21c8a0', versionId: 'B9', projectId: 'other' },
      candidateId: 'reply:5d21c8a0',
      target: 'reply:5d21c8a0',
    }
    assert.deepEqual(actionInput(asked, id), { action: 'approveVersion', candidateId: id })
    assert.deepEqual(Object.keys(actionInput(asked, id) ?? {}).toSorted(), ['action', 'candidateId'])
  })

  it('finds the candidate by the card’s id and no other', () => {
    assert.equal(resolveTarget(id, candidates), candidates[0])
    assert.equal(resolveTarget('reply:5d21c8a0', candidates), candidates[1])
    assert.equal(resolveTarget('approval-wanted:gone', candidates), null)
    assert.equal(resolveTarget(id, []), null)
  })

  it('resolves a spec binding that tries to name another candidate to the card’s own', () => {
    const hit = resolveAction({ action: 'approveVersion', params: { candidateId: 'reply:5d21c8a0' } }, id, candidates)
    assert.equal(hit?.candidate, candidates[0])
    assert.equal(hit?.input.candidateId, id)
  })

  it('resolves nothing for an unknown action, a missing candidate or a non-binding', () => {
    assert.equal(resolveAction({ action: 'wipe' }, id, candidates), null)
    assert.equal(resolveAction({ action: 'openFocus' }, 'nope', candidates), null)
    for (const bad of [null, undefined, 'openFocus', 4, [], {}]) assert.equal(resolveAction(bad, id, candidates), null)
  })
})
