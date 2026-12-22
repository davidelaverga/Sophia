import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { localFinchAuthority } from '../support/local-finch-authority.mjs'
import { prepareSupervisedLocalFinchAuthoring } from '../support/local-finch-authoring.mjs'

test('local Finch supervisor is off without an explicit mode', async () => {
  assert.equal(await prepareSupervisedLocalFinchAuthoring({}), null)
  assert.equal(await prepareSupervisedLocalFinchAuthoring({ mode: 'off' }), null)
})

test('local Finch supervisor rejects unqualified boot before serving', async () => {
  const local = {
    mode: 'local-deterministic-v1',
    apiUrl: 'http://127.0.0.1:49153',
    projectId: randomUUID(),
    runtimeId: randomUUID(),
    actorId: randomUUID(),
    conversationId: randomUUID(),
    expiresAt: Date.now() + 300_000,
    authorization: 'Bearer fixture',
  }
  await assert.rejects(prepareSupervisedLocalFinchAuthoring({ ...local, mode: 'on' }), /authority unavailable/)
  await assert.rejects(prepareSupervisedLocalFinchAuthoring({ ...local, apiUrl: 'https://remote.invalid' }), /loopback/)
  await assert.rejects(
    prepareSupervisedLocalFinchAuthoring({ ...local, authorization: undefined }),
    /authority unavailable/,
  )
  await assert.rejects(
    prepareSupervisedLocalFinchAuthoring({ ...local, expiresAt: Date.now() }),
    /authority unavailable/,
  )
  await assert.rejects(prepareSupervisedLocalFinchAuthoring(local), /active private deterministic sender/)
})

test('the supervisor authority accepts only dedicated disposable verifier credentials', () => {
  assert.throws(
    () => localFinchAuthority('postgres://fixture-owner:fictional@127.0.0.1:49153/sophia_t_111111111111'),
    /restricted verifier login/,
  )
  assert.throws(
    () =>
      localFinchAuthority(
        'postgres://finch_verifier_111111111111:fictional@remote.invalid:49153/sophia_t_111111111111',
      ),
    /disposable TCP loopback database/,
  )
})

const localLinux = process.platform === 'linux' && process.arch === 'x64' && process.getuid() !== 0
test(
  'the confined authoring mode refuses unsupported systems before any bridge startup',
  {
    skip: localLinux && 'Linux x64 uses the actual confinement preflight',
  },
  async () => {
    await assert.rejects(
      prepareSupervisedLocalFinchAuthoring({
        mode: 'local-confined-linux-v1',
      }),
      /CF-I18 Linux x64 confinement is unavailable/,
    )
  },
)
