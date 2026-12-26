import assert from 'node:assert/strict'
import https from 'node:https'
import { test } from 'node:test'
import {
  ASK_MODEL,
  ASK_ROUTE,
  ASK_URL,
  finchPilotAskResponsesBody,
  readFinchPilotAskEvidence,
  responsesBody,
  sha256,
  worstCaseMicros,
} from './creative-flow-ask-responses.ts'
import { finchPilotResponses } from './creative-flow-finch-pilot-responses.ts'
import { b1Tools, b2Tools } from './creative-flow-finch-tool-vectors.ts'
import {
  finchModel,
  finchPilotPrototypeResponsesBody,
  finchPhase,
  finchToolSchemaDigest,
  readFinchPilotPrototypeReceipt,
} from './creative-flow-finch-wire.ts'
import { createPrivateAskOpenAITransport } from './creative-flow-openai-private.ts'
import { bindResearchRequest, inspectResearchResponse } from './creative-flow-research-metering.ts'
import { matchesFinchPilotResearchBody, matchesIncumbentResearchBody } from './creative-flow-research-sender.ts'

const model = finchPilotResponses.model
const question = 'What did fictional Finch select?'
const source = 'Finch selected the blue panel. 🐦'
const input = [{ role: 'developer', content: source }]
const usage = {
  input_tokens: 100,
  input_tokens_details: { cached_tokens: 20, cache_write_tokens: 10 },
  output_tokens: 40,
  total_tokens: 140,
}
const response = { id: 'resp_FictionalFinch', status: 'completed', model, service_tier: 'default', usage }

test('Ask serializes explicit Sol medium without changing the existing Luna high request', () => {
  const pilot = finchPilotAskResponsesBody(question, source)
  const incumbent = responsesBody(question, source)
  assert.equal(ASK_MODEL, 'gpt-6-luna')
  assert.equal(pilot, incumbent.replace('"gpt-6-luna"', '"gpt-6.2-sol"').replace('"high"', '"medium"'))
  assert.notEqual(sha256(pilot), sha256(incumbent))
  assert.equal(JSON.parse(pilot).service_tier, 'default')
  assert.equal(JSON.parse(pilot).input, JSON.stringify({ question, source }))
  const expiresAt = '2027-01-09T22:00:00.000Z'
  assert.equal(
    worstCaseMicros({
      ...finchPilotResponses.price,
      expiresAt,
      requestSha256: sha256(pilot),
      inputTokensUpperBound: 16_000,
    }),
    null,
  )
})

test('old Ask transport refuses the pilot bytes even with a matching byte digest and never dials', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-23T12:00:00.000Z') })
  const dial = t.mock.method(https, 'request', () => assert.fail('Unexpected provider dial'))
  const body = finchPilotAskResponsesBody(question, source)
  const { signal } = new AbortController()
  const payer = {
    projectId: '00000000-0000-4000-8000-000000000001',
    resourceId: '00000000-0000-4000-8000-000000000002',
    payerAccountId: '00000000-0000-4000-8000-000000000003',
    providerOrg: 'org_finch',
    providerProject: 'proj_finch',
  }
  const lease = {
    payer,
    model: ASK_MODEL,
    routeId: ASK_ROUTE,
    url: ASK_URL,
    stop: signal,
    quote: {
      expiresAt: '2026-12-23T12:01:00.000Z',
      requestSha256: sha256(body),
      inputTokensUpperBound: 16_000,
      inputMicrosPerMillion: 250_000,
      cachedMicrosPerMillion: 125_000,
      cacheWriteMicrosPerMillion: 250_000,
      outputMicrosPerMillion: 500_000,
    },
  }
  await assert.rejects(
    createPrivateAskOpenAITransport(lease, '2027-01-09T23:00:00.000Z')(ASK_URL, {
      method: 'POST',
      redirect: 'error',
      body,
      signal,
      headers: {
        Authorization: 'Bearer fixture-only',
        'OpenAI-Organization': payer.providerOrg,
        'OpenAI-Project': payer.providerProject,
        'Content-Type': 'application/json',
      },
    }),
    /Private Responses request refused/,
  )
  assert.equal(dial.mock.callCount(), 0)
})

test('Ask reads the exact quotation and four counters at the explicit pilot rates', () => {
  const output = [
    {
      type: 'message',
      role: 'assistant',
      status: 'completed',
      content: [{ type: 'output_text', text: JSON.stringify({ answer: 'The blue panel.', evidenceQuote: source }) }],
    },
  ]
  const accepted = readFinchPilotAskEvidence({ ...response, output }, source, 100)
  assert.deepEqual(accepted, {
    responseId: response.id,
    answer: 'The blue panel.',
    evidenceQuote: source,
    usedMicros: 567,
    usage: { inputTokens: 100, cachedInputTokens: 20, cacheWriteInputTokens: 10, outputTokens: 40, totalTokens: 140 },
  })
  assert.equal(readFinchPilotAskEvidence({ ...response, output, model: ASK_MODEL }, source, 100), null)
  assert.equal(readFinchPilotAskEvidence({ ...response, output, service_tier: 'flex' }, source, 100), null)
  assert.equal(
    readFinchPilotAskEvidence(
      {
        ...response,
        output,
        usage: {
          ...usage,
          input_tokens_details: { cached_tokens: 20 },
        },
      },
      source,
      100,
    ),
    null,
  )
})

for (const [phase, tools, otherTools] of [
  ['b1', b1Tools, b2Tools],
  ['b2', b2Tools, b1Tools],
] as const) {
  test(`Prototype ${phase} serializes the phase tools and prices complete, Standard Sol evidence`, () => {
    const limits = { maxInputBytes: 16_384, toolSchemaSha256: finchToolSchemaDigest(tools) }
    const body = finchPilotPrototypeResponsesBody(phase, input, tools, 64, limits)
    assert.equal(
      body,
      JSON.stringify({
        model: 'gpt-6.2-sol',
        input,
        tools,
        reasoning: { effort: 'medium' },
        store: false,
        stream: false,
        parallel_tool_calls: false,
        service_tier: 'default',
        max_output_tokens: 64,
      }),
    )
    assert.throws(() => finchPilotPrototypeResponsesBody(phase, input, otherTools, 64, limits), /pilot request refused/)
    assert.throws(
      () =>
        finchPilotPrototypeResponsesBody(phase, input, tools, 64, {
          ...limits,
          maxInputBytes: Buffer.byteLength(body) - 1,
        }),
      /pilot request refused/,
    )
    const output = [
      {
        type: 'function_call',
        status: 'completed',
        name: finchPhase[phase].submit,
        call_id: 'fc_test',
        arguments: '{}',
      },
    ]
    const meterLimits = { phase, inputBound: 100, maxOutputTokens: 64, boundMicros: 567 }
    assert.deepEqual(readFinchPilotPrototypeReceipt({ ...response, output }, meterLimits), {
      responseId: response.id,
      model,
      serviceTier: 'default',
      inputTokens: 100,
      cachedTokens: 20,
      cacheWriteTokens: 10,
      outputTokens: 40,
      totalTokens: 140,
      costMicros: 567,
    })
    for (const change of [
      { model: finchModel },
      { service_tier: 'flex' },
      { usage: { ...usage, total_tokens: 141 } },
      { usage: { ...usage, input_tokens_details: { cached_tokens: 20 } } },
    ]) {
      assert.throws(
        () => readFinchPilotPrototypeReceipt({ ...response, output, ...change }, meterLimits),
        /evidence unavailable/,
      )
    }
    assert.throws(
      () =>
        readFinchPilotPrototypeReceipt(
          { ...response, output },
          {
            ...meterLimits,
            boundMicros: 566,
          },
        ),
      /evidence unavailable/,
    )
  })
}

test('Research validates the explicit nine-key wire while the incumbent eight-key sender cannot use it', async () => {
  const tools = [
    'research_read_context',
    'research_write_draft',
    'research_submit_result',
    'research_report_blocker',
  ].map((name) => ({ type: 'function', name, description: name, parameters: {}, strict: false }))
  const incumbent = {
    model: 'gpt-6.1-sol',
    input,
    tools,
    store: false,
    stream: false,
    parallel_tool_calls: false,
    service_tier: 'default',
    max_output_tokens: 64,
  }
  const pilot = { ...incumbent, model, reasoning: { effort: 'medium' } }
  const body = JSON.stringify(pilot)
  assert.equal(Object.keys(pilot).length, 9)
  assert.equal(matchesFinchPilotResearchBody(body, 64), true)
  assert.equal(matchesIncumbentResearchBody(body, incumbent.model, 64), false)
  assert.equal(matchesIncumbentResearchBody(body, model, 64), false)
  assert.equal(matchesIncumbentResearchBody(JSON.stringify(incumbent), incumbent.model, 64), true)
  assert.equal(matchesFinchPilotResearchBody(JSON.stringify({ ...incumbent, model }), 64), false)
  const evidence = bindResearchRequest(
    {
      policySha256: 'a'.repeat(64),
      model,
      framingTokens: 64,
      maxInputBytes: 2_048,
      maxOutputTokens: 64,
      boundMicros: 5_920,
    },
    { body, inputBound: 2_112, amountUsd: 0.00592 },
  )
  assert.equal(evidence.requestSha256, sha256(body))
  const { receipt } = await inspectResearchResponse(
    Response.json(response),
    evidence,
    model,
    new AbortController().signal,
  )
  assert.deepEqual(receipt, {
    policySha256: evidence.policySha256,
    requestSha256: evidence.requestSha256,
    responseId: response.id,
    model,
    serviceTier: 'default',
    inputTokens: 100,
    cachedTokens: 20,
    cacheWriteTokens: 10,
    outputTokens: 40,
    totalTokens: 140,
  })

  for (const patch of [
    { model: incumbent.model },
    { max_output_tokens: 65 },
    { reasoning: { effort: 'high' } },
    { reasoning: { effort: 'medium', summary: 'auto' } },
    { service_tier: 'priority' },
    { store: true },
    { tools: b1Tools },
    { previous_response_id: response.id },
  ])
    assert.equal(matchesFinchPilotResearchBody(JSON.stringify({ ...pilot, ...patch }), 64), false)
})
