import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import { parseCordisYaml } from '../../scripts/lib/patch-lint.mjs'
import { suite, unit } from '../support/harness.mjs'
import { researchRouteOverlay, startMockResponses } from '../support/mock-responses.mjs'

const patch = await readFile(new URL('../../packages/dsh-bundle/cordis.patch.yml', import.meta.url), 'utf8')
const routeId = 'research-sol-medium-v1'
const model = {
  start: startMockResponses,
  env: { OPENAI_RESEARCH_API_KEY: 'synthetic-only' },
  overlay(baseURL) {
    assert.equal(new URL(baseURL).hostname, '127.0.0.1')
    const rows = parseCordisYaml(researchRouteOverlay(patch, baseURL))
    rows[0].config.providers['openai-research'].retryPolicy = { mode: 'normal', maxRetries: 0 }
    return JSON.stringify(rows)
  },
}
const { world, cleanup } = suite('sophia-research-zero-retry-profile', { model })
after(cleanup)

for (const status of [429, 500]) {
  test(`installed OpenAI Responses makes one request with an explicit zero-retry policy after HTTP ${status}`, async (t) => {
    const w = await world(t)
    await w.start()
    w.llm.script({ status }, { text: 'An unauthorized retry would see this fictional response.' })
    w.send(w.cmd('create', { role: 'sophia-research-md-v1', route: routeId, text: 'Use only fictional Finch information.' }))
    await w.service.waitFor(() => w.turnEnds().length === 1, 25_000, 'the provider refusal ends the turn')
    assert.equal(w.turnEnds()[0].data.reason.kind, 'error')
    assert.deepEqual(w.llm.requests.map(({ url, body }) => [url, body.model]), [
      ['/v1/responses', unit.model_routes[routeId].model],
    ])
    assert.equal(w.service.research.filter(({ op }) => op === 'reserve').length, 1)
    assert.equal(w.service.research.filter(({ op }) => op === 'settle').length, 1)
  })
}
