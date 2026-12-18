import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { localCreativeFlowFromEnv } from './local-creative-flow.ts'

const listen = { host: '127.0.0.1', port: 8787 }
const issuer = 'http://127.0.0.1:8082/auth/v1'
const local = {
  SOPHIA_LOCAL_CREATIVE_FLOW: 'finch-v1',
  SOPHIA_API_DATABASE_URL: 'postgresql://fixture:password@127.0.0.1:5441/finch',
  SOPHIA_CONVERSATIONS: 'on',
  SOPHIA_CONVERSATION_INPUT_ADDRESSING: 'on',
  SUPABASE_JWT_ISSUER: issuer,
  SUPABASE_JWT_SECRET: randomBytes(32).toString('base64url'),
  STUDIO_ORIGINS: 'http://127.0.0.1:4180',
  SOPHIA_MANAGED_EXPLORE_PREVIEW_ORIGIN: 'https://localhost:4181',
}
const profile = {
  syntheticSourceBoundWork: true,
  creativeFlowResourceSimulation: true,
  creativeFlowAskSimulation: true,
  nativeInteractive: true,
  nativeInteractiveRevision: true,
}
const nativeOnly = { ...local, SOPHIA_LOCAL_CREATIVE_FLOW: 'finch-native-v1' }
const signedPilot = { ...local, SOPHIA_LOCAL_CREATIVE_FLOW: 'finch-pilot-v1' }

test('Finch composes only the existing local features with either explicit signing mode', () => {
  assert.deepEqual(localCreativeFlowFromEnv(local, listen), profile)
  assert.deepEqual(
    localCreativeFlowFromEnv(
      { ...local, SUPABASE_JWT_SECRET: undefined, SUPABASE_JWKS_URL: issuer + '/.well-known/jwks.json' },
      { ...listen, port: 0 },
    ),
    profile,
  )
  assert.equal(localCreativeFlowFromEnv({ NODE_ENV: 'production' }, { ...listen, host: '0.0.0.0' }), undefined)
  assert.equal(localCreativeFlowFromEnv({ ...local, SOPHIA_LOCAL_CREATIVE_FLOW: 'off' }, listen), undefined)
})

test('native-only Finch enables both native admissions without Work or Resources simulation', () => {
  const nativeProfile = { nativeInteractive: true, nativeInteractiveRevision: true }
  assert.deepEqual(localCreativeFlowFromEnv(nativeOnly, listen), nativeProfile)
  assert.deepEqual(
    localCreativeFlowFromEnv(
      { ...nativeOnly, SUPABASE_JWT_SECRET: undefined, SUPABASE_JWKS_URL: issuer + '/.well-known/jwks.json' },
      listen,
    ),
    nativeProfile,
  )
})

test('local signed Finch selects both Prototype admissions without the Work simulation', () => {
  assert.deepEqual(localCreativeFlowFromEnv(signedPilot, listen), {
    nativeInteractive: true,
    nativeInteractiveRevision: true,
    signedPrototypePilot: true,
  })
})

test('Finch refuses remote, ambiguous, or mixed configuration before using external services', () => {
  const mismatches: Array<[string, string | undefined]> = [
    ['SOPHIA_LOCAL_CREATIVE_FLOW', 'on'],
    ['NODE_ENV', 'production'],
    ['RENDER_GIT_COMMIT', 'fictional'],
    ['VERCEL', '1'],
    ['SOPHIA_API_DATABASE_URL', 'postgres://fixture:fictional@db.example.invalid:5432/finch'],
    ['SOPHIA_API_DATABASE_URL', 'postgres://fixture:fictional@127.0.0.1:5432/finch?host=remote.invalid'],
    ['SOPHIA_API_DATABASE_URL', 'postgres://fixture@127.0.0.1:5432/finch'],
    ['SOPHIA_API_DATABASE_URL', 'postgres://fixture:fictional@127.0.0.1/finch'],
    ['SUPABASE_JWT_ISSUER', 'http://127.0.0.1.example.invalid:8082/auth/v1'],
    ['SUPABASE_JWKS_URL', issuer + '/.well-known/jwks.json'],
    ['SUPABASE_JWT_SECRET', 'short'],
    ['STUDIO_ORIGINS', 'http://127.0.0.1:4180, https://studio.example.invalid'],
    ['STUDIO_ORIGINS', '*'],
    ['STUDIO_URL', 'http://localhost:4190'],
    ['SOPHIA_MANAGED_EXPLORE_PREVIEW_ORIGIN', 'https://preview.example.invalid'],
    ['SOPHIA_MANAGED_EXPLORE_PREVIEW_ORIGIN', 'http://localhost:4181'],
    ['SOPHIA_MANAGED_EXPLORE_PREVIEW_ORIGIN', 'https://127.0.0.1:4181'],
    ['LIVEKIT_URL', 'https://media.example.invalid'],
    ['LIVEKIT_API_SECRET', 'unused-test-value'],
    ['OPENAI_RESEARCH_API_KEY', 'unused-test-value'],
    ['SOPHIA_MANAGED_EXPLORE_WORKER', 'send'],
    ['SOPHIA_OWNER_RUNNER_DISPATCH', 'send'],
    ['SOPHIA_COMPANION', 'live'],
    ['SOPHIA_MEDIA_BRIDGE_TOKEN_SHA256', 'f'.repeat(64)],
    ['SOPHIA_STORAGE_S3_ENDPOINT', 'http://127.0.0.1:9000'],
    ['HTTPS_PROXY', 'http://127.0.0.1:8080'],
    ['PGHOST', 'example.invalid'],
    ['SOPHIA_CONVERSATIONS', undefined],
    ['SOPHIA_CONVERSATION_INPUT_ADDRESSING', 'replay'],
  ]
  for (const env of [local, nativeOnly, signedPilot]) {
    for (const [name, value] of mismatches) {
      assert.throws(
        () => localCreativeFlowFromEnv({ ...env, [name]: value }, listen),
        /SOPHIA_LOCAL_CREATIVE_FLOW/,
        name,
      )
    }
    for (const host of ['0.0.0.0', '::', 'example.invalid', 'localhost']) {
      assert.throws(() => localCreativeFlowFromEnv(env, { ...listen, host }), /loopback HOST/)
    }
  }
  assert.throws(
    () =>
      localCreativeFlowFromEnv(
        { ...local, SUPABASE_JWT_SECRET: undefined, SUPABASE_JWKS_URL: 'https://remote.invalid/jwks' },
        listen,
      ),
    /local JWKS/,
  )
  assert.throws(() => localCreativeFlowFromEnv({ ...local, SUPABASE_JWT_ISSUER: 'invalid-private-value' }, listen), {
    message: 'SOPHIA_LOCAL_CREATIVE_FLOW requires a valid SUPABASE_JWT_ISSUER',
  })
})
