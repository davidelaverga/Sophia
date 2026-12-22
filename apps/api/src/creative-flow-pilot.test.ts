import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { SignJWT } from 'jose'
import type pg from 'pg'
import { buildSignedApp } from './app.ts'
import { createActorVerifier } from './auth.ts'
import { creativeFlowPilotFromEnv } from './creative-flow-pilot.ts'

const scope = { actorId: randomUUID(), projectId: randomUUID(), conversationId: randomUUID() }
const env = {
  SOPHIA_CREATIVE_FLOW_PILOT_ACTOR_ID: scope.actorId,
  SOPHIA_CREATIVE_FLOW_PILOT_PROJECT_ID: scope.projectId,
  SOPHIA_CREATIVE_FLOW_PILOT_CONVERSATION_ID: scope.conversationId,
}
const start = {
  creativeFlowLiveWork: true,
  creativeFlowLiveResearch: true,
  managedExplore: true,
  sourcedExplore: true,
  nativeInteractive: true,
  nativeInteractiveRevision: true,
  founderBuildHandoff: true,
} as const
const issuer = 'http://127.0.0.1/auth/v1'
const secret = randomBytes(32).toString('base64url')
const verifyActor = createActorVerifier({ issuer, audience: 'authenticated', secret })
const bearer = async (id: string, guest = false) =>
  'Bearer ' +
  (await new SignJWT({
    role: 'authenticated',
    is_anonymous: guest,
    user_metadata: { full_name: 'Same Fictional Name' },
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(id)
    .setIssuer(issuer)
    .setAudience('authenticated')
    .setExpirationTime('5m')
    .sign(Buffer.from(secret)))

// Denied paths must not start a DB transaction or query the route's installation, much less write an admission.
function noDatabase() {
  let calls = 0
  const touched = () => {
    calls += 1
    throw new Error('Pilot denial used the database')
  }
  return { pool: { connect: touched, query: touched } as unknown as pg.Pool, calls: () => calls }
}

const project = `/api/v1/projects/${scope.projectId}`
const conversation = `/api/v1/conversations/${scope.conversationId}`
const session = `${project}/explore/sessions/${randomUUID()}`
const artifact = `${session}/versions/${randomUUID()}`
const transfer = `${session}/handoff/${randomUUID()}/transfers/${randomUUID()}`

test('pilot settings identify exactly one complete tuple and enabled standard startup requires it', () => {
  assert.equal(creativeFlowPilotFromEnv({}), null)
  assert.deepEqual(creativeFlowPilotFromEnv(env), scope)
  for (const name of Object.keys(env)) {
    for (const value of [undefined, '', 'Fictional Finch', `${randomUUID()},${randomUUID()}`]) {
      assert.throws(() => creativeFlowPilotFromEnv({ ...env, [name]: value }), /requires all three/)
    }
  }
  const { pool, calls } = noDatabase()
  for (const name of Object.keys(start)) {
    assert.throws(
      () => buildSignedApp({ pool, verifyActor, conversations: true, [name]: true }, null),
      /require a configured signed pilot scope/,
    )
  }
  assert.throws(() => buildSignedApp({ pool, verifyActor }, scope), /requires conversations/)
  assert.throws(
    () => buildSignedApp({ pool, verifyActor, conversations: true, creativeFlowResourceSimulation: true }, scope),
    /isolated local composition/,
  )
  assert.equal(calls(), 0)
})

test('signed Creator Flow routes deny direct requests outside the tuple before reaching any data or effects', async (t) => {
  const { pool, calls } = noDatabase()
  const app = buildSignedApp({ pool, verifyActor, conversations: true, ...start }, scope)
  t.after(() => app.close())
  const authorization = await bearer(scope.actorId)
  const other = await bearer(randomUUID())
  const guest = await bearer(scope.actorId, true)
  const otherProject = `/api/v1/projects/${randomUUID()}`
  const otherConversation = randomUUID()
  const request = async (method: 'GET' | 'PUT' | 'POST', url: string, token: string, payload?: object) => {
    const response = await app.inject({
      method,
      url,
      headers: { authorization: token, 'idempotency-key': randomUUID(), 'x-pilot-actor': scope.actorId },
      ...(payload ? { payload } : {}),
    })
    assert.equal(response.statusCode, 403, `${method} ${url}`)
    for (const id of Object.values(scope)) assert.ok(!response.body.includes(id))
  }
  assert.equal((await app.inject(project + '/creative-flow-pilot')).statusCode, 401)
  await request('GET', project + '/creative-flow-pilot', guest)
  await request('GET', project + '/creative-flow-pilot?actorId=' + scope.actorId, other)
  await request('GET', otherProject + '/creative-flow-pilot', authorization)
  await request('GET', otherProject + '/creative-flow-live-resources', authorization)
  await request('PUT', project + '/creative-flow-live-resources', other, { actorId: scope.actorId })
  await request('POST', conversation + '/creative-flow-live-ask', other, { actorId: scope.actorId })
  for (const action of ['creative-flow-live-ask', 'research/qualified']) {
    await request('POST', `/api/v1/conversations/${otherConversation}/${action}`, authorization, {
      conversationId: scope.conversationId,
    })
  }
  await request('POST', otherProject + '/native-interactive-runs', authorization, {})
  await request('POST', project + '/native-interactive-runs/sourced-eligibility', other, {})
  await request('GET', session + '/sourced-pair', other)
  await request('GET', artifact + '/source-package', other)
  for (const url of [
    artifact + '/feedback',
    artifact + '/revisions',
    artifact + '/preview-permits',
    session + '/approvals',
    transfer + '/returns',
  ]) {
    await request('POST', url, other, {})
  }
  await request('GET', artifact + '/work-question?conversationId=' + otherConversation, authorization)
  await request('POST', artifact + '/work-question', authorization, { conversationId: otherConversation })
  assert.equal(calls(), 0)
})

test('a standard server with pilot settings absent denies both discovery and signed Creator Flow readbacks', async (t) => {
  const { pool, calls } = noDatabase()
  const app = buildSignedApp({ pool, verifyActor, conversations: true }, null)
  t.after(() => app.close())
  const headers = { authorization: await bearer(scope.actorId) }
  for (const url of [
    project + '/creative-flow-pilot',
    project + '/native-interactive-runs/preflight',
    session,
    artifact + '/feedback',
  ]) {
    assert.equal((await app.inject({ url, headers })).statusCode, 404, url)
  }
  assert.equal(calls(), 0)
})
