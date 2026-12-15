import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import { suite, unit } from '../support/harness.mjs'
import { researchRouteOverlay, startMockResponses } from '../support/mock-responses.mjs'

const patch = await readFile(new URL('../../packages/dsh-bundle/cordis.patch.yml', import.meta.url), 'utf8')
const routeId = 'research-sol-medium-v1'
const model = {
  start: startMockResponses,
  env: { OPENAI_RESEARCH_API_KEY: 'synthetic-only' },
  overlay(baseURL) {
    assert.equal(new URL(baseURL).hostname, '127.0.0.1')
    return researchRouteOverlay(patch, baseURL)
  },
}
const { world, cleanup } = suite('sophia-creative-model-boundary', { model })
after(cleanup)

const complete = { input_tokens: 321, output_tokens: 22, total_tokens: 343 }
const usageCases = [
  ['complete usage', complete, 0.000862, { inputTokens: 321, outputTokens: 22 }],
  ['fully cached input', { ...complete, input_tokens_details: { cached_tokens: 321 } }, 0.000253,
    { inputTokens: 0, outputTokens: 22, cacheReadTokens: 321 }],
  ['fully cache-written input', { ...complete, input_tokens_details: { cache_write_tokens: 321 } }, 0.001023,
    { inputTokens: 0, outputTokens: 22, cacheWriteTokens: 321 }],
  ['cache reads and writes', { ...complete, input_tokens_details: { cached_tokens: 221, cache_write_tokens: 100 } }, 0.000493,
    { inputTokens: 0, outputTokens: 22, cacheReadTokens: 221, cacheWriteTokens: 100 }],
  ['missing output', { ...complete, output_tokens: undefined }],
  ['missing output with a matching normalized total', { ...complete, output_tokens: undefined, total_tokens: 321 }],
  ['missing input', { ...complete, input_tokens: undefined }],
  ['missing input and total', { ...complete, input_tokens: undefined, total_tokens: undefined }],
  ['missing total', { ...complete, total_tokens: undefined }],
  ['inconsistent total', { ...complete, total_tokens: 342 }],
  ['cache exceeds the reported input', { ...complete, input_tokens_details: { cached_tokens: 300, cache_write_tokens: 30 } }],
  ['all zero usage', { input_tokens: 0, output_tokens: 0, total_tokens: 0 }],
]

for (const [role, operations, reserve, settle] of [
  ['sophia-research-md-v1', 'research', 'reserve', 'settle'],
  ['sophia-html-designer-v1', 'design', 'design/reserve', 'design/settle'],
]) {
  for (const status of [429, 500]) {
    test(`${role} ends after one ${status} without a provider retry or settled zero usage`, async (t) => {
      const w = await world(t)
      await w.start()
      w.llm.script({ status }, { text: 'An unauthorized retry would see this fictional response.' })
      w.send(w.cmd('create', { role, route: routeId, text: 'Use only fictional Finch information.' }))
      await w.service.waitFor(() => w.turnEnds().length === 1, 25_000, 'the provider refusal ends the turn')
      const [{ data }] = w.turnEnds()
      assert.equal(data.reason.kind, 'error')
      assert.deepEqual(w.llm.requests.map(({ url, body }) => [url, body.model]), [
        ['/v1/responses', unit.model_routes[routeId].model],
      ])
      const observed = w.service[operations].filter(({ op }) => op === reserve || op === settle)
      assert.deepEqual(observed.map(({ op }) => op), [reserve, settle])
      assert.equal(observed[0].body.provider, 'openai-research')
      assert.equal(observed[1].body.outcome, 'uncertain')
      assert.equal('costUsd' in observed[1].body, false)
      assert.equal('usage' in observed[1].body, false)
    })
  }

  for (const [name, usage, costUsd, counts] of usageCases) {
    test(`${role} accounts for ${name} on the installed recorded route`, async (t) => {
      const w = await world(t)
      await w.start()
      w.llm.script({ text: 'Fictional Finch response.', usage })
      w.send(w.cmd('create', { role, route: routeId, text: 'Use only fictional Finch information.' }))
      await w.service.waitFor(() => w.turnEnds().length === 1, 25_000, 'the completed provider response ends the turn')
      assert.equal(w.turnEnds()[0].data.reason.kind, 'completed')
      assert.deepEqual(w.llm.requests.map(({ url, body }) => [url, body.model]), [
        ['/v1/responses', unit.model_routes[routeId].model],
      ])
      const observed = w.service[operations].filter(({ op }) => op === reserve || op === settle)
      assert.deepEqual(observed.map(({ op }) => op), [reserve, settle])
      const { outcome, ...settlement } = observed[1].body
      if (costUsd === undefined) {
        assert.equal(outcome, 'uncertain')
        assert.equal('costUsd' in settlement, false)
        assert.equal('usage' in settlement, false)
      } else {
        assert.equal(outcome, 'settled')
        assert.equal(settlement.costUsd, costUsd)
        assert.deepEqual(settlement.usage, { ...counts, provider: 'openai-research', model: unit.model_routes[routeId].model })
      }
    })
  }
}
