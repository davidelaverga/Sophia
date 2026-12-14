import assert from 'node:assert/strict'
import { after, before, mock, test } from 'node:test'
import type { CreativeFlowLiveAskClaim } from '@sophia/persistence'
import {
  dispatchCreativeFlowAsk,
  type AskAddress,
  type AskBinding,
  type AskDispatchDependencies,
  type AskPayer,
  type AskTerminal,
} from './creative-flow-ask-dispatch.ts'
import { ASK_URL, sha256, worstCaseMicros } from './creative-flow-ask-responses.ts'

const key = 'synthetic-transport-only'
const executor = 'a'.repeat(64)
const question = 'What did the fictional chief engineer report?'
const source = 'The vessel ran another generator for a fictional maintenance exercise.'
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const address: AskAddress = { projectId: id(1), operationId: id(2) }
const payer: AskPayer = {
  projectId: address.projectId,
  resourceId: id(3),
  payerAccountId: id(4),
  providerOrg: 'org_Finch',
  providerProject: 'proj_Finch',
}

const blockedFetch = mock.fn(() => {
  throw new Error('Any ambient network call is forbidden in this suite')
})
before(() => mock.method(globalThis, 'fetch', blockedFetch))
after(() => {
  assert.equal(blockedFetch.mock.callCount(), 0)
  mock.restoreAll()
})

const fullUsage = {
  input_tokens: 100,
  input_tokens_details: { cached_tokens: 20, cache_write_tokens: 10 },
  output_tokens: 40,
  total_tokens: 140,
}

function completed({
  answer = 'It ran another generator.',
  evidenceQuote = source,
  usage = fullUsage,
}: { answer?: string; evidenceQuote?: string; usage?: unknown } = {}): Response {
  return Response.json({
    id: 'resp_synthetic_only',
    status: 'completed',
    model: 'gpt-6-luna',
    service_tier: 'default',
    output: [
      { type: 'reasoning' },
      {
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text: JSON.stringify({ answer, evidenceQuote }) }],
      },
    ],
    usage,
  })
}

const price = {
  inputTokensUpperBound: 16000,
  inputMicrosPerMillion: 250000,
  cachedMicrosPerMillion: 125000,
  cacheWriteMicrosPerMillion: 250000,
  outputMicrosPerMillion: 500000,
}

function measure(body: string, expiresAt: string) {
  // Fixture counter exercises the maximum without establishing a real tokenizer.
  return { requestSha256: sha256(body), inputTokensUpperBound: price.inputTokensUpperBound, expiresAt }
}

function issue(binding: AskBinding): CreativeFlowLiveAskClaim {
  return {
    claimId: id(11),
    operationId: binding.operationId,
    reason: null,
    preserveDraft: true,
    state: 'claimed',
    send: {
      projectId: binding.projectId,
      ownerId: binding.ownerId,
      resourceId: binding.resourceId,
      payerAccountId: binding.payerAccountId,
      providerOrg: binding.providerOrg,
      providerProject: binding.providerProject,
      stage: 'ask',
      workId: binding.workId,
      provider: 'openai',
      routeId: 'creative-flow-openai-responses-v1',
      secretRef: binding.credentialRef,
      expiresAt: binding.expiresAt,
      model: 'gpt-6-luna',
      reasoningEffort: 'high',
      maxOutputTokens: 4096,
      modelMicros: 6048,
      toolMicros: 0,
      boundMicros: 6048,
    },
  }
}

function fixture() {
  const expiry = new Date(Date.now() + 60_000).toISOString()
  const binding: AskBinding = {
    ...address,
    ...payer,
    scope: 'synthetic-finch',
    funding: 'verified-isolated-promotion',
    signedActorId: id(5),
    ownerId: id(5),
    workId: id(7),
    replyId: id(7),
    requestKey: 'fixture-same-key',
    grantLineage: id(8),
    grantRevision: 1,
    selectionRevision: '14:2',
    credentialRef: id(9),
    executorArtifactDigest: executor,
    draftDigest: sha256(question),
    sourceDigest: sha256(source),
    expiresAt: expiry,
  }
  const events: string[] = []
  const records = new Map<string, AskTerminal>()
  let consumed = false
  let quotedBody = ''
  const transport = mock.fn<typeof fetch>((url, init) => {
    events.push('transport')
    assert.equal(url, ASK_URL)
    assert.ok(init)
    assert.equal(init.method, 'POST')
    assert.equal(init.redirect, 'error')
    assert.equal(init.body, quotedBody)
    const headers = new Headers(init.headers)
    assert.equal(headers.get('Authorization'), 'Bearer ' + key)
    assert.equal(headers.get('OpenAI-Organization'), payer.providerOrg)
    assert.equal(headers.get('OpenAI-Project'), payer.providerProject)
    return Promise.resolve(completed())
  })
  const work = { binding: { ...binding }, question, source, price }
  const original = { ...address, executorArtifactDigest: executor, claimId: id(11) }
  const dependencies: AskDispatchDependencies = {
    readAuthorized: () => Promise.resolve(work),
    measureRequest: (_, body) => {
      quotedBody = body
      return Promise.resolve(measure(body, expiry))
    },
    claim: (_, artifact) => {
      assert.equal(artifact, executor)
      if (consumed)
        return Promise.resolve({
          operationId: address.operationId,
          reason: null,
          preserveDraft: true,
          state: 'claimed',
        })
      consumed = true
      events.push('original claim')
      return Promise.resolve(issue(binding))
    },
    resolveCredential: (scope) => {
      events.push('credential')
      assert.deepEqual(scope, { ...payer, secretRef: binding.credentialRef })
      return Promise.resolve({ ...scope, apiKey: key })
    },
    authorizeSend: (claim) => {
      assert.deepEqual(claim, original)
      events.push('final check')
      return Promise.resolve({ ...binding })
    },
    record: (claim, outcome, control) => {
      assert.equal(control.signal.aborted, false, 'accounting survives Stop')
      assert.deepEqual(claim, original)
      assert.equal(records.has(claim.operationId), false)
      events.push(outcome.state)
      records.set(claim.operationId, outcome)
      return Promise.resolve({
        result: outcome.state === 'settled' ? 'published' : outcome.state,
        replyId: binding.replyId,
        answerId: outcome.state === 'settled' ? id(12) : null,
        usedMicros: outcome.usedMicros,
      })
    },
    transport,
  }
  return { binding, work, dependencies, events, records, transport, body: () => quotedBody }
}

function run(
  f: ReturnType<typeof fixture>,
  overrides: Partial<AskDispatchDependencies> = {},
  stop?: AbortSignal,
  timeoutMs?: number,
) {
  return dispatchCreativeFlowAsk(
    address,
    {
      enabled: true,
      payer,
      executorArtifactDigest: executor,
      dependencies: { ...f.dependencies, ...overrides },
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
    },
    stop,
  )
}

test('is off by default and rejects a different signed actor, executor, or promotional payer before claim', async () => {
  const f = fixture()
  assert.deepEqual(await dispatchCreativeFlowAsk(address, { dependencies: f.dependencies }), {
    state: 'blocked',
    reason: 'worker_off',
  })
  for (const change of [
    { signedActorId: id(10) },
    { executorArtifactDigest: 'b'.repeat(64) },
    { payerAccountId: id(10) },
  ]) {
    const readAuthorized = () => Promise.resolve({ ...f.work, binding: { ...f.binding, ...change } })
    assert.deepEqual(await run(f, { readAuthorized }), { state: 'blocked', reason: 'authority_unavailable' })
  }
  assert.deepEqual(f.events, [])
})

test('serializes one bounded Standard high call and persists one result across a concurrent duplicate and a fresh dispatch', async () => {
  const f = fixture()
  const results = await Promise.all([run(f), run(f)])
  assert.deepEqual(results.map(({ state }) => state).toSorted(), ['blocked', 'settled'])
  assert.deepEqual(
    results.find(({ state }) => state === 'settled'),
    {
      state: 'settled',
      disposition: 'published',
      requestSha256: sha256(f.body()),
    },
  )
  assert.deepEqual(await run(f), { state: 'blocked', reason: 'no_original_claim' })
  assert.equal(f.transport.mock.callCount(), 1)
  assert.deepEqual(f.events, ['original claim', 'credential', 'final check', 'transport', 'settled'])
  const request: unknown = JSON.parse(f.body())
  assert.ok(request && typeof request === 'object')
  assert.partialDeepStrictEqual(request, {
    model: 'gpt-6-luna',
    reasoning: { effort: 'high' },
    service_tier: 'default',
    max_output_tokens: 4096,
    tools: [],
    tool_choice: 'none',
    stream: false,
    store: false,
    background: false,
  })
  assert.ok(Buffer.byteLength(f.body()) < 16000)
  assert.ok(!f.body().includes(key))
  assert.deepEqual(f.records.get(address.operationId), {
    state: 'settled',
    usedMicros: 43,
    evidence: {
      responseId: 'resp_synthetic_only',
      answer: 'It ran another generator.',
      evidenceQuote: source,
      usedMicros: 43,
      usage: { inputTokens: 100, outputTokens: 40, cachedInputTokens: 20, cacheWriteInputTokens: 10, totalTokens: 140 },
    },
  })
})

test('requires a current source and a quote for the exact bytes with both ceilings', async () => {
  const f = fixture()
  const readAuthorized = () => Promise.resolve({ ...f.work, source: source + ' Changed.' })
  assert.deepEqual(await run(f, { readAuthorized }), { state: 'blocked', reason: 'authority_unavailable' })
  for (const invalid of [
    { inputTokensUpperBound: 16001 },
    { requestSha256: 'b'.repeat(64) },
    { expiresAt: '2020-01-01T00:00:00Z' },
  ]) {
    const measureRequest: AskDispatchDependencies['measureRequest'] = (_, body) =>
      Promise.resolve({
        ...measure(body, f.binding.expiresAt),
        ...invalid,
      })
    assert.deepEqual(await run(f, { measureRequest }), { state: 'blocked', reason: 'call_bound_unavailable' })
  }
  const tooExpensive = () => Promise.resolve({ ...f.work, price: { ...price, outputMicrosPerMillion: 500001 } })
  assert.deepEqual(await run(f, { readAuthorized: tooExpensive }), {
    state: 'blocked',
    reason: 'call_bound_unavailable',
  })
  const lowerCeiling = () => Promise.resolve({ ...f.work, price: { ...price, inputTokensUpperBound: 15999 } })
  assert.deepEqual(await run(f, { readAuthorized: lowerCeiling }), {
    state: 'blocked',
    reason: 'call_bound_unavailable',
  })
  const big = '📦'.repeat(4100)
  const longSource = () =>
    Promise.resolve({ ...f.work, binding: { ...f.binding, sourceDigest: sha256(big) }, source: big })
  assert.deepEqual(await run(f, { readAuthorized: longSource }), { state: 'blocked', reason: 'authority_unavailable' })
  assert.deepEqual(f.events, [])
})

test('rejects an oversized or mismatched claim and a resolved key from another project before dispatch', async () => {
  for (const change of [
    { boundMicros: 6049, modelMicros: 6049 },
    { boundMicros: 6047, modelMicros: 6047 },
    { toolMicros: 1 },
    { secretRef: id(10) },
    { providerProject: 'proj_Other' },
  ]) {
    const f = fixture()
    const claim = () => {
      const row = issue(f.binding)
      assert.ok(row.send)
      return Promise.resolve({ ...row, send: { ...row.send, ...change } })
    }
    assert.deepEqual(await run(f, { claim }), { state: 'refused', requestSha256: sha256(f.body()) })
    assert.deepEqual(f.records.get(address.operationId), { state: 'refused', usedMicros: 0, reason: 'claim_mismatch' })
    assert.equal(f.transport.mock.callCount(), 0)
  }
  const f = fixture()
  const resolveCredential: AskDispatchDependencies['resolveCredential'] = (scope) =>
    Promise.resolve({ ...scope, apiKey: key, projectId: id(10) })
  assert.deepEqual(await run(f, { resolveCredential }), { state: 'refused', requestSha256: sha256(f.body()) })
  assert.deepEqual(f.records.get(address.operationId), {
    state: 'refused',
    usedMicros: 0,
    reason: 'credential_unavailable',
  })
  assert.equal(f.transport.mock.callCount(), 0)
})

test('handles Stop and grant or source revocation just before the only send', async () => {
  const halted = fixture()
  const stop = new AbortController()
  stop.abort()
  assert.deepEqual(await run(halted, {}, stop.signal), { state: 'blocked', reason: 'stopped' })
  assert.deepEqual(halted.events, [])
  const revoked = fixture()
  assert.deepEqual(await run(revoked, { authorizeSend: () => Promise.resolve(null) }), {
    state: 'refused',
    requestSha256: sha256(revoked.body()),
  })
  assert.deepEqual(revoked.records.get(address.operationId), {
    state: 'refused',
    usedMicros: 0,
    reason: 'authority_changed',
  })
  assert.equal(revoked.transport.mock.callCount(), 0)
  for (const change of [{ grantRevision: 2 }, { sourceDigest: 'b'.repeat(64) }]) {
    const f = fixture()
    const authorizeSend = () => Promise.resolve({ ...f.binding, ...change })
    assert.deepEqual(await run(f, { authorizeSend }), { state: 'uncertain', requestSha256: sha256(f.body()) })
    assert.deepEqual(f.records.get(address.operationId), {
      state: 'uncertain',
      usedMicros: null,
      reason: 'authorization_unconfirmed',
    })
    assert.equal(f.transport.mock.callCount(), 0)
  }
  const f = fixture()
  const duringCheck = new AbortController()
  const authorizeSend = () => {
    duringCheck.abort()
    return Promise.resolve(f.binding)
  }
  assert.deepEqual(await run(f, { authorizeSend }, duringCheck.signal), {
    state: 'uncertain',
    requestSha256: sha256(f.body()),
  })
  assert.equal(f.transport.mock.callCount(), 0)
  assert.equal(f.records.get(address.operationId)?.usedMicros, null)
})

test('keeps spend uncertain on rate limit, empty answer, missing usage, and fabricated citation', async () => {
  const failures = [
    { response: () => new Response(null, { status: 429, headers: { 'Retry-After': '1' } }), reason: 'rate_limited' },
    { response: () => completed({ answer: ' ' }), reason: 'evidence_unavailable' },
    { response: () => completed({ usage: false }), reason: 'evidence_unavailable' },
    ...[
      { cached_tokens: 0 },
      { cache_write_tokens: 0 },
      { cached_tokens: 50, cache_write_tokens: 51 },
      { cached_tokens: 0, cache_write_tokens: -1 },
      { cached_tokens: 0, cache_write_tokens: 0.1 },
    ].map((input_tokens_details) => ({
      response: () => completed({ usage: { ...fullUsage, input_tokens_details } }),
      reason: 'evidence_unavailable',
    })),
    {
      response: () => completed({ usage: { ...fullUsage, input_tokens_details: {} } }),
      reason: 'evidence_unavailable',
    },
    {
      response: () => completed({ usage: { ...fullUsage, output_tokens: undefined } }),
      reason: 'evidence_unavailable',
    },
    { response: () => completed({ usage: { ...fullUsage, total_tokens: undefined } }), reason: 'evidence_unavailable' },
    { response: () => completed({ evidenceQuote: 'Fabricated.' }), reason: 'evidence_unavailable' },
  ]
  for (const entry of failures) {
    const f = fixture()
    const transport = mock.fn<typeof fetch>(() => Promise.resolve(entry.response()))
    assert.deepEqual(await run(f, { transport }), { state: 'uncertain', requestSha256: sha256(f.body()) })
    assert.deepEqual(f.records.get(address.operationId), { state: 'uncertain', usedMicros: null, reason: entry.reason })
    assert.deepEqual(await run(f, { transport }), { state: 'blocked', reason: 'no_original_claim' })
    assert.equal(transport.mock.callCount(), 1)
  }
})

test(
  'holds uncertain spend on a hung transport or Stop during the call, with zero retry',
  { timeout: 2500 },
  async () => {
    for (const stopDuringCall of [false, true]) {
      const f = fixture()
      const stop = new AbortController()
      const sentinel = setTimeout(() => assert.fail('transport was not bounded'), 2000)
      const transport = mock.fn<typeof fetch>(() => {
        if (stopDuringCall) stop.abort()
        return new Promise<Response>(() => {})
      })
      try {
        assert.deepEqual(await run(f, { transport }, stop.signal, 100), {
          state: 'uncertain',
          requestSha256: sha256(f.body()),
        })
        assert.deepEqual(f.records.get(address.operationId), {
          state: 'uncertain',
          usedMicros: null,
          reason: stopDuringCall ? 'stopped' : 'timeout',
        })
        assert.deepEqual(await run(f, { transport }), { state: 'blocked', reason: 'no_original_claim' })
        assert.equal(transport.mock.callCount(), 1)
      } finally {
        clearTimeout(sentinel)
      }
    }
  },
)

test('a failed persistence commit holds the consumed claim without returning the answer or calling again', async () => {
  const f = fixture()
  const record = mock.fn<AskDispatchDependencies['record']>(() =>
    Promise.reject(new Error('fixture lost settlement receipt')),
  )
  assert.deepEqual(await run(f, { record }), {
    state: 'held',
    reason: 'record_unconfirmed',
    requestSha256: sha256(f.body()),
  })
  assert.deepEqual(await run(f, { record }), { state: 'blocked', reason: 'no_original_claim' })
  assert.equal(record.mock.callCount(), 1)
  assert.equal(f.transport.mock.callCount(), 1)
  assert.equal(f.records.size, 0)
})

test('never resolves a key or sends with an incomplete original claim or a lost final commit', async () => {
  const incomplete = fixture()
  const claim = () => {
    const { claimId, ...receipt } = issue(incomplete.binding)
    assert.ok(claimId)
    return Promise.resolve(receipt)
  }
  assert.deepEqual(await run(incomplete, { claim }), {
    state: 'held',
    reason: 'claim_unconfirmed',
    requestSha256: sha256(incomplete.body()),
  })
  assert.deepEqual(incomplete.events, [])

  const ambiguous = fixture()
  const authorizeSend = mock.fn<AskDispatchDependencies['authorizeSend']>(() =>
    Promise.reject(new Error('fixture lost final commit acknowledgment')),
  )
  assert.deepEqual(await run(ambiguous, { authorizeSend }), {
    state: 'uncertain',
    requestSha256: sha256(ambiguous.body()),
  })
  assert.deepEqual(await run(ambiguous, { authorizeSend }), { state: 'blocked', reason: 'no_original_claim' })
  assert.equal(authorizeSend.mock.callCount(), 1)
  assert.equal(ambiguous.transport.mock.callCount(), 0)
})

test('reports the committed disposition when 0198 withholds or cannot settle a verified response', async () => {
  for (const disposition of ['withheld', 'uncertain'] as const) {
    const f = fixture()
    const record: AskDispatchDependencies['record'] = (_, outcome) => {
      assert.equal(outcome.state, 'settled')
      return Promise.resolve({
        result: disposition,
        replyId: f.binding.replyId,
        answerId: null,
        usedMicros: disposition === 'withheld' ? outcome.usedMicros : null,
      })
    }
    const result = await run(f, { record })
    assert.deepEqual(
      result,
      disposition === 'withheld'
        ? { state: 'settled', disposition, requestSha256: sha256(f.body()) }
        : { state: 'uncertain', requestSha256: sha256(f.body()) },
    )
    assert.equal(f.transport.mock.callCount(), 1)
  }
})

test('Luna Standard reserves the highest input rate and rounds only after all four charges', async () => {
  const f = fixture()
  const luna = {
    inputTokensUpperBound: 16000,
    inputMicrosPerMillion: 100000,
    cachedMicrosPerMillion: 10000,
    cacheWriteMicrosPerMillion: 125000,
    outputMicrosPerMillion: 500000,
  }
  assert.equal(worstCaseMicros({ ...luna, ...measure('', f.binding.expiresAt) }), 4048)
  const transport: typeof fetch = () =>
    Promise.resolve(
      completed({
        usage: {
          input_tokens: 4608,
          input_tokens_details: { cached_tokens: 0, cache_write_tokens: 4096 },
          output_tokens: 80,
          total_tokens: 4688,
        },
      }),
    )
  const readAuthorized = () => Promise.resolve({ ...f.work, price: luna })
  assert.equal((await run(f, { readAuthorized, transport })).state, 'settled')
  assert.equal(f.records.get(address.operationId)?.usedMicros, 604)
})
