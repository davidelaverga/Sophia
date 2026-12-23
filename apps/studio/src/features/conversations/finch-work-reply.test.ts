import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  finchReplyTeamOnly,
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
