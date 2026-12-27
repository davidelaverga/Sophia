import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  finchReplyTeamOnly,
  finchDiscovery,
  FINCH_WORK_REPLY_READY,
  FINCH_WORK_REPLY_ONLY,
  isFinchReplyScope,
  plainFinchAsk,
  sameFinchWork,
  workReplyReadiness,
} from './finch-work-reply.ts'

test('scoped ordinary Work selects the same recipient capability only after an exact current match', () => {
  const incumbent = { state: 'available' } as const
  assert.equal(isFinchReplyScope('replies_not_enabled'), false)
  assert.equal(workReplyReadiness(incumbent, false, false), incumbent)
  assert.equal(isFinchReplyScope('finch_work_reply_ready'), true)
  assert.equal(isFinchReplyScope('finch_work_reply_only'), true)
  const wrongOrStaleWork = workReplyReadiness(incumbent, true, false)
  assert.deepEqual(wrongOrStaleWork, { state: 'unavailable', reason: 'finch_work_reply_only' })
  assert.equal(finchReplyTeamOnly(wrongOrStaleWork), true)
  assert.equal(finchReplyTeamOnly(workReplyReadiness(incumbent, true, true)), false)
})

test('only an exact held actor, project and Work can be recovered', () => {
  const original = { actorId: 'owner', projectId: 'project', conversationId: 'work' }
  assert.equal(sameFinchWork(original, { ...original }), true)
  assert.equal(sameFinchWork(undefined, original), false)
  assert.equal(sameFinchWork(original, { ...original, actorId: 'other' }), false)
  assert.equal(sameFinchWork(original, { ...original, projectId: 'other' }), false)
  assert.equal(sameFinchWork(original, { ...original, conversationId: 'other' }), false)
})

test('the recovery marker is reserved for ordinary Sophia replies', () => {
  const ask = { text: 'original', askSophia: true }
  assert.equal(plainFinchAsk(ask), true)
  assert.equal(plainFinchAsk({ ...ask, askSophia: false }), false)
  assert.equal(plainFinchAsk({ ...ask, addressingVersion: 1 }), false)
  assert.equal(plainFinchAsk({ ...ask, replyToMessageId: 'another message' }), false)
  assert.equal(plainFinchAsk({ ...ask, artifactVersionId: 'another version' }), false)
  assert.equal(plainFinchAsk({ ...ask, simulationSelection: 'simulated' }), false)
  assert.equal(
    plainFinchAsk({ ...ask, liveSelection: { projectId: 'p', resourceId: 'r', selectionRevision: '1:1' } }),
    false,
  )
})

test('retained B2 discovery is independent of reply hints and cannot unlock held replies', () => {
  const input = {
    reason: 'replies_not_enabled',
    recovering: true,
    active: true,
    reviewEnabled: true,
    adminWriter: true,
    selected: true,
  }
  for (const reason of [undefined, null, 'replies_not_enabled']) {
    assert.deepEqual(finchDiscovery({ ...input, reason }), {
      finchScope: false,
      recover: false,
      review: true,
      checking: true,
    })
  }
  for (const field of ['active', 'reviewEnabled', 'adminWriter', 'selected']) {
    assert.equal(finchDiscovery({ ...input, [field]: false }).checking, false)
  }
  const ordinary = { ...input, reviewEnabled: false, adminWriter: false, reason: FINCH_WORK_REPLY_ONLY }
  assert.deepEqual(finchDiscovery(ordinary), { finchScope: true, recover: true, review: false, checking: true })
  assert.equal(finchDiscovery({ ...ordinary, recovering: false }).checking, false)
  assert.equal(finchDiscovery({ ...ordinary, recovering: false, reason: FINCH_WORK_REPLY_READY }).checking, true)
})
