import assert from 'node:assert/strict'
import { readFileSync, realpathSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { loadRuntimeUnit } from '../../scripts/lib/common.mjs'
import { parseCordisYaml } from '../../scripts/lib/patch-lint.mjs'
import { checkModelRoutes } from '../../scripts/lib/gate.mjs'
import {
  FINCH_SERVICE_ROUTE,
  SERVICE_ROUTE,
  assertRecordedComposition,
  overlayRows,
} from '../../scripts/lib/service-overlay.mjs'
import { parseConfig, replyServiceSettings } from '../../packages/dsh-bundle/dist/index.js'
import { startMockResponses } from '../support/mock-responses.mjs'

const unit = loadRuntimeUnit()
const route = unit.model_routes[FINCH_SERVICE_ROUTE]
const fixtureKey = 'sk-sophia-finch-reference-dummy'
const patch = parseCordisYaml(
  readFileSync(new URL('../../packages/dsh-bundle/cordis.patch.yml', import.meta.url), 'utf8'),
)
const rows = patch.flatMap((row) => [row, ...(row.insert ?? [])])
const bridge = rows.find((row) => row.id === 'sophia-control-bridge').config
const providers = rows.find((row) => row.id === 'llm-pi-ai').config
const providerProfile = providers.providers[route.provider]

test('the recorded Finch and Luna reply routes require an explicit service overlay and exact closure', () => {
  assert.deepEqual(
    checkModelRoutes(
      rows.map((row) => ({ ...row, patchedBy: ['@sophia/dsh-bundle'] })),
      unit,
    ),
    [],
  )
  assert.deepEqual(
    [route.provider, route.model, route.reasoningEffort, route.credential_ref, route.serviceTier],
    ['openai-finch-reply', 'gpt-6.2-sol', 'medium', 'OPENAI_API_KEY', 'default'],
  )
  assert.deepEqual(route.prices, { input: 2, cacheRead: 0.1, cacheWrite: 2.5, output: 10 })
  assert.equal(unit.model_route.model, 'gpt-6-luna')
  assert.equal(unit.model_routes[SERVICE_ROUTE].reasoningEffort, 'high')
  assert.equal(unit.model_routes['research-sol-medium-v1'].model, 'gpt-6.1-sol')
  const base = parseConfig(bridge)
  const executorDigestEnv = 'FIXTURE_EXECUTOR_DIGEST'
  const digest = 'a'.repeat(64)
  const settings = (parsed, expected) =>
    replyServiceSettings(
      parsed.replies,
      parsed.routes,
      { [executorDigestEnv]: expected },
      () => {},
      () => digest,
    )
  assert.equal(base.replies, null)
  assert.equal(settings(base, digest), null)
  const makeOverlay = (routeId, providerConfig) =>
    overlayRows([
      { id: 'sophia-control-bridge', config: { ...bridge, replies: { mode: 'service', routeId, executorDigestEnv } } },
      ...(providerConfig ? [{ id: 'llm-pi-ai', config: providerConfig }] : []),
    ])
  const recorded = { bridge, providers, parseConfig }
  for (const routeId of [SERVICE_ROUTE, FINCH_SERVICE_ROUTE]) {
    const overlay = makeOverlay(routeId)
    assertRecordedComposition(overlay, recorded)
    const parsed = parseConfig(overlay.bridge)
    assert.equal(settings(parsed, 'b'.repeat(64)), null)
    const selected = settings(parsed, digest)
    assert.equal(selected.routeId, routeId)
    assert.deepEqual(selected.route, {
      provider: unit.model_routes[routeId].provider,
      model: unit.model_routes[routeId].model,
      reasoningEffort: unit.model_routes[routeId].reasoningEffort,
      maxTokens: unit.model_routes[routeId].maxTokens,
    })
  }
  assert.throws(
    () => assertRecordedComposition(makeOverlay('research-sol-medium-v1'), recorded),
    /recorded conversation routes/,
  )
  assert.throws(
    () =>
      parseConfig({ ...bridge, roleRoutes: { ...bridge.roleRoutes, 'sophia-research-md-v1': FINCH_SERVICE_ROUTE } }),
    /service replies only/,
  )
  const loopback = structuredClone(providers)
  loopback.providers[route.provider].baseURL = 'http://127.0.0.1:9/v1'
  assertRecordedComposition(makeOverlay(FINCH_SERVICE_ROUTE, loopback), recorded)
  assert.throws(
    () => assertRecordedComposition(makeOverlay(SERVICE_ROUTE, loopback), recorded),
    /numeric loopback test endpoint/,
  )
  loopback.providers[route.provider].apiKeyEnv = 'OTHER_KEY'
  assert.throws(
    () => assertRecordedComposition(makeOverlay(FINCH_SERVICE_ROUTE, loopback), recorded),
    /numeric loopback test endpoint/,
  )
})

/** Resolve the same frozen adapter and pi-ai library dsh-base ships without launching a workspace dsh. */
async function adapters() {
  const dsh = realpathSync(new URL('../../runtime/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js', import.meta.url))
  const base = createRequire(dsh).resolve('@deepseek-ai/dsh-base/package.json')
  const adapterPath = createRequire(base).resolve('@deepseek-ai/dsh-llm-pi-ai')
  const piSpecifier = '@earendil-works/pi-ai/api/openai-responses'
  const hook = registerHooks({
    resolve(specifier, context, next) {
      return next(
        specifier,
        specifier === piSpecifier ? { ...context, conditions: [...context.conditions, 'import'] } : context,
      )
    },
  })
  let piPath
  try {
    piPath = createRequire(adapterPath).resolve(piSpecifier)
  } finally {
    hook.deregister()
  }
  const [adapter, pi] = await Promise.all([import(pathToFileURL(adapterPath).href), import(pathToFileURL(piPath).href)])
  return { adapter, pi }
}

test('the pinned dsh adapter serializes the Finch model and medium effort', async (t) => {
  const { adapter, pi } = await adapters()
  const provider = await startMockResponses()
  t.after(() => provider.close())
  let registered
  const requestedRefs = []
  adapter.apply(
    {
      fiber: {},
      inject() {},
      on() {},
      get(name) {
        if (name !== 'credentials') return undefined
        return {
          async resolve(ref) {
            requestedRefs.push(ref)
            return ref === route.credential_ref ? { value: fixtureKey } : undefined
          },
        }
      },
      llm: {
        registerConfigurableProviders() {},
        registerModelDiscovery() {},
        registerAdapter(routes, value) {
          assert.deepEqual(routes, [route.provider])
          registered = value
        },
      },
    },
    adapter.Config({
      providers: {
        [route.provider]: { ...providerProfile, baseURL: provider.baseURL },
      },
    }),
  )
  assert.ok(registered)

  // This is the ordinary reply's prepared, text-only, tool-free call shape.
  const call = await registered.prepareCall(route.provider, route.model)
  const messages = [{ role: 'user', content: [{ type: 'text', text: 'Fictional Finch Work question.' }] }]
  const chunks = await Array.fromAsync(
    call.stream({
      provider: route.provider,
      model: route.model,
      reasoningEffort: route.reasoningEffort,
      serviceTier: route.serviceTier,
      maxTokens: route.maxTokens,
      messages,
      tools: [],
      signal: AbortSignal.timeout(3000),
    }),
  )
  assert.ok(chunks.some((chunk) => chunk.type === 'finish' && chunk.reason.kind === 'stop'))
  assert.deepEqual(requestedRefs, [route.credential_ref])
  assert.ok(
    chunks.some((chunk) => chunk.type === 'usage' && chunk.usage.inputTokens === 1 && chunk.usage.outputTokens === 1),
  )
  assert.equal(provider.requests.length, 1)
  const [dshRequest] = provider.requests
  const commonShape = (request) => ({
    url: request.url,
    model: request.body.model,
    reasoningEffort: request.body.reasoning?.effort,
    maxTokens: request.body.max_output_tokens,
    tools: request.body.tools ?? [],
    authorization: request.headers.authorization,
  })
  const expectedShape = {
    url: '/v1/responses',
    model: route.model,
    reasoningEffort: route.reasoningEffort,
    maxTokens: route.maxTokens,
    tools: [],
    authorization: `Bearer ${fixtureKey}`,
  }
  assert.deepEqual(commonShape(dshRequest), expectedShape)
  assert.equal(Object.hasOwn(dshRequest.body, 'service_tier'), false)

  // The lower-level library can serialize the full tuple when actually handed the tier.
  await Array.fromAsync(
    pi.stream(
      {
        id: route.model,
        name: 'Fictional Finch wire fixture',
        provider: 'openai',
        api: route.api,
        baseUrl: provider.baseURL,
        reasoning: true,
        input: ['text'],
        cost: route.prices,
        contextWindow: route.contextWindow,
        maxTokens: route.maxTokens,
        compat: { supportsLongCacheRetention: false },
      },
      { messages },
      {
        apiKey: fixtureKey,
        reasoningEffort: route.reasoningEffort,
        serviceTier: route.serviceTier,
        maxTokens: route.maxTokens,
        maxRetries: 0,
        signal: AbortSignal.timeout(3000),
      },
    ),
  )
  assert.equal(provider.requests.length, 2)
  const [, piRequest] = provider.requests
  assert.deepEqual(commonShape(piRequest), expectedShape)
  assert.equal(piRequest.body.service_tier, route.serviceTier)

  provider.script({ status: 429 }, { text: 'a fallback must never be reached' })
  const failure = await Array.fromAsync(
    call.stream({
      provider: route.provider,
      model: route.model,
      reasoningEffort: route.reasoningEffort,
      maxTokens: route.maxTokens,
      messages,
      tools: [],
      signal: AbortSignal.timeout(3000),
    }),
  )
  assert.ok(failure.some((chunk) => chunk.type === 'finish' && chunk.reason.kind === 'error'))
  assert.equal(provider.requests.length, 3)
  assert.deepEqual(commonShape(provider.requests[2]), expectedShape)
})
