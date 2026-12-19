import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import {
  bindResearchRequest,
  inspectResearchResponse,
  matchesResearchRequest,
  type ResearchMeteringPolicy,
} from './creative-flow-research-metering.ts'

const policy: ResearchMeteringPolicy = {
  policySha256: 'a'.repeat(64),
  model: 'finch-fixture',
  framingTokens: 512,
  maxInputBytes: 16_384,
  maxOutputTokens: 64,
  boundMicros: 42_880,
}
const prepared = { body: '{"query":"Finch 📋"}', inputBound: 16_896, amountUsd: 0.04288 }
const evidence = bindResearchRequest(policy, prepared)
const signal = new AbortController().signal

test('binds exact UTF-8 bytes and the installed full quote below the flat-price threshold', () => {
  assert.deepEqual(evidence, {
    policySha256: policy.policySha256,
    requestSha256: createHash('sha256').update(prepared.body).digest('hex'),
    requestBytes: 22,
    inputCap: 16_896,
    outputCap: 64,
    boundMicros: 42_880,
  })
  assert.equal(matchesResearchRequest(prepared.body, evidence), true)
  assert.equal(matchesResearchRequest(prepared.body.replace('Finch', 'Shore'), evidence), false)
  assert.throws(() => bindResearchRequest(policy, { ...prepared, amountUsd: 0.042879 }), /approved price envelope/)
  assert.throws(
    () =>
      bindResearchRequest(
        { ...policy, maxInputBytes: 262_144, framingTokens: 9792 },
        { ...prepared, inputBound: 271_936 },
      ),
    /approved price envelope/,
  )
})

const response = {
  id: 'resp_finch',
  status: 'completed',
  model: policy.model,
  service_tier: 'default',
  usage: {
    input_tokens: 321,
    output_tokens: 22,
    total_tokens: 343,
    input_tokens_details: { cached_tokens: 0, cache_write_tokens: 321 },
  },
}

test('retains aggregate provider evidence and passes the exact response bytes to the installed sender', async () => {
  const raw = JSON.stringify(response, null, 2)
  const inspected = await inspectResearchResponse(new Response(raw), evidence, policy.model, signal)
  assert.equal(await inspected.response.text(), raw)
  assert.deepEqual(inspected.receipt, {
    policySha256: policy.policySha256,
    requestSha256: evidence.requestSha256,
    responseId: 'resp_finch',
    model: policy.model,
    serviceTier: 'default',
    inputTokens: 321,
    cachedTokens: 0,
    cacheWriteTokens: 321,
    outputTokens: 22,
    totalTokens: 343,
  })
})

test('rejects missing evidence and inconsistent totals or cache counts', async () => {
  const variants = [
    { ...response, id: null },
    { ...response, id: response.id + '\n' },
    { ...response, service_tier: 'priority' },
    { ...response, usage: { ...response.usage, total_tokens: 342 } },
    { ...response, usage: { ...response.usage, input_tokens_details: { cached_tokens: 0 } } },
    { ...response, usage: { ...response.usage, input_tokens_details: { cached_tokens: 1, cache_write_tokens: 321 } } },
  ]
  for (const variant of variants) {
    await assert.rejects(inspectResearchResponse(Response.json(variant), evidence, policy.model, signal))
  }
  await assert.rejects(
    inspectResearchResponse(new Response('x'.repeat(262_145)), evidence, policy.model, signal),
    /byte limit/,
  )
})
