import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { prepareSupervisedLocalFinchAuthoring } from '../support/local-finch-authoring.mjs'

test('local Finch supervisor is off without an explicit mode', async () => {
  assert.equal(await prepareSupervisedLocalFinchAuthoring({}), null)
  assert.equal(await prepareSupervisedLocalFinchAuthoring({ mode: 'off' }), null)
})

test('local Finch supervisor rejects unqualified boot before serving', async () => {
  const local = {
    mode: 'local-deterministic-v1', apiUrl: 'http://127.0.0.1:49153',
    projectId: randomUUID(), runtimeId: randomUUID(), actorId: randomUUID(), conversationId: randomUUID(),
    expiresAt: Date.now() + 300_000, authorization: 'Bearer fixture',
  }
  await assert.rejects(prepareSupervisedLocalFinchAuthoring({ ...local, mode: 'on' }), /authority unavailable/)
  await assert.rejects(prepareSupervisedLocalFinchAuthoring({ ...local, apiUrl: 'https://remote.invalid' }), /loopback/)
  await assert.rejects(prepareSupervisedLocalFinchAuthoring({ ...local, authorization: undefined }), /authority unavailable/)
  await assert.rejects(prepareSupervisedLocalFinchAuthoring({ ...local, expiresAt: Date.now() }), /authority unavailable/)
  await assert.rejects(prepareSupervisedLocalFinchAuthoring(local), /active private deterministic sender/)
})
