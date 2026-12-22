import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import {
  dispatchCreativeFlowAsk,
  type AskBinding,
  type AskDispatchDependencies,
  type AskTerminal,
} from './creative-flow-ask-dispatch.ts'
import { ASK_MODEL, ASK_ROUTE, callResponses, responsesBody, sha256 } from './creative-flow-ask-responses.ts'
import { loopbackResponses } from './creative-flow-openai-fixture.ts'
import { bindOpenAIResponses, openAIResponsesEndpoint } from './creative-flow-openai-http.ts'
import { createPrivateAskOpenAITransport } from './creative-flow-openai-private.ts'

const clock = Date.parse('2026-12-14T12:00:00Z')
const cutoff = '2027-01-09T23:00:00Z'
const payer = {
  projectId: '00000000-0000-4000-8000-000000000001',
  payerAccountId: '00000000-0000-4000-8000-000000000002',
  resourceId: '00000000-0000-4000-8000-000000000003',
  providerOrg: 'org_finch',
  providerProject: 'proj_finch',
}
const question = 'Who acts first?'
const source = 'The fictional Finch controller acts first. 🐦'
const body = responsesBody(question, source)
const quote = {
  requestSha256: sha256(body),
  expiresAt: new Date(clock + 60_000).toISOString(),
  inputTokensUpperBound: 16_000,
  inputMicrosPerMillion: 250_000,
  cachedMicrosPerMillion: 125_000,
  cacheWriteMicrosPerMillion: 250_000,
  outputMicrosPerMillion: 500_000,
}
const key = 'synthetic-finch-vault-value'
const credential = { apiKey: key, providerOrg: payer.providerOrg, providerProject: payer.providerProject }

function ask(t: TestContext) {
  t.mock.timers.enable({ apis: ['Date'], now: clock })
  const stop = new AbortController()
  const controller = new AbortController()
  const lease = { payer, quote, stop: stop.signal, model: ASK_MODEL, routeId: ASK_ROUTE, url: openAIResponsesEndpoint }
  const headers = {
    Authorization: `Bearer ${key}`,
    'OpenAI-Organization': payer.providerOrg,
    'OpenAI-Project': payer.providerProject,
    'Content-Type': 'application/json',
  }
  const request = { body, headers, method: 'POST', redirect: 'error', signal: controller.signal } satisfies RequestInit
  return { lease, request, stop, controller }
}

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')

function askAccounting(transport: typeof fetch, events: string[], signedExpiry = quote.expiresAt) {
  const operationId = id(4)
  const replyId = id(5)
  const executorArtifactDigest = 'a'.repeat(64)
  const binding: AskBinding = {
    ...payer,
    operationId,
    replyId,
    executorArtifactDigest,
    workId: replyId,
    signedActorId: id(6),
    ownerId: id(6),
    grantLineage: id(7),
    grantRevision: 1,
    selectionRevision: '14:2',
    credentialRef: id(8),
    requestKey: 'fixture-http-key',
    draftDigest: sha256(question),
    sourceDigest: sha256(source),
    expiresAt: signedExpiry,
    scope: 'synthetic-finch',
    funding: 'verified-isolated-promotion',
  }
  const terminal: AskTerminal[] = []
  const dependencies: AskDispatchDependencies = {
    readAuthorized: () => Promise.resolve({ binding, question, source, price: quote }),
    measureRequest: (_binding, measuredBody) => {
      assert.equal(measuredBody, body)
      return Promise.resolve(quote)
    },
    claim: () => {
      events.push('claim')
      return Promise.resolve({
        operationId,
        claimId: id(9),
        state: 'claimed',
        reason: null,
        preserveDraft: true,
        send: {
          ...payer,
          ownerId: binding.ownerId,
          workId: replyId,
          secretRef: binding.credentialRef,
          stage: 'ask',
          provider: 'openai',
          routeId: ASK_ROUTE,
          model: ASK_MODEL,
          expiresAt: signedExpiry,
          reasoningEffort: 'high',
          maxOutputTokens: 4096,
          boundMicros: 6048,
          modelMicros: 6048,
          toolMicros: 0,
        },
      })
    },
    resolveCredential: (locator) => {
      events.push('vault')
      assert.deepEqual(locator, { ...payer, secretRef: binding.credentialRef })
      return Promise.resolve({ ...locator, apiKey: key })
    },
    authorizeSend: () => {
      events.push('authorize')
      return Promise.resolve(binding)
    },
    record: (_claim, outcome) => {
      events.push('record')
      terminal.push(outcome)
      return Promise.resolve({
        result: outcome.state === 'settled' ? 'published' : outcome.state,
        replyId,
        answerId: outcome.state === 'settled' ? id(10) : null,
        usedMicros: outcome.usedMicros,
      })
    },
    transport,
  }
  const dispatch = () =>
    dispatchCreativeFlowAsk(
      { projectId: payer.projectId, operationId },
      { enabled: true, payer, executorArtifactDigest, dependencies },
    )
  return { dispatch, terminal }
}

test('sends one Ask with exact UTF-8 bytes and returns existing validated evidence', async (t) => {
  const { lease, request } = ask(t)
  const events: string[] = []
  const { dial, observed } = await loopbackResponses(t, (res) => {
    events.push('socket')
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'x-private': 'discard' })
    res.end(
      JSON.stringify({
        id: 'resp_FictionalFinch',
        status: 'completed',
        model: ASK_MODEL,
        service_tier: 'default',
        usage: {
          input_tokens: 100,
          output_tokens: 20,
          total_tokens: 120,
          input_tokens_details: { cached_tokens: 10, cache_write_tokens: 10 },
        },
        output: [
          {
            type: 'message',
            role: 'assistant',
            status: 'completed',
            content: [
              { type: 'output_text', text: JSON.stringify({ answer: 'The controller.', evidenceQuote: source }) },
            ],
          },
        ],
      }),
    )
  })
  const transport = createPrivateAskOpenAITransport(lease, cutoff)
  const { dispatch, terminal } = askAccounting(transport, events)
  assert.deepEqual(await dispatch(), {
    state: 'settled',
    disposition: 'published',
    requestSha256: quote.requestSha256,
  })
  assert.deepEqual(events, ['claim', 'vault', 'authorize', 'socket', 'record'])
  const [outcome] = terminal
  assert.ok(outcome?.state === 'settled')
  assert.equal(outcome.evidence.responseId, 'resp_FictionalFinch')
  assert.equal(outcome.evidence.evidenceQuote, source)
  assert.equal(outcome.usedMicros, 34)
  assert.equal(observed[0]?.body, body)
  assert.equal(observed[0]?.headers.authorization, `Bearer ${key}`)
  assert.equal(observed[0]?.headers['openai-organization'], payer.providerOrg)
  assert.equal(observed[0]?.headers['openai-project'], payer.providerProject)
  assert.equal(observed[0]?.headers['content-length'], String(Buffer.byteLength(body)))
  assert.equal(observed[0]?.headers['accept-encoding'], 'identity')
  await assert.rejects(transport(openAIResponsesEndpoint, request), /Private Responses request refused/)
  assert.equal(dial.mock.callCount(), 1)
})

test('rejects altered request pins, absent vault credential and expired scopes before opening a socket', async (t) => {
  const { lease, request } = ask(t)
  const { dial } = await loopbackResponses(t, () => assert.fail('Out of scope'))
  const variants = [
    { url: 'https://api.openai.com/v1/responses?extra=1' },
    { url: 'http://api.openai.com/v1/responses' },
    { url: 'https://api.openai.com.evil.example/v1/responses' },
    { init: { ...request, redirect: 'follow' } },
    { init: { ...request, method: 'GET' } },
    { init: { ...request, signal: null } },
    { init: { ...request, headers: { ...request.headers, Authorization: '' } } },
    { init: { ...request, headers: { ...request.headers, 'OpenAI-Project': 'proj_other' } } },
    { init: { ...request, headers: { ...request.headers, 'OpenAI-Organization': 'org_other' } } },
    { init: { ...request, body: body + ' ' } },
    { init: { ...request, body: 'x'.repeat(16_001) } },
  ] satisfies { url?: string; init?: RequestInit }[]
  for (const { url, init } of variants) {
    await assert.rejects(
      createPrivateAskOpenAITransport(lease, cutoff)(url ?? openAIResponsesEndpoint, init ?? request),
      /Private Responses request refused/,
    )
  }
  for (const patch of [
    { model: 'finch-unapproved' },
    { max_output_tokens: 4097 },
    { service_tier: 'flex' },
    { service_tier: 'auto' },
    { store: true },
    { stream: true },
    { background: true },
    { prompt_cache_retention: '24h' },
    { prompt_cache_options: { ttl: '12h' } },
    { completion_window: '2h' },
    { data_residency: 'eu' },
    {
      input: [
        {
          role: 'developer',
          content: [{ type: 'input_text', text: 'Finch', prompt_cache_breakpoint: { ttl: '12h' } }],
        },
      ],
    },
    { tools: [{ type: 'web_search', name: 'research_read_context' }] },
  ]) {
    const changed = JSON.stringify({ ...JSON.parse(body), ...patch })
    const approvedDigest = { ...lease, quote: { ...lease.quote, requestSha256: sha256(changed) } }
    await assert.rejects(
      createPrivateAskOpenAITransport(approvedDigest, cutoff)(openAIResponsesEndpoint, { ...request, body: changed }),
      /Private Responses request refused/,
    )
  }
  assert.throws(() => createPrivateAskOpenAITransport(lease, '2027-01-09T23:00:00.001Z'), /lease unavailable/)
  assert.throws(() => createPrivateAskOpenAITransport(lease, '2027-01-10T00:00:00Z'), /lease unavailable/)
  const almostClosed = createPrivateAskOpenAITransport(lease, new Date(clock + 15_050).toISOString())
  t.mock.timers.setTime(clock + 51)
  await assert.rejects(almostClosed(openAIResponsesEndpoint, request), /Private Responses request refused/)
  const expired = createPrivateAskOpenAITransport(lease, cutoff)
  t.mock.timers.setTime(clock + 60_000)
  await assert.rejects(expired(openAIResponsesEndpoint, request), /Private Responses request refused/)
  assert.equal(dial.mock.callCount(), 0)
})

test('the Ask launch window uses the earlier quote and rechecks the full timeout at send', async (t) => {
  const { lease, request } = ask(t)
  const { dial } = await loopbackResponses(t, (res) =>
    res.writeHead(200, { 'content-type': 'application/json' }).end('{}'),
  )
  const withQuoteExpiry = (offset: number) => ({
    ...lease,
    quote: { ...lease.quote, expiresAt: new Date(clock + offset).toISOString() },
  })
  assert.throws(() => createPrivateAskOpenAITransport(withQuoteExpiry(14_999), cutoff), /lease unavailable/)
  const allowable = createPrivateAskOpenAITransport(withQuoteExpiry(15_000), cutoff)
  const stale = createPrivateAskOpenAITransport(withQuoteExpiry(15_000), cutoff)
  assert.equal((await allowable(openAIResponsesEndpoint, request)).status, 200)
  t.mock.timers.setTime(clock + 1)
  await assert.rejects(stale(openAIResponsesEndpoint, request), /Private Responses request refused/)
  assert.equal(dial.mock.callCount(), 1)
})

test('a shorter signed Ask claim leaves the original authorized outcome uncertain without dialing', async (t) => {
  const { lease } = ask(t)
  const { dial } = await loopbackResponses(t, () => assert.fail('Out of scope'))
  const events: string[] = []
  const shortClaim = new Date(clock + 14_999).toISOString()
  const { dispatch, terminal } = askAccounting(createPrivateAskOpenAITransport(lease, cutoff), events, shortClaim)
  assert.deepEqual(await dispatch(), { state: 'uncertain', requestSha256: quote.requestSha256 })
  assert.deepEqual(terminal, [{ state: 'uncertain', reason: 'provider_error', usedMicros: null }])
  assert.deepEqual(events, ['claim', 'vault', 'authorize', 'record'])
  assert.equal(dial.mock.callCount(), 0)
})

test('the transport reserves its full timeout before the hard cutoff and keeps an earlier latest start', async (t) => {
  const { lease, request } = ask(t)
  const { dial } = await loopbackResponses(t, (res) =>
    res.writeHead(200, { 'content-type': 'application/json' }).end('{}'),
  )
  const cutoffMs = Date.parse(cutoff)
  const window = {
    ...payer,
    model: ASK_MODEL,
    maxOutputTokens: 4096,
    maxRequestBytes: 16_000,
    maxResponseBytes: 4096,
    timeoutMs: 2000,
    expiresAt: cutoffMs + 5000,
    stop: lease.stop,
  }
  t.mock.timers.setTime(cutoffMs - 2000)
  const boundToCutoff = bindOpenAIResponses({ ...window, latestStart: cutoffMs })
  const earlier = bindOpenAIResponses({ ...window, latestStart: cutoffMs - 2001 })
  assert.equal(
    (await bindOpenAIResponses({ ...window, latestStart: cutoffMs })(openAIResponsesEndpoint, request)).status,
    200,
  )
  await assert.rejects(earlier(openAIResponsesEndpoint, request), /Private Responses request refused/)
  t.mock.timers.setTime(cutoffMs - 1999)
  await assert.rejects(boundToCutoff(openAIResponsesEndpoint, request), /Private Responses request refused/)
  assert.equal(dial.mock.callCount(), 1)
})

for (const mode of ['redirect', '429', 'oversized', 'encoded', 'lost body'] as const) {
  test(`one attempt only after ${mode}`, async (t) => {
    const { lease, request, controller } = ask(t)
    const { dial } = await loopbackResponses(t, (res) => {
      if (mode === 'redirect') {
        res.writeHead(307, { location: 'https://example.invalid/never-follow' }).end('private error')
        return
      }
      if (mode === '429') {
        res.writeHead(429, { 'retry-after': '0' }).end('private error')
        return
      }
      if (mode === 'encoded') {
        res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip' }).end('invalid')
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      if (mode === 'lost body') {
        res.write('{', () => res.destroy())
        return
      }
      res.write('x'.repeat(40_000))
      res.end('y'.repeat(40_000))
    })
    const transport = createPrivateAskOpenAITransport(lease, cutoff)
    const invocation = () => callResponses(transport, credential, { body, source, quote }, controller.signal)
    if (mode === '429') {
      assert.deepEqual(await invocation(), { kind: 'rate_limited' })
    } else {
      await assert.rejects(invocation(), /^Error: Private Responses request refused$/)
    }
    await assert.rejects(transport(openAIResponsesEndpoint, request), /Private Responses request refused/)
    assert.equal(dial.mock.callCount(), 1)
  })
}

for (const endOfScope of ['caller stop', 'lease stop', 'deadline'] as const) {
  test(`aborts an in-flight response on ${endOfScope}`, async (t) => {
    const { lease, controller, stop, request } = ask(t)
    const { promise: atBody, resolve: sent } = Promise.withResolvers<void>()
    const { dial } = await loopbackResponses(t, (res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.write('{', () => sent())
    })
    const transport =
      endOfScope === 'deadline'
        ? bindOpenAIResponses({
            ...payer,
            model: ASK_MODEL,
            maxOutputTokens: 4096,
            maxRequestBytes: 16_000,
            maxResponseBytes: 4096,
            timeoutMs: 250,
            expiresAt: clock + 250,
            latestStart: clock,
            stop: lease.stop,
          })
        : createPrivateAskOpenAITransport(lease, cutoff)
    const rejected = assert.rejects(transport(openAIResponsesEndpoint, request), /Private Responses request refused/)
    await atBody
    if (endOfScope === 'caller stop') controller.abort(new Error('private caller reason'))
    if (endOfScope === 'lease stop') stop.abort(new Error('private lease reason'))
    await rejected
    assert.equal(dial.mock.callCount(), 1)
  })
}
