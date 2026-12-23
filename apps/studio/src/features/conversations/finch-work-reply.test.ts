import assert from 'node:assert/strict'
import { test } from 'node:test'
import { finchReplyTeamOnly, isFinchReplyScope, workReplyReadiness } from './finch-work-reply.ts'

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
