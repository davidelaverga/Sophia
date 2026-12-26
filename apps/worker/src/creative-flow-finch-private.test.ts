import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import type pg from 'pg'
import { finchPilotResponses } from './creative-flow-finch-pilot-responses.ts'
import { loopbackResponses } from './creative-flow-openai-fixture.ts'
import { bindOpenAIResponses, openAIResponsesEndpoint } from './creative-flow-openai-http.ts'
import {
  createPrivateFinchSender,
  type FinchEdgeEvidence,
  type PrivateFinchSenderSession,
} from './creative-flow-finch-private.ts'
import { b1Tools, b2Tools } from './creative-flow-finch-tool-vectors.ts'
import {
  finchModel,
  finchPilotPrototypeResponsesBody,
  finchPhase,
  finchProvider,
  finchSha,
  finchToolSchemaDigest,
  type FinchPhase,
  type FundedFinchCallBinding,
  type FundedFinchModel,
  type FundedFinchSettlement,
} from './creative-flow-finch-wire.ts'

const clock = Date.parse('2026-12-14T12:00:00Z')
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const expiresAt = new Date(clock + 60_000).toISOString()
const key = 'synthetic-finch-vault-only'
const responseId = 'resp_FictionalFinch'
const approvalHash = {
  b1: '9de988db26ef7e75ab5d1503cc9d66eece4b687c496f1a9a7fa937055724a3e5',
  b2: '8c2de50f5bbff059da40aa6064df6539d74b0b01779bdb1e3538d5951ce604c9',
}
const artifact = 'f4795fe1274f8b479387183a67f851d6aa90c5a2121e7d0a3f8c154ad80b78cd'

function approvedBody(phase: FinchPhase, model: FundedFinchModel = finchModel) {
  return {
    model,
    input: [{ role: 'developer', content: 'Use only released fictional Finch sources. 🐦' }],
    tools: phase === 'b1' ? b1Tools : b2Tools,
    reasoning: { effort: 'medium' },
    store: false,
    stream: false,
    parallel_tool_calls: false,
    service_tier: 'default',
    max_output_tokens: 64,
  }
}

function providerResponse(inputTokens = 321, model: FundedFinchModel = finchModel) {
  return {
    id: responseId,
    model,
    service_tier: 'default',
    status: 'completed',
    output: [
      {
        type: 'function_call',
        status: 'completed',
        name: 'interactive_read_input',
        call_id: 'fc_fixture',
        arguments: '{}',
      },
    ],
    usage: {
      input_tokens: inputTokens,
      output_tokens: 22,
      total_tokens: inputTokens + 22,
      input_tokens_details: { cached_tokens: 0, cache_write_tokens: 321 },
    },
  }
}

function approval(phase: FinchPhase, stop: AbortSignal): PrivateFinchSenderSession['approval'] {
  return {
    phase,
    stop,
    expiresAt,
    tokenSha256: 'a'.repeat(64),
    executorDigest: 'b'.repeat(64),
    runtimeUnitId: 'fictional-runtime',
    bridgeInstanceId: id(1),
    projectId: id(2),
    nativeResourceId: id(3),
    payerResourceId: id(4),
    attemptId: id(5),
    nativeSessionId: 'sophia-' + id(5),
    commandId: id(6),
    authorityEpoch: 0,
    revisionBindingSha256: phase === 'b2' ? 'c'.repeat(64) : null,
    maxCalls: 2,
    maxOutputTokens: 64,
    maxInputBytes: 16_384,
    framingTokens: 512,
    timeoutMs: 2000,
    ownerId: id(7),
    payerAccountId: id(8),
    vaultRef: id(9),
    providerOrg: 'org_finch',
    providerProject: 'proj_finch',
    approvalRef: id(10),
    bundleSha256: artifact,
    toolSchemaSha256: approvalHash[phase],
    senderLogin: 'fixture_finch',
    senderRoleOid: 123,
  }
}

function callBinding(phase: FinchPhase, body: string, model: FundedFinchModel = finchModel): FundedFinchCallBinding {
  const {
    stop: _stop,
    maxInputBytes: _bytes,
    framingTokens: _framing,
    timeoutMs: _timeout,
    ownerId: _owner,
    payerAccountId: _payer,
    vaultRef: _vault,
    providerOrg: _org,
    providerProject: _project,
    approvalRef: _approval,
    bundleSha256: _bundle,
    toolSchemaSha256: _tools,
    senderLogin: _login,
    senderRoleOid: _oid,
    ...pins
  } = approval(phase, new AbortController().signal)
  return {
    ...pins,
    stage: 'prototype',
    routeId: finchPhase[phase].routeId,
    provider: finchProvider,
    model,
    callId: 'llm-' + id(11),
    ordinal: 1,
    nativeReservationId: id(12),
    requestSha256: finchSha(body),
    inputBound: 16_896,
    boundMicros: 42_880,
  }
}

function settlement(binding: FundedFinchCallBinding): Extract<FundedFinchSettlement, { outcome: 'settled' }> {
  return {
    ...binding,
    outcome: 'settled',
    providerRequestId: responseId,
    costMicros: 1023,
    usage: { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 321, outputTokens: 22, totalTokens: 343 },
  }
}

type Mode =
  | 'normal'
  | 'stale'
  | 'used'
  | 'wrong login'
  | 'wrong payer'
  | 'wrong approval'
  | 'missing approval'
  | 'overage'
  | 'wrong model'
function mockPool(
  binding: FundedFinchCallBinding,
  body: string,
  a: ReturnType<typeof approval>,
  mode: Mode,
  events: string[],
) {
  const { tokenSha256, runtimeUnitId, bridgeInstanceId, ...scope } = binding
  const exact = { ...scope, requestBytes: Buffer.byteLength(body) }
  const auth = [Buffer.from(tokenSha256, 'hex'), runtimeUnitId, bridgeInstanceId]
  const claimId = id(13)
  let transaction = ''
  const claimed = (args?: readonly unknown[]) => {
    assert.deepEqual(args, [...auth, JSON.stringify(exact)])
    transaction = 'claim'
    events.push(transaction)
    return Promise.resolve({
      rows: [
        {
          result:
            mode === 'used'
              ? null
              : {
                  claimId,
                  ...(mode !== 'missing approval' && {
                    approvalRef: mode === 'wrong approval' ? id(17) : a.approvalRef,
                  }),
                  operationId: id(14),
                  taskId: id(15),
                  expiresAt,
                  projectId: a.projectId,
                  payerResourceId: a.payerResourceId,
                  payerAccountId: a.payerAccountId,
                  ownerId: a.ownerId,
                  vaultRef: mode === 'wrong payer' ? id(16) : a.vaultRef,
                  providerOrg: a.providerOrg,
                  providerProject: a.providerProject,
                  requestSha256: binding.requestSha256,
                  boundMicros: binding.boundMicros,
                  callId: binding.callId,
                  nativeReservationId: binding.nativeReservationId,
                },
        },
      ],
    })
  }
  const recorded = (args?: readonly unknown[]) => {
    transaction = 'record'
    events.push(transaction)
    const positive = mode === 'normal'
    const outcome = positive ? 'settled' : 'uncertain'
    assert.deepEqual(args, [
      claimId,
      JSON.stringify(
        positive
          ? {
              responseId,
              model: binding.model,
              serviceTier: 'default',
              inputTokens: 321,
              cachedTokens: 0,
              cacheWriteTokens: 321,
              outputTokens: 22,
              totalTokens: 343,
              costMicros: 1023,
              outcome,
              requestSha256: binding.requestSha256,
            }
          : { outcome, requestSha256: binding.requestSha256 },
      ),
    ])
    return Promise.resolve({
      rows: [
        {
          result: {
            callId: binding.callId,
            nativeReservationId: binding.nativeReservationId,
            requestSha256: binding.requestSha256,
            outcome,
            ...(positive && { providerRequestId: responseId, costMicros: 1023 }),
          },
        },
      ],
    })
  }
  const client = {
    query: (sql: string, args?: readonly unknown[]) => {
      if (sql === 'BEGIN') transaction = ''
      if (sql === 'COMMIT' && transaction) events.push(transaction + '-commit')
      if (sql.includes('LEFT JOIN pg_proc')) {
        assert.match(String(args?.[0]), /^sophia\.(claim|authorize|record)_creative_flow_finch_/)
        assert.deepEqual(args?.slice(1), [a.senderLogin, a.senderRoleOid])
        return Promise.resolve({ rows: [{ ready: mode !== 'wrong login' }] })
      }
      if (sql.includes('SELECT sophia.claim_creative_flow_finch_send(')) return claimed(args)
      if (sql.includes('SELECT sophia.authorize_creative_flow_finch_send(')) {
        assert.deepEqual(args, [...auth, claimId, JSON.stringify(exact)])
        transaction = 'authorize'
        events.push(transaction)
        return Promise.resolve({ rows: [{ ready: mode !== 'stale' }] })
      }
      if (sql.includes('SELECT sophia.record_creative_flow_finch_outcome(')) return recorded(args)
      return Promise.resolve({ rows: [] })
    },
    release: () => undefined,
  }
  return { connect: () => Promise.resolve(client) } as unknown as pg.Pool
}

async function fixture(t: TestContext, phase: FinchPhase, mode: Mode = 'normal', model?: FundedFinchModel) {
  t.mock.timers.enable({ apis: ['Date'], now: clock })
  const stop = new AbortController()
  const a = { ...approval(phase, stop.signal), ...(model && { model }) }
  const body = JSON.stringify(approvedBody(phase, model))
  const binding = callBinding(phase, body, model)
  const events: string[] = []
  const journal: FinchEdgeEvidence[] = []
  const { observed, dial } = await loopbackResponses(t, (res) => {
    events.push('socket')
    res
      .writeHead(200, { 'content-type': 'application/json' })
      .end(
        JSON.stringify(
          providerResponse(mode === 'overage' ? 16_897 : 321, mode === 'wrong model' ? finchModel : model),
        ),
      )
  })
  const sender = createPrivateFinchSender({
    approval: a,
    privateSender: mockPool(binding, body, a, mode, events),
    vaultSource: 'fictional-finch',
    vault: {
      name: 'fictional-finch',
      read: (request) => {
        events.push('vault')
        assert.equal(request.vaultRef, a.vaultRef)
        assert.equal(request.operationId, id(14))
        assert.equal(request.claimId, id(13))
        return Promise.resolve({ ...request, sourceName: 'fictional-finch', credential: key })
      },
    },
    journal: {
      write: (snapshot) => {
        journal.push(snapshot)
        events.push(snapshot.settledClosure ? 'closure-proof' : snapshot.observed ? 'evidence' : 'hold')
        return Promise.resolve(true)
      },
    },
  })
  return { sender, binding, body, events, dial, observed, journal, stop }
}

for (const phase of ['b1', 'b2'] as const) {
  test(`binds the measured ${phase} schema and settles independently correlated evidence once`, async (t) => {
    assert.equal(finchToolSchemaDigest(approvedBody(phase).tools), approvalHash[phase])
    const f = await fixture(t, phase)
    const signal = f.stop.signal
    const dispatched = await f.sender.dispatch({ ...f.binding, body: f.body }, signal)
    assert.deepEqual(dispatched.response, providerResponse())
    assert.equal(f.observed[0]?.body, f.body)
    assert.equal(f.observed[0]?.headers.authorization, 'Bearer ' + key)
    assert.deepEqual(f.events, [
      'claim',
      'claim-commit',
      'hold',
      'vault',
      'authorize',
      'authorize-commit',
      'socket',
      'evidence',
    ])
    const outcome = settlement(f.binding)
    await assert.rejects(f.sender.settle({ ...outcome, costMicros: 1024 }, signal), /Private Finch sender refused/)
    assert.equal(f.events.includes('record'), false)
    const receipt = await f.sender.settle(outcome, signal)
    assert.deepEqual(receipt, {
      callId: f.binding.callId,
      nativeReservationId: f.binding.nativeReservationId,
      requestSha256: f.binding.requestSha256,
      outcome: 'settled',
      providerRequestId: responseId,
      costMicros: 1023,
    })
    assert.deepEqual(await f.sender.settle(outcome, signal), receipt)
    await assert.rejects(
      f.sender.settle({ ...f.binding, outcome: 'uncertain' }, signal),
      /Private Finch sender refused/,
    )
    await assert.rejects(f.sender.dispatch({ ...f.binding, body: f.body }, signal), /Private Finch sender refused/)
    assert.equal(f.dial.mock.callCount(), 1)
    assert.equal(f.events.filter((event) => event === 'record').length, 1)
    assert.deepEqual(f.events.slice(-3), ['closure-proof', 'record', 'record-commit'])
    assert.equal(f.journal[1]?.observed?.cachedTokens, 0)
    assert.equal(f.journal[2]?.settledClosure?.outcome.responseId, responseId)
    assert.equal(f.journal[2]?.settledClosure?.outcome.costMicros, 1023)
    assert.equal(JSON.stringify(f.journal).includes(key), false)
  })
}

for (const phase of ['b1', 'b2'] as const) {
  test(`dispatches and settles ${phase} Sol medium only on its explicit private approval`, async (t) => {
    const { model } = finchPilotResponses
    const f = await fixture(t, phase, 'normal', model)
    const { signal } = f.stop
    const legacy = JSON.stringify(approvedBody(phase))
    const draft = { ...f.binding, body: legacy, requestSha256: finchSha(legacy) }
    await assert.rejects(f.sender.dispatch(draft, signal), /Private Finch sender refused/)
    assert.deepEqual(f.events, [])
    const sent = await f.sender.dispatch({ ...f.binding, body: f.body }, signal)
    assert.deepEqual(sent.response, providerResponse(321, model))
    assert.equal(f.observed[0]?.body, f.body)
    const body = approvedBody(phase, model)
    assert.equal(body.reasoning.effort, 'medium')
    assert.equal(body.service_tier, 'default')
    assert.equal((await f.sender.settle(settlement(f.binding), signal)).outcome, 'settled')
    assert.equal(f.journal[2]?.settledClosure?.outcome.model, model)
    await assert.rejects(f.sender.dispatch({ ...f.binding, body: f.body }, signal), /Private Finch sender refused/)
    assert.equal(f.dial.mock.callCount(), 1)
    assert.equal(f.events.filter((event) => event === 'record').length, 1)
  })
}

test('does not retry or settle a Sol request when the provider reports the legacy model', async (t) => {
  const f = await fixture(t, 'b1', 'wrong model', finchPilotResponses.model)
  const { signal } = f.stop
  const high = f.body.replace('"effort":"medium"', '"effort":"high"')
  await assert.rejects(
    f.sender.dispatch({ ...f.binding, body: high, requestSha256: finchSha(high) }, signal),
    /Private Finch sender refused/,
  )
  assert.deepEqual(f.events, [])
  const request = { ...f.binding, body: f.body }
  await assert.rejects(f.sender.dispatch(request, signal), /Private Finch sender refused/)
  await assert.rejects(f.sender.dispatch(request, signal), /Private Finch sender refused/)
  await assert.rejects(f.sender.settle(settlement(f.binding), signal), /Private Finch sender refused/)
  assert.equal((await f.sender.settle({ ...f.binding, outcome: 'uncertain' }, signal)).outcome, 'uncertain')
  assert.equal(f.dial.mock.callCount(), 1)
  assert.equal(f.events.filter((event) => event === 'record').length, 1)
})

test('rejects spoofed tool schemas, stored response state and generic transport before any send', async (t) => {
  const f = await fixture(t, 'b1')
  const original = approvedBody('b1')
  for (const change of [
    { previous_response_id: 'resp_stored' },
    { tools: b2Tools },
    { tools: [{ ...b1Tools[0], description: 'Same tool name with altered schema.' }, b1Tools[1]] },
    { prompt_cache_retention: '24h' },
    { input: [{ role: 'user', content: [{ type: 'input_image', image_url: 'https://example.invalid' }] }] },
  ]) {
    const body = JSON.stringify({ ...original, ...change })
    await assert.rejects(
      f.sender.dispatch({ ...f.binding, requestSha256: finchSha(body), body }, f.stop.signal),
      /Private Finch sender refused/,
    )
  }
  const duplicateStore = f.body.replace('"store":false', '"store":true,"store":false')
  await assert.rejects(
    f.sender.dispatch({ ...f.binding, requestSha256: finchSha(duplicateStore), body: duplicateStore }, f.stop.signal),
    /Private Finch sender refused/,
  )
  const pilot = finchPilotPrototypeResponsesBody('b1', original.input, original.tools, original.max_output_tokens, {
    maxInputBytes: 16_384,
    toolSchemaSha256: approvalHash.b1,
  })
  await assert.rejects(
    f.sender.dispatch(
      { ...f.binding, model: finchPilotResponses.model, requestSha256: finchSha(pilot), body: pilot },
      f.stop.signal,
    ),
    /Private Finch sender refused/,
  )
  const generic = bindOpenAIResponses({
    providerOrg: 'org_finch',
    providerProject: 'proj_finch',
    model: finchModel,
    maxOutputTokens: 64,
    maxRequestBytes: 16384,
    maxResponseBytes: 65536,
    timeoutMs: 2000,
    stop: f.stop.signal,
    expiresAt: clock + 60_000,
    latestStart: clock + 58_000,
  })
  await assert.rejects(
    generic(openAIResponsesEndpoint, {
      method: 'POST',
      redirect: 'error',
      body: f.body,
      signal: f.stop.signal,
      headers: {
        Authorization: 'Bearer ' + key,
        'OpenAI-Organization': 'org_finch',
        'OpenAI-Project': 'proj_finch',
        'Content-Type': 'application/json',
      },
    }),
    /Private Responses request refused/,
  )
  assert.equal(f.dial.mock.callCount(), 0)
  assert.deepEqual(f.events, [])
})

for (const mode of [
  'stale',
  'used',
  'wrong login',
  'wrong payer',
  'wrong approval',
  'missing approval',
  'overage',
] as const) {
  test(`keeps ${mode} held without another Finch request`, async (t) => {
    const f = await fixture(t, 'b2', mode)
    const request = { ...f.binding, body: f.body }
    await assert.rejects(f.sender.dispatch(request, f.stop.signal), /Private Finch sender refused/)
    await assert.rejects(f.sender.dispatch(request, f.stop.signal), /Private Finch sender refused/)
    await assert.rejects(f.sender.settle(settlement(f.binding), f.stop.signal), /Private Finch sender refused/)
    const uncertain = { ...f.binding, outcome: 'uncertain' } as const
    assert.deepEqual(await f.sender.settle(uncertain, f.stop.signal), await f.sender.settle(uncertain, f.stop.signal))
    assert.equal(f.dial.mock.callCount(), mode === 'overage' ? 1 : 0)
    assert.equal(f.events.includes('vault'), mode === 'stale' || mode === 'overage')
    assert.equal(f.events.filter((event) => event === 'record').length, mode === 'stale' || mode === 'overage' ? 1 : 0)
    if (mode === 'overage') assert.equal(f.journal[1]?.observed?.inputTokens, 16_897)
  })
}

test('unknown outcome without a claim creates no charge and fences delayed dispatch', async (t) => {
  const f = await fixture(t, 'b1')
  const outcome = { ...f.binding, outcome: 'uncertain' } as const
  assert.deepEqual(await f.sender.settle(outcome, f.stop.signal), {
    callId: f.binding.callId,
    nativeReservationId: f.binding.nativeReservationId,
    outcome: 'uncertain',
    requestSha256: f.binding.requestSha256,
  })
  await assert.rejects(f.sender.dispatch({ ...f.binding, body: f.body }, f.stop.signal), /Private Finch sender refused/)
  assert.equal(f.dial.mock.callCount(), 0)
  assert.deepEqual(f.events, [])
})

test('holds before claim once the full attempt no longer fits before the signed expiry', async (t) => {
  const f = await fixture(t, 'b2')
  t.mock.timers.setTime(clock + 58_001)
  await assert.rejects(f.sender.dispatch({ ...f.binding, body: f.body }, f.stop.signal), /Private Finch sender refused/)
  assert.equal(f.dial.mock.callCount(), 0)
  assert.deepEqual(f.events, [])
})
