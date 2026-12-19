import assert from 'node:assert/strict'
import { test } from 'node:test'
import type pg from 'pg'
import { buildApp } from './app.ts'
import { createActorVerifier } from './auth.ts'
import { creativeFlowLiveWorkFromEnv } from './creative-flow-live.ts'

test('live Work requires its own opt-in and cannot share a simulation composition', () => {
  for (const setting of [undefined, '', 'off']) assert.equal(creativeFlowLiveWorkFromEnv(setting), undefined)
  assert.equal(creativeFlowLiveWorkFromEnv('on'), true)
  assert.throws(() => creativeFlowLiveWorkFromEnv('finch-v1'), /on, off or unset/)

  // Misconfiguration is rejected before the app uses the pool or the verifier.
  const pool = {} as pg.Pool
  const verifyActor = createActorVerifier({
    issuer: 'http://127.0.0.1/auth/v1',
    audience: 'authenticated',
    secret: 'Synthetic unit verifier, never used to sign or authenticate',
  })
  assert.throws(() => buildApp({ pool, verifyActor, creativeFlowLiveWork: true }), /requires conversations/)
  for (const simulation of [{ creativeFlowResourceSimulation: true }, { creativeFlowAskSimulation: true }] as const) {
    assert.throws(
      () => buildApp({ pool, verifyActor, conversations: true, creativeFlowLiveWork: true, ...simulation }),
      /separate composition from simulation/,
    )
  }
})
