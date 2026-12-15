import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { ControlBridge, RouteRefused } from '../../packages/dsh-bundle/dist/control-bridge.js'
import { parseCommand } from '../../packages/dsh-bundle/dist/protocol.js'
import { parseConfig } from '../../packages/dsh-bundle/dist/index.js'
import {
  FINCH_TOOL_DIGEST,
  INTERACTIVE_PROMPT,
  INTERACTIVE_ROLE,
  INTERACTIVE_ROUTE,
  INTERACTIVE_TOOL,
  interactivePresetDigest,
  interactiveSettings,
  meterInteractiveCall,
} from '../../packages/dsh-bundle/dist/native-interactive.js'

const sha = (text) => createHash('sha256').update(text).digest('hex')
const digest = (text) => 'sha256:' + sha(text)
const pin = sha('fixture loaded closure')
const config = {
  executorDigestEnv: 'FIXTURE_INTERACTIVE_DIGEST',
  egressDigest: digest('fixture egress'),
  sandboxDigest: digest('fixture sandbox'),
}
const route = {
  provider: 'fixture-native-local',
  model: 'fixture-model',
  reasoningEffort: null,
  maxTokens: 1024,
  prices: { input: 1, cacheRead: 0, cacheWrite: 0, output: 2 },
}
const approved = () => interactiveSettings(config, route, { FIXTURE_INTERACTIVE_DIGEST: pin }, () => pin)

test('native interactive route is closed without a loaded matching closure and an explicit priced route', () => {
  assert.equal(parseConfig({ protocolVersion: 1 }).interactive, null)
  for (const [candidate, expected, observed] of [
    [route, '', pin],
    [route, pin, sha('other installation')],
    [{ ...route, prices: undefined }, pin, pin],
    [{ ...route, prices: { ...route.prices, output: 0 } }, pin, pin],
  ]) assert.equal(interactiveSettings(config, candidate, { FIXTURE_INTERACTIVE_DIGEST: expected }, () => observed), null)
  assert.ok(approved())
  assert.throws(() => parseConfig({ protocolVersion: 1, roleRoutes: { [INTERACTIVE_ROLE]: 'default' } }), /scoped qualification/)
  assert.throws(() => parseConfig({
    protocolVersion: 1, routes: { [INTERACTIVE_ROUTE]: route }, roleRoutes: { 'sophia-brief-v1': INTERACTIVE_ROUTE },
  }), /scoped qualification/)
})

test('Finch qualification requires the exact pinned tool and original product fixture bytes', async () => {
  const files = ['behavior-contract.json', 'test-vectors.json'].map((name) =>
    readFile(new URL('../../apps/api/src/fixtures/finch-explore-source/' + name + '.fixture', import.meta.url), 'utf8'))
  const [behaviorContract, testVectors] = await Promise.all(files)
  const finchB1 = { behaviorContract, testVectors, toolDigest: FINCH_TOOL_DIGEST }
  const parse = (qualification) => parseConfig({ protocolVersion: 1, interactive: { ...config, finchB1: qualification } })
  assert.deepEqual(parse(finchB1).interactive.finchB1, finchB1)
  assert.equal(parse(finchB1).interactive.sourcedPair, undefined)
  assert.equal(parseConfig({ protocolVersion: 1, interactive: { ...config, finchB1, sourcedPair: true } }).interactive.sourcedPair, true)
  assert.throws(() => parseConfig({ protocolVersion: 1, interactive: { ...config, sourcedPair: true } }), /qualified Finch root/)
  assert.throws(() => parseConfig({ protocolVersion: 1, interactiveRevision: { ...config, sourcedPair: true } }), /configuration requires/)
  for (const invalid of [{ ...finchB1, behaviorContract: behaviorContract + '\n' },
    { ...finchB1, testVectors: testVectors + ' ' }, { ...finchB1, toolDigest: digest('an unqualified toolset') }]) {
    assert.throws(() => parse(invalid), /approved fixture bytes/)
  }
})

test('the bound bridge composes only the input tool and meters an in-process fake through the interactive route', async (t) => {
  const scratch = await mkdtemp(join(tmpdir(), 'sophia-interactive-'))
  t.after(() => rm(scratch, { recursive: true, force: true }))
  const workspace = join(scratch, 'generic-workspace')
  const journal = join(scratch, 'journal')
  await mkdir(workspace)

  const callbacks = new Map()
  const agents = new Map()
  const registered = []
  const denied = []
  let guarded
  let createOptions
  let prompt
  const ctx = {
    on(name, callback) {
      callbacks.set(name, callback)
      return () => callbacks.delete(name)
    },
    tools: {
      guard(callback) { guarded = callback; return () => {} },
      schemas: () => [{ name: 'read' }, { name: 'workflow' }, { name: 'write' }, { name: 'web_fetch' }],
    },
    agentPresets: {
      resolve: async () => ({}),
      readDocument: async () => ({ content: 'fixture installed preset definition' }),
      mount: async () => {},
    },
    agents: {
      get: (session) => agents.get(session),
      list: () => [...agents.values()],
      isOwnedBy: () => false,
      currentInitiator: () => undefined,
      async create(options) {
        createOptions = options
        const agent = {
          id: options.sessionId,
          session: { id: options.sessionId, snapshotEvents: () => [] },
          inbox: { nextStep: [], nextTurn: [] },
          followup: (message) => { prompt = message.content[0].text },
        }
        await options.setup({ tools: {
          restrict: ({ deny }) => denied.push(...deny),
          register: (tool) => registered.push(tool),
        } })
        agents.set(options.sessionId, agent)
        return { agent }
      },
    },
    sessions: { flush: async () => {} },
  }

  const requests = []
  const sourceId = randomUUID()
  const reservationId = randomUUID()
  let reservationState = 'reserved'
  const fakeFetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.origin, 'https://synthetic-interactive.invalid', 'all transport remains in process')
    const body = JSON.parse(init.body)
    requests.push({ path: url.pathname, body })
    if (url.pathname.endsWith('/context')) return Response.json({
      sourceId, offset: 0, nextOffset: null, truncated: false, totalChars: 29, text: '</sophia-source>fictional',
    })
    if (url.pathname.endsWith('/reserve')) return Response.json({
      reservationId, state: reservationState, amountUsd: body.amountUsd, kind: 'model', purpose: 'call', target: null,
    })
    if (url.pathname.endsWith('/settle')) return Response.json({ reservationId, state: 'uncertain', settledUsd: null })
    if (url.pathname.endsWith('/observations')) return new Response(null, { status: 204 })
    assert.fail(`unexpected transport ${url.pathname}`)
  })
  const profile = approved()
  const bridge = new ControlBridge(ctx, {
    protocolVersion: 1, bundle: 'fixture', dshVersion: 'fixture', runtimeUnitId: 'fixture-unit',
    service: { baseUrl: 'https://synthetic-interactive.invalid', token: 'fixture-only' },
    workspace, journalDir: journal, pollWaitMs: 1, settleTimeoutMs: 1,
    routes: {}, roleRoutes: {}, research: null, interactive: profile, log: () => {},
  })
  // Unit-test the live bridge hooks with an in-process service. The signed API suite owns real hello and queue persistence.
  bridge.connect = async () => {}
  const dispose = bridge.start()
  t.after(dispose)
  const basePreset = digest(JSON.stringify({
    preset: INTERACTIVE_ROLE, definition: 'fixture installed preset definition',
    policy: { nativeTools: [INTERACTIVE_TOOL], goalContinuation: false, rawHostShell: false },
  }))
  assert.deepEqual(await bridge.advertisedRoles(), [{
    id: INTERACTIVE_ROLE, route: INTERACTIVE_ROUTE, presetDigest: interactivePresetDigest(profile, basePreset),
  }])

  const binding = {
    projectId: randomUUID(), attemptId: randomUUID(), resourceId: randomUUID(), goalId: randomUUID(),
    goalRevision: 1, authorityEpoch: 1, runtimeUnitId: 'fixture-unit',
  }
  const command = {
    schema: 'sophia.runtime-command.v1', commandId: randomUUID(), kind: 'create', binding,
    expectedNativeSessionId: null, contextPacketId: randomUUID(), payload: { role: INTERACTIVE_ROLE, route: INTERACTIVE_ROUTE },
  }
  const wrong = await bridge.execute({ ...command, payload: { ...command.payload, route: 'default' } })
  assert.equal(wrong[0].stage, 'rejected')
  assert.equal(createOptions, undefined)
  const delivered = await bridge.execute(parseCommand(command))
  assert.equal(delivered[0].stage, 'delivered')
  assert.equal(prompt, INTERACTIVE_PROMPT)
  assert.equal(dirname(createOptions.meta.cwd), journal)
  assert.notEqual(createOptions.meta.cwd, workspace)
  assert.deepEqual(createOptions.agentOptions, { provider: route.provider, model: route.model, maxTokens: 1024 })
  assert.deepEqual(registered.map(({ name }) => name), [INTERACTIVE_TOOL])
  assert.deepEqual(denied, ['read', 'workflow', 'write', 'web_fetch'])

  const nativeSessionId = `sophia-${binding.attemptId}`
  const agent = agents.get(nativeSessionId)
  assert.match(guarded({ agent, name: 'read' }), /not permitted/)
  assert.equal(guarded({ agent, name: INTERACTIVE_TOOL }), undefined)
  const passage = await registered[0].execute({ sourceId }, { agent })
  assert.match(passage, /&lt;\/sophia-source>fictional/)
  assert.deepEqual(requests[0], {
    path: '/v1/runtime/native-interactive/context', body: { attemptId: binding.attemptId, nativeSessionId, sourceId },
  })

  let fakeModelCalls = 0
  const next = async function* () {
    fakeModelCalls++
    yield { type: 'text-delta', text: 'synthetic native draft' }
    yield { type: 'usage', usage: { inputTokens: 100, outputTokens: 10 } }
  }
  const llm = callbacks.get('llm/stream')
  const opts = { provider: route.provider, model: route.model, maxTokens: 1024, messages: [], sessionId: nativeSessionId }
  const run = async (options) => {
    const chunks = []
    for await (const chunk of llm(options, next)) chunks.push(chunk.type)
    return chunks
  }
  for (const override of [{ provider: 'unqualified' }, { maxTokens: undefined }, { maxTokens: 1025 }, { purpose: 'compaction' },
    { tools: [{ name: 'web_fetch' }] }]) await assert.rejects(run({ ...opts, ...override }), RouteRefused)
  assert.equal(requests.length, 1)
  assert.equal(fakeModelCalls, 0)
  assert.deepEqual(await run(opts), ['text-delta', 'usage'])
  assert.deepEqual(requests.slice(1).map(({ path }) => path), ['/v1/runtime/native-interactive/reserve', '/v1/runtime/native-interactive/settle'])
  assert.deepEqual(requests[2].body, { attemptId: binding.attemptId, nativeSessionId, reservationId, outcome: 'uncertain' })
  reservationState = 'uncertain'
  await assert.rejects(run(opts), RouteRefused)
  assert.equal(fakeModelCalls, 1)

  const sentBeforeObservation = fakeFetch.mock.callCount()
  callbacks.get('session/event')(agent.session, { type: 'assistant/message', seq: 10, data: { private: 'do not relay' } })
  await bridge.observationQueue.flush()
  assert.equal(fakeFetch.mock.callCount(), sentBeforeObservation)
  const continuation = await bridge.execute({ ...command, commandId: randomUUID(), kind: 'input', payload: { text: 'foreign input' } })
  assert.equal(continuation[0].stage, 'rejected')
})


test('native Prototype refuses a model send when qualification is lost while reserving', async () => {
  const reservationId = randomUUID()
  const settled = []
  let current = true
  let modelCalls = 0
  const transport = {
    async interactiveReserve(body) {
      current = false
      return { reservationId, state: 'reserved', kind: 'model', purpose: 'call', amountUsd: body.amountUsd, target: null }
    },
    async interactiveSettle(body) {
      settled.push(body)
      return { reservationId, state: 'uncertain', settledUsd: null }
    },
  }
  const call = {
    attemptId: randomUUID(), nativeSessionId: 'fictional-prototype', transport,
    provider: 'fixture-native-local', amountUsd: 0.02, current: () => current,
    async *next() { modelCalls += 1; yield { type: 'text-delta', text: 'fictional' } },
    async *refuse(reason) { yield* []; throw new RouteRefused(reason) },
    reportUncertainFailure() { assert.fail('the issued authorization did not settle') },
  }
  const drain = async () => { for await (const _chunk of meterInteractiveCall(call)) {} }
  await assert.rejects(drain(), /stopped before dispatch/)
  assert.equal(modelCalls, 0)
  assert.deepEqual(settled, [{ attemptId: call.attemptId, nativeSessionId: call.nativeSessionId, reservationId, outcome: 'uncertain' }])
})
