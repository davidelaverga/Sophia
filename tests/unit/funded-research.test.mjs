import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'

// The same tests can load the exact package materialized from the recorded archive.
const bundle = process.env.CF06F_FIXTURE_BUNDLE
  ? pathToFileURL(join(process.env.CF06F_FIXTURE_BUNDLE, 'dist/'))
  : new URL('../../packages/dsh-bundle/dist/', import.meta.url)
const { ControlBridge, FundedResearchSender, parseConfig } = await import(new URL('index.js', bundle))
const { FUNDED_RESEARCH_INPUT, FUNDED_RESEARCH_PROVIDER, FUNDED_RESEARCH_ROLE, FUNDED_RESEARCH_ROUTE } = await import(new URL('funded-research.js', bundle))
const toolNames = ['research_read_context', 'research_write_draft', 'research_submit_result', 'research_report_blocker']
const prices = { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 }
const runtimeToken = 'fictional-runtime-proof'
const sessionUnit = 'fixture-unit'
const providerResponseId = 'resp_Finch-fixture_01'

function policy() {
  return {
    projectId: randomUUID(), nativeResourceId: randomUUID(), resourceId: randomUUID(), ownerId: randomUUID(),
    payerAccountId: randomUUID(), vaultRef: randomUUID(), executorDigest: 'a'.repeat(64),
    providerOrg: 'org-fictional', providerProject: 'proj-fictional', model: 'finch-fixture-snapshot',
    maxInputBytes: 2400, framingTokens: 200, maxOutputTokens: 64, timeoutMs: 180, prices,
  }
}

async function fixture(t, scenario = 'success', { envelope = {}, boundMicros = 7140, responseIdentity = { id: providerResponseId } } = {}) {
  const pin = { ...policy(), ...envelope }
  const journalDir = await mkdtemp(join(tmpdir(), 'funded-research-'))
  t.after(() => rm(journalDir, { recursive: true, force: true }))
  const binding = { projectId: pin.projectId, resourceId: pin.nativeResourceId, attemptId: randomUUID(), goalId: randomUUID(),
    goalRevision: 1, authorityEpoch: 1, runtimeUnitId: sessionUnit }
  const nativeSessionId = `sophia-${binding.attemptId}`
  const command = { schema: 'sophia.runtime-command.v1', commandId: randomUUID(), kind: 'create', binding,
    expectedNativeSessionId: null, contextPacketId: randomUUID(),
    payload: { role: FUNDED_RESEARCH_ROLE, route: FUNDED_RESEARCH_ROUTE, text: FUNDED_RESEARCH_INPUT } }
  const events = []
  const reservationId = randomUUID()
  const taskId = randomUUID()
  let claimCount = 0
  let bridgeId
  let guarded
  let catalog
  let agent
  let optionsAtCreate
  const hooks = new Map()
  const tools = []
  const denied = []
  const sender = new FundedResearchSender(pin, {
    async claim(proof) {
      events.push('claim')
      assert.deepEqual(proof.tokenSha256, createHash('sha256').update(runtimeToken).digest())
      assert.equal(proof.runtimeUnitId, sessionUnit)
      assert.equal(proof.bridgeInstanceId, bridgeId)
      assert.deepEqual(proof.request, { attemptId: binding.attemptId, nativeSessionId, reservationId })
      if (++claimCount > 1 || scenario === 'replay') return null
      return { ...pin, taskId, reservationId, routeId: FUNDED_RESEARCH_ROUTE, boundMicros: scenario === 'bound mismatch' ? boundMicros + 1 : boundMicros,
        expiresAt: new Date(Date.now() + (scenario === 'expired' ? -100 : 4000)).toISOString() }
    },
    async resolveVault(locator) {
      events.push('vault')
      assert.deepEqual(locator, Object.fromEntries(['projectId', 'ownerId', 'payerAccountId', 'vaultRef', 'providerOrg', 'providerProject'].map((key) => [key, pin[key]])))
      return 'fictional-project-only'
    },
    async fetch(url, init) {
      events.push('provider')
      assert.equal(url, 'https://api.openai.com/v1/responses')
      assert.equal(init.redirect, 'error')
      assert.equal(init.headers.authorization, 'Bearer fictional-project-only')
      assert.equal(init.headers['OpenAI-Project'], pin.providerProject)
      const body = JSON.parse(init.body)
      assert.equal(body.store, false)
      assert.equal(body.parallel_tool_calls, false)
      assert.equal(body.service_tier, 'default')
      assert.equal(body.max_output_tokens, 64)
      assert.deepEqual(body.tools.map(({ name }) => name), toolNames)
      assert.deepEqual(body.input, [{ role: 'user', content: FUNDED_RESEARCH_INPUT }])
      if (scenario === 'timeout') await delay(240)
      if (scenario === 'body timeout') return new Response(new ReadableStream({ pull: () => delay(240) }))
      if (scenario === 'http failure') return new Response(null, { status: 429 })
      return Response.json({ ...responseIdentity, model: pin.model, status: 'completed', service_tier: scenario === 'tier mismatch' ? 'priority' : 'default',
        output: [{ type: 'function_call', name: 'research_read_context', call_id: 'call_fixture_only', arguments: '{}', status: 'completed' }],
        usage: { input_tokens: scenario === 'usage above quote' ? 2601 : 321, output_tokens: scenario === 'malformed usage' ? undefined : 22,
          total_tokens: scenario === 'usage above quote' ? 2623 : 343,
          input_tokens_details: { cached_tokens: 0, cache_write_tokens: 321 } } }, { headers: { 'x-request-id': 'req_fictional_transport' } })
    },
  })
  const ctx = {
    on(name, callback) { hooks.set(name, callback); return () => hooks.delete(name) },
    llm: { registerAdapter(names, adapter) { assert.deepEqual(names, [FUNDED_RESEARCH_PROVIDER]); catalog = adapter; return () => {} } },
    tools: { schemas: () => ['bash', 'web_fetch', 'research_search'].map((name) => ({ name })), guard(fn) { guarded = fn; return () => {} } },
    agentPresets: { resolve: async () => ({}), readDocument: async () => ({ content: 'fixture' }), mount: async () => {} },
    agents: { get: () => agent, currentInitiator: () => undefined, list: () => [],
      async create(options) {
        optionsAtCreate = options.agentOptions
        agent = { id: nativeSessionId, session: { snapshotEvents: () => [] }, followup: () => {} }
        await options.setup({ tools: { restrict: ({ deny }) => denied.push(...deny), register: (tool) => tools.push(tool.name) },
          systemPrompt: { section: ({ text }) => assert.doesNotMatch(text, /research_search|web_fetch/) } })
        return { agent }
      } },
    sessions: { flush: async () => {} },
  }
  const settlements = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.origin, 'https://fictional-service.invalid')
    const body = JSON.parse(init.body)
    if (url.pathname.endsWith('/reserve')) {
      events.push('reserve')
      bridgeId = init.headers['x-sophia-bridge-instance']
      assert.equal(body.amountUsd, boundMicros / 1_000_000)
      assert.equal(body.purpose, 'call')
      return Response.json({ kind: 'model', state: 'reserved', target: null, purpose: 'call', reservationId, amountUsd: body.amountUsd })
    }
    if (url.pathname.endsWith('/settle')) {
      events.push('settle')
      settlements.push(body)
      return Response.json({ reservationId, state: body.outcome, settledUsd: body.costUsd ?? null })
    }
    assert.fail(`unexpected ${url.pathname}`)
  })
  const bridge = new ControlBridge(ctx, { service: { baseUrl: 'https://fictional-service.invalid', token: runtimeToken },
    journalDir, workspace: journalDir, runtimeUnitId: sessionUnit, routes: {}, roleRoutes: {}, research: null,
    fundedResearch: sender, log: () => {} })
  bridge.connect = async () => {}
  const stop = bridge.start()
  t.after(stop)
  assert.deepEqual((await bridge.advertisedRoles()).map(({ id, route }) => [id, route]), [[FUNDED_RESEARCH_ROLE, FUNDED_RESEARCH_ROUTE]])
  assert.equal((await bridge.execute({ ...command, payload: { ...command.payload, text: 'outside the reviewed task' } }))[0].stage, 'rejected')
  const receipt = await bridge.execute(command)
  assert.equal(receipt[0].stage, 'delivered')
  assert.equal((await bridge.execute(command))[0].stage, 'delivered')
  assert.equal((await bridge.execute({ ...command, commandId: randomUUID(), kind: 'input', payload: { text: 'extra input' } }))[0].stage, 'rejected')
  assert.deepEqual(optionsAtCreate, { provider: FUNDED_RESEARCH_PROVIDER, model: pin.model, maxTokens: pin.maxOutputTokens })
  assert.deepEqual(new Set(tools), new Set(toolNames))
  assert.deepEqual(denied, ['bash', 'web_fetch', 'research_search'])
  assert.match(guarded({ agent, name: 'research_search' }), /only use/)
  assert.equal(guarded({ agent, name: 'research_read_context' }), undefined)
  assert.equal(await hooks.get('agent/request-error')({ agent }, assert.fail), undefined)
  assert.equal((await catalog.resolveModel(FUNDED_RESEARCH_PROVIDER, pin.model)).defaultMaxTokens, 64)
  await assert.rejects(Array.fromAsync(catalog.stream()), /private bridge/)
  const options = { ...optionsAtCreate, sessionId: nativeSessionId, messages: [
    { role: 'user', content: [{ type: 'text', text: FUNDED_RESEARCH_INPUT }], source: { hidden: 'must not enter provider wire' } },
  ], tools: toolNames.map((name) => ({ name, description: name, parameters: { type: 'object' } })) }
  const stream = (values = options) => hooks.get('llm/stream')(values, assert.fail)
  return { bridge, events, settlements, options, receipt, stream,
    run: (values = options) => Array.fromAsync(stream(values)) }
}

test('stock recorded configuration cannot enable the private funded route', () => {
  for (const [id, provider] of [[FUNDED_RESEARCH_ROUTE, 'other'], ['other', FUNDED_RESEARCH_PROVIDER]]) {
    assert.throws(() => parseConfig({ protocolVersion: 1, routes: { [id]: { provider, model: 'fixture', maxTokens: 64 } } }), /isolated runtime/)
  }
})

test('funded Finch Research requires the recorded Standard prices before it can dispatch', () => {
  const access = { claim: assert.fail, resolveVault: assert.fail, fetch: assert.fail }
  const pin = { ...policy(), model: 'gpt-6.2-sol' }
  assert.throws(() => new FundedResearchSender({ ...pin, prices: { ...pin.prices, cacheWrite: 0 } }, access), /Standard tariff/)
  assert.equal(new FundedResearchSender(pin, access).policy.model, 'gpt-6.2-sol')
})

test('funded Research rejects an envelope at or above the flat-price context threshold before it can dispatch', () => {
  const access = { claim: assert.fail, resolveVault: assert.fail, fetch: assert.fail }
  const pin = { ...policy(), maxInputBytes: 262_144, maxOutputTokens: 64 }
  // The R1F defect admitted 274,144 input tokens, before charging for output.
  assert.throws(() => new FundedResearchSender({ ...pin, framingTokens: 12_000 }, access), /flat-price context threshold/)
  assert.throws(() => new FundedResearchSender({ ...pin, framingTokens: 9792 }, access), /flat-price context threshold/)
  assert.throws(() => new FundedResearchSender({ ...pin, framingTokens: 9791, maxOutputTokens: 65 }, access), /flat-price context threshold/)
})

test('funded Research prices the complete envelope one token below the threshold and keeps claim replay fenced', async (t) => {
  // 262,144 wire bytes + 9,791 framing tokens + 64 output tokens = 271,999.
  // 271,935 × 2.5 + 64 × 10 = 680,477.5 micro-USD, rounded up once.
  const maxLengthId = 'resp_' + 'f'.repeat(195)
  const w = await fixture(t, 'success', { envelope: { maxInputBytes: 262_144, framingTokens: 9791 }, boundMicros: 680_478,
    responseIdentity: { id: maxLengthId } })
  w.bridge.receiptsAcknowledged(w.receipt)
  await assert.rejects(w.run({ ...w.options, system: 'x'.repeat(262_144) }), /could not prepare and reserve/)
  assert.deepEqual(w.events, [], 'the serialized body includes more than the prompt and must fit before reserving')
  const chunks = await w.run()
  assert.equal(chunks.at(-1).reason.kind, 'tool-calls')
  assert.equal(w.settlements[0].costUsd, 0.001023)
  assert.equal(w.settlements[0].providerRequestId, maxLengthId)
  await assert.rejects(w.run(), /could not be verified/)
  assert.deepEqual(w.events, ['reserve', 'claim', 'vault', 'provider', 'settle', 'reserve', 'claim', 'settle'])
  assert.equal(w.settlements[1].outcome, 'uncertain')
})

test('funded Research waits for delivered acknowledgement and refuses unbounded or extra requests', async (t) => {
  const w = await fixture(t)
  const running = w.run()
  await delay(60)
  assert.deepEqual(w.events, [])
  w.bridge.receiptsAcknowledged(w.receipt)
  for (const change of [{ maxTokens: undefined }, { provider: 'openai-research' }, { purpose: 'compaction' },
    { tools: [...w.options.tools, { name: 'web_fetch' }] }, { system: '界'.repeat(1400) }]) {
    await assert.rejects(w.run({ ...w.options, ...change }), /could not prepare and reserve/)
  }
  const chunks = await running
  assert.equal(chunks.at(-1).reason.kind, 'tool-calls')
  assert.deepEqual(w.events, ['reserve', 'claim', 'vault', 'provider', 'settle'])
  assert.equal(w.settlements[0].outcome, 'settled')
  assert.equal(w.settlements[0].costUsd, 0.001023)
  assert.equal(w.settlements[0].providerRequestId, providerResponseId)
  assert.deepEqual(w.settlements[0].usage, { provider: FUNDED_RESEARCH_PROVIDER, model: w.options.model,
    inputTokens: 0, outputTokens: 22, cacheReadTokens: 0, cacheWriteTokens: 321 })
  await assert.rejects(w.run(), /could not be verified/)
  assert.deepEqual(w.events.slice(5), ['reserve', 'claim', 'settle'])
  assert.equal(w.settlements[1].outcome, 'uncertain')
})

for (const [name, id] of [
  ['missing', undefined], ['empty', ''], ['non-string', 17], ['non-alphanumeric start', '_resp_fixture'],
  ['embedded whitespace', 'resp_ fixture'], ['line ending', 'resp_fixture\n'], ['non-ASCII', 'resp_fïnch'],
  ['overlength', 'resp_' + 'f'.repeat(196)],
]) {
  test(`funded Research keeps exposure uncertain when the response ID fails the ${name} check`, async (t) => {
    const w = await fixture(t, 'success', { responseIdentity: { id } })
    w.bridge.receiptsAcknowledged(w.receipt)
    const emitted = []
    await assert.rejects(async () => {
      for await (const chunk of w.stream()) emitted.push(chunk)
    }, /could not be verified/)
    assert.deepEqual(emitted, [])
    assert.deepEqual(w.events, ['reserve', 'claim', 'vault', 'provider', 'settle'])
    const [settlement] = w.settlements
    assert.equal(settlement.outcome, 'uncertain')
    for (const field of ['providerRequestId', 'costUsd', 'usage']) assert.equal(field in settlement, false)
  })
}

for (const scenario of ['replay', 'bound mismatch', 'expired', 'timeout', 'body timeout', 'http failure', 'tier mismatch', 'malformed usage', 'usage above quote']) {
  test(`funded Research keeps exposure committed on ${scenario}`, async (t) => {
    const w = await fixture(t, scenario)
    w.bridge.receiptsAcknowledged(w.receipt)
    await assert.rejects(w.run(), /could not be verified/)
    const providerContact = ['timeout', 'body timeout', 'http failure', 'tier mismatch', 'malformed usage', 'usage above quote'].includes(scenario)
    assert.deepEqual(w.events, providerContact ? ['reserve', 'claim', 'vault', 'provider', 'settle'] : ['reserve', 'claim', 'settle'])
    assert.equal(w.settlements[0].outcome, 'uncertain')
    assert.equal('costUsd' in w.settlements[0], false)
  })
}
