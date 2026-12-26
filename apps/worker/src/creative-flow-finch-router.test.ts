import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import type { IncomingMessage } from 'node:http'
import https from 'node:https'
import { Readable } from 'node:stream'
import { test, type TestContext } from 'node:test'
import type pg from 'pg'
import { finchPilotResponses } from './creative-flow-finch-pilot-responses.ts'
import type { PrivateFinchSenderSession } from './creative-flow-finch-private.ts'
import { createPrivateFinchRouter, type FinchSupervisorObservation } from './creative-flow-finch-router.ts'
import { b1Tools, b2Tools } from './creative-flow-finch-tool-vectors.ts'
import {
  finchModel,
  finchPhase,
  finchProvider,
  finchSha,
  finchToolSchemaDigest,
  type FinchPhase,
  type FundedFinchCallBinding,
  type FundedFinchSettlement,
} from './creative-flow-finch-wire.ts'

const clock = Date.parse('2026-12-14T12:00:00Z')
const expiresAt = new Date(clock + 60_000).toISOString()
const archive = '3445b68a70424a47ec79009017c5e24869a36d30fae832752a01a89ded35fa0c'
const responseId = 'resp_FictionalFinch'
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const signal = new AbortController().signal
const denied = /Private Finch routing refused/

function requestBinding(phase: FinchPhase, body: string): FundedFinchCallBinding {
  const offset = phase === 'b1' ? 0 : 20
  const attemptId = id(offset + 5)
  return {
    phase,
    stage: 'prototype',
    routeId: finchPhase[phase].routeId,
    provider: finchProvider,
    model: finchModel,
    expiresAt,
    tokenSha256: 'a'.repeat(64),
    executorDigest: 'b'.repeat(64),
    runtimeUnitId: 'fictional-finch',
    bridgeInstanceId: id(offset + 1),
    projectId: id(2),
    nativeResourceId: id(3),
    payerResourceId: id(4),
    attemptId,
    nativeSessionId: 'sophia-' + attemptId,
    commandId: id(offset + 6),
    authorityEpoch: 1,
    revisionBindingSha256: phase === 'b2' ? 'c'.repeat(64) : null,
    maxCalls: 2,
    maxOutputTokens: 64,
    callId: 'llm-' + id(offset + 11),
    ordinal: 1,
    nativeReservationId: id(offset + 12),
    requestSha256: finchSha(body),
    inputBound: 16_896,
    boundMicros: 42_880,
  }
}

function privatePool(
  binding: FundedFinchCallBinding,
  approval: PrivateFinchSenderSession['approval'],
  events: string[],
): pg.Pool {
  const { callId, nativeReservationId, requestSha256, projectId, payerResourceId, boundMicros } = binding
  const { approvalRef, ownerId, payerAccountId, vaultRef, providerOrg, providerProject } = approval
  const claimId = id(36)
  const receipt = { callId, nativeReservationId, requestSha256 }
  const client = {
    query: (sql: string, args?: readonly unknown[]) => {
      if (sql.includes('LEFT JOIN pg_proc')) {
        assert.deepEqual(args?.slice(1), [approval.senderLogin, approval.senderRoleOid])
        return Promise.resolve({ rows: [{ ready: true }] })
      }
      if (sql.includes('SELECT sophia.claim_creative_flow_finch_send(')) {
        events.push('claim')
        return Promise.resolve({
          rows: [
            {
              result: {
                ...receipt,
                projectId,
                payerResourceId,
                boundMicros,
                expiresAt,
                approvalRef,
                ownerId,
                payerAccountId,
                vaultRef,
                providerOrg,
                providerProject,
                claimId,
                operationId: id(37),
                taskId: id(38),
              },
            },
          ],
        })
      }
      if (sql.includes('SELECT sophia.authorize_creative_flow_finch_send(')) {
        events.push('authorize')
        return Promise.resolve({ rows: [{ ready: true }] })
      }
      if (sql.includes('SELECT sophia.record_creative_flow_finch_outcome(')) {
        events.push('record')
        assert.equal(args?.[0], claimId)
        const settled = String(args?.[1]).includes('"outcome":"settled"')
        return Promise.resolve({
          rows: [
            {
              result: settled
                ? { ...receipt, outcome: 'settled', providerRequestId: responseId, costMicros: 1023 }
                : { ...receipt, outcome: 'uncertain' },
            },
          ],
        })
      }
      return Promise.resolve({ rows: [] })
    },
    release: () => undefined,
  }
  return { connect: () => Promise.resolve(client) } as unknown as pg.Pool
}

function fixture(phase: FinchPhase) {
  const stop = new AbortController()
  const hostStop = new AbortController()
  const peer = Object.freeze({})
  const tools = phase === 'b1' ? b1Tools : b2Tools
  const body = JSON.stringify({
    model: finchModel,
    input: [{ role: 'developer', content: 'Use only released fictional Finch sources.' }],
    tools,
    reasoning: { effort: 'medium' },
    store: false,
    stream: false,
    parallel_tool_calls: false,
    service_tier: 'default',
    max_output_tokens: 64,
  })
  const binding = requestBinding(phase, body)
  const approval = {
    ...binding,
    stop: signal,
    maxInputBytes: 16_384,
    framingTokens: 512,
    timeoutMs: 2000,
    ownerId: id(7),
    payerAccountId: id(8),
    vaultRef: id(9),
    providerOrg: 'org_finch',
    providerProject: 'proj_finch',
    approvalRef: id(phase === 'b1' ? 10 : 30),
    bundleSha256: archive,
    toolSchemaSha256: finchToolSchemaDigest(tools),
    senderLogin: 'fixture_finch',
    senderRoleOid: 123,
  }
  const events: string[] = []
  const enrollment = {
    nativeGrantId: id(phase === 'b1' ? 13 : 33),
    hostProofSha256: 'd'.repeat(64),
    session: {
      approval,
      privateSender: privatePool(binding, approval, events),
      vaultSource: 'fictional-finch',
      vault: {
        name: 'fictional-finch',
        read(request) {
          events.push('vault')
          return Promise.resolve({ ...request, sourceName: 'fictional-finch', credential: 'fixture-only-not-a-key' })
        },
      },
      journal: { write: () => Promise.resolve(true) },
    } satisfies PrivateFinchSenderSession,
  }
  const observation: FinchSupervisorObservation = {
    peer,
    scope: binding,
    actorId: approval.ownerId,
    nativeGrantId: enrollment.nativeGrantId,
    payerAccountId: approval.payerAccountId,
    approvalRef: approval.approvalRef,
    bundleSha256: archive,
    toolSchemaSha256: approval.toolSchemaSha256,
    delivered: true,
    stop: stop.signal,
    host: {
      proofSha256: enrollment.hostProofSha256,
      verifiedAt: new Date(clock).toISOString(),
      expiresAt,
      stop: hostStop.signal,
    },
  }
  return { peer, binding, body, enrollment, observation, events, stop, hostStop }
}

function simulatedTransport(t: TestContext) {
  const payload = {
    id: responseId,
    model: finchModel,
    service_tier: 'default',
    status: 'completed',
    output: [
      {
        type: 'function_call',
        status: 'completed',
        name: 'interactive_read_input',
        call_id: 'fc_finch',
        arguments: '{}',
      },
    ],
    usage: {
      input_tokens: 321,
      output_tokens: 22,
      total_tokens: 343,
      input_tokens_details: { cached_tokens: 0, cache_write_tokens: 321 },
    },
  }
  const dial = t.mock.method(
    https,
    'request',
    (options: https.RequestOptions, receive: (response: IncomingMessage) => void) => {
      assert.equal(options.hostname, 'api.openai.com')
      assert.equal(options.method, 'POST')
      const request = new EventEmitter()
      return Object.assign(request, {
        end() {
          const stream = Readable.from([Buffer.from(JSON.stringify(payload))])
          const incoming = Object.assign(stream, {
            statusCode: 200,
            headers: { 'content-type': 'application/json' },
            complete: true,
          })
          queueMicrotask(() => receive(incoming as unknown as IncomingMessage))
        },
      })
    },
  )
  return { dial, payload }
}

for (const phase of ['b1', 'b2'] as const) {
  test(`binds the real private sender for ${phase} and preserves exact late accounting after Stop`, async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: clock })
    const f = fixture(phase)
    const { dial, payload } = simulatedTransport(t)
    const router = createPrivateFinchRouter({
      verifyAttempt: (peer, attempt) =>
        Promise.resolve(peer === f.peer && attempt === f.binding.attemptId ? f.observation : null),
    })
    await router.enroll(f.peer, f.enrollment, signal)
    const send = { ...f.binding, body: f.body }
    const live = await router.dispatch(f.peer, send, signal)
    assert.deepEqual(live.response, payload)
    assert.deepEqual(f.events, ['claim', 'vault', 'authorize'])
    await assert.rejects(router.dispatch(f.peer, send, signal), denied)
    await assert.rejects(router.dispatch({}, send, signal), denied)

    f.stop.abort()
    await assert.rejects(router.dispatch(f.peer, { ...send, ordinal: 2 }, signal), denied)
    const settlement: FundedFinchSettlement = {
      ...f.binding,
      outcome: 'settled',
      providerRequestId: responseId,
      costMicros: 1023,
      usage: { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 321, outputTokens: 22, totalTokens: 343 },
    }
    await assert.rejects(router.settle({}, settlement, signal), denied)
    await assert.rejects(router.settle(f.peer, { ...settlement, nativeReservationId: id(80) }, signal), denied)
    const receipt = await router.settle(f.peer, settlement, signal)
    assert.equal(receipt.outcome, 'settled')
    assert.deepEqual(await router.settle(f.peer, settlement, signal), receipt)
    assert.deepEqual(f.events, ['claim', 'vault', 'authorize', 'record'])
    assert.equal(dial.mock.callCount(), 1)
  })
}

test('refuses missing host proof, wrong grant, archive, closure, tool, bridge and attempt at enrollment', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: clock })
  const f = fixture('b1')
  const { dial } = simulatedTransport(t)
  let observed: FinchSupervisorObservation | null = null
  const router = createPrivateFinchRouter({ verifyAttempt: () => Promise.resolve(observed) })
  for (const candidate of [
    null,
    { ...f.observation, host: { ...f.observation.host, proofSha256: 'f'.repeat(64) } },
    { ...f.observation, host: { ...f.observation.host, expiresAt: new Date(clock).toISOString() } },
    { ...f.observation, nativeGrantId: id(80) },
    { ...f.observation, delivered: false },
    { ...f.observation, actorId: id(80) },
    { ...f.observation, bundleSha256: 'f'.repeat(64) },
    { ...f.observation, toolSchemaSha256: 'f'.repeat(64) },
    { ...f.observation, scope: { ...f.binding, executorDigest: 'f'.repeat(64) } },
    { ...f.observation, scope: { ...f.binding, bridgeInstanceId: id(80) } },
    { ...f.observation, scope: { ...f.binding, attemptId: id(80) } },
    { ...f.observation, scope: { ...f.binding, phase: 'b2' as const } },
  ]) {
    observed = candidate
    await assert.rejects(router.enroll(f.peer, f.enrollment, signal), denied)
  }
  assert.equal(dial.mock.callCount(), 0)
  assert.deepEqual(f.events, [])
})

test('binding and peer cannot cross active phase attempts, and a lost live observation fences the original attempt', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: clock })
  const b1 = fixture('b1')
  const b2 = fixture('b2')
  const { dial } = simulatedTransport(t)
  const observed = new Map([
    [b1.peer, b1.observation],
    [b2.peer, b2.observation],
  ])
  const router = createPrivateFinchRouter({
    verifyAttempt: (peer, attempt) => {
      const current = observed.get(peer)
      return Promise.resolve(current?.scope.attemptId === attempt ? current : null)
    },
  })
  await router.enroll(b1.peer, b1.enrollment, signal)
  await router.enroll(b2.peer, b2.enrollment, signal)
  await assert.rejects(router.enroll(b1.peer, b1.enrollment, signal), denied)
  await assert.rejects(router.dispatch(b1.peer, { ...b2.binding, body: b2.body }, signal), denied)
  await assert.rejects(router.dispatch(b2.peer, { ...b1.binding, body: b1.body }, signal), denied)
  const send = { ...b2.binding, body: b2.body }
  for (const mutated of [
    { ...send, commandId: b1.binding.commandId },
    { ...send, nativeSessionId: b1.binding.nativeSessionId },
    { ...send, bridgeInstanceId: b1.binding.bridgeInstanceId },
    { ...send, authorityEpoch: 2 },
    { ...send, revisionBindingSha256: 'e'.repeat(64) },
    { ...send, phase: 'b1' as const },
  ]) {
    await assert.rejects(router.dispatch(b2.peer, mutated, signal), denied)
  }
  observed.delete(b2.peer)
  await assert.rejects(router.dispatch(b2.peer, send, signal), denied)
  observed.set(b2.peer, b2.observation)
  await assert.rejects(router.dispatch(b2.peer, send, signal), denied)
  b1.hostStop.abort()
  await assert.rejects(router.dispatch(b1.peer, { ...b1.binding, body: b1.body }, signal), denied)
  assert.deepEqual([...b1.events, ...b2.events], [])
  assert.equal(dial.mock.callCount(), 0)
})

test('revocation while awaiting the verifier prevents a late observation from starting a send', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: clock })
  const f = fixture('b1')
  const { dial } = simulatedTransport(t)
  const late = Promise.withResolvers<FinchSupervisorObservation>()
  let verifying = false
  const router = createPrivateFinchRouter({
    verifyAttempt: () => (verifying ? late.promise : Promise.resolve(f.observation)),
  })
  await router.enroll(f.peer, f.enrollment, signal)
  verifying = true
  const send = { ...f.binding, body: f.body }
  const inFlight = router.dispatch(f.peer, send, signal)
  f.hostStop.abort()
  await assert.rejects(inFlight, denied)
  late.resolve(f.observation)
  await assert.rejects(router.settle(f.peer, { ...f.binding, outcome: 'uncertain' }, signal), denied)
  assert.deepEqual(f.events, [])
  assert.equal(dial.mock.callCount(), 0)
})

test('a bridge already pinned to one child cannot be enrolled for a different child', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: clock })
  const b1 = fixture('b1')
  const b2 = fixture('b2')
  const scope = { ...b2.observation.scope, bridgeInstanceId: b1.binding.bridgeInstanceId }
  const approval = { ...b2.enrollment.session.approval, bridgeInstanceId: scope.bridgeInstanceId }
  const enrollment = { ...b2.enrollment, session: { ...b2.enrollment.session, approval } }
  const router = createPrivateFinchRouter({
    verifyAttempt: (peer) => Promise.resolve(peer === b1.peer ? b1.observation : { ...b2.observation, scope }),
  })
  await router.enroll(b1.peer, b1.enrollment, signal)
  await assert.rejects(router.enroll(b2.peer, enrollment, signal), denied)
  assert.deepEqual([...b1.events, ...b2.events], [])
})

test('failed sender construction leaves both the bridge and peer free for valid enrollment', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: clock })
  const b1 = fixture('b1')
  const b2 = fixture('b2')
  const alternatePeer = Object.freeze({})
  const router = createPrivateFinchRouter({
    verifyAttempt: (peer, attemptId) => {
      const observation = attemptId === b1.binding.attemptId ? b1.observation : b2.observation
      return Promise.resolve({ ...observation, peer })
    },
  })

  await assert.rejects(
    router.enroll(
      b1.peer,
      { ...b1.enrollment, session: { ...b1.enrollment.session, vaultSource: 'wrong-fixture' } },
      signal,
    ),
    /Private Finch sender refused/,
  )
  await router.enroll(alternatePeer, b1.enrollment, signal)
  await router.enroll(b1.peer, b2.enrollment, signal)
})

test('Sol requires an independent current model witness before enrollment and every dispatch', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: clock })
  const f = fixture('b1')
  const { model } = finchPilotResponses
  const enrollment = {
    ...f.enrollment,
    session: {
      ...f.enrollment.session,
      approval: { ...f.enrollment.session.approval, model },
    },
  }
  let observation = f.observation
  const router = createPrivateFinchRouter({ verifyAttempt: () => Promise.resolve(observation) })
  await assert.rejects(router.enroll(f.peer, enrollment, signal), denied)
  observation = { ...observation, model }
  await router.enroll(f.peer, enrollment, signal)
  await assert.rejects(router.dispatch(f.peer, { ...f.binding, body: f.body }, signal), denied)
  const body = f.body.replace(finchModel, model)
  observation = { ...observation, model: finchModel }
  await assert.rejects(
    router.dispatch(f.peer, { ...f.binding, model, body, requestSha256: finchSha(body) }, signal),
    denied,
  )
  assert.deepEqual(f.events, [])
})
