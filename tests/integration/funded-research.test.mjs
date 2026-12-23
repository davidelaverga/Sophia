import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { RUNTIME_DIR, loadRuntimeUnit } from '../../scripts/lib/common.mjs'
import { verifyProfile } from '../../scripts/lib/gate.mjs'
import { homeLayout } from '../../scripts/lib/profile.mjs'
import { launchRuntime } from '../../scripts/lib/runtime.mjs'
import { command, startFixtureService } from '../support/fixture-service.mjs'
import { stageRecordedProfile } from '../support/recorded-profile.mjs'

const unit = loadRuntimeUnit()
const pilot = unit.private_funded_routes.finch_solo_pilot

// Synthetic-only plugin injected by this test. Production has no loader for these private services.
const fakeComposition = (bundle) => `
import assert from 'node:assert/strict'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { ControlBridge, FundedResearchSender, inject } from ${JSON.stringify(pathToFileURL(join(bundle, 'dist/index.js')).href)}
export { inject }
export function apply(ctx, config) {
  const { policy, trace, taskId, boundMicros } = config
  const sendClaims = new Set()
  const record = (phase) => appendFileSync(trace, phase + '\\n')
  let calls = 0
  const sender = new FundedResearchSender(policy, {
    async claim(proof) {
      record('claim')
      const id = proof.request.reservationId
      if (sendClaims.has(id)) return null
      sendClaims.add(id)
      return { ...policy, taskId, reservationId: id, routeId: 'creative-flow-research-model-v1',
        boundMicros, expiresAt: new Date(Date.now() + 5000).toISOString() }
    },
    async resolveVault(locator) {
      record('vault')
      assert.equal(locator.vaultRef, policy.vaultRef)
      return 'fictional-isolated-key'
    },
    async fetch(url, init) {
      assert.equal(url, 'https://api.openai.com/v1/responses')
      record('provider')
      const body = JSON.parse(init.body)
      assert.equal(init.headers.authorization, 'Bearer fictional-isolated-key')
      assert.equal(body.model, policy.model)
      assert.deepEqual(body.reasoning, policy.model === ${JSON.stringify(pilot.model)} ? { effort: 'medium' } : undefined)
      assert.equal(Object.keys(body).length, body.reasoning ? 9 : 8)
      assert.equal(body.store, false)
      assert.equal(body.stream, false)
      assert.equal(body.parallel_tool_calls, false)
      assert.equal(body.max_output_tokens, policy.maxOutputTokens)
      assert.equal(body.service_tier, 'default')
      assert.equal(body.tools.length, 4)
      assert.ok(body.tools.every((t) => ['research_read_context', 'research_write_draft', 'research_submit_result', 'research_report_blocker'].includes(t.name)))
      appendFileSync(trace + '.bytes', Buffer.byteLength(init.body) + '\\n')
      calls++
      const isPilot = policy.model === ${JSON.stringify(pilot.model)}
      const step = config.steps[calls - 1]
      assert.ok(step)
      if (calls === 2) assert.ok(body.input.some((item) => item.type === 'function_call_output' && item.output.includes('Fixture question?')))
      if (isPilot && calls >= 3) assert.ok(body.input.some((item) => item.type === 'function_call_output' && item.output.includes('RETAINED-FINCH-82')))
      return Response.json({ id: 'resp_fictional_finch_' + calls, model: policy.model, status: 'completed', service_tier: 'default',
        output: [{ type: 'function_call', status: 'completed', call_id: 'call_fixture_' + calls, name: step.name,
          arguments: JSON.stringify(step.arguments) }],
        usage: { input_tokens: 321, output_tokens: 22, total_tokens: 343,
          input_tokens_details: { cached_tokens: 0, cache_write_tokens: 321 } } })
    },
  })
  const bridge = new ControlBridge(ctx, {
    protocolVersion: 1, bundle: '@sophia/dsh-bundle@0.1.0', dshVersion: ${JSON.stringify(unit.dsh.package_version)},
    runtimeUnitId: process.env.SOPHIA_RUNTIME_UNIT,
    service: { baseUrl: process.env.SOPHIA_BRIDGE_URL, token: process.env.SOPHIA_BRIDGE_TOKEN },
    journalDir: join(process.env.DSH_HOME, 'funded-fixture-journal'), workspace: process.cwd(), pollWaitMs: 100,
    settleTimeoutMs: 5000, routes: {}, roleRoutes: {}, research: null, fundedResearch: sender,
    log: (message) => process.stderr.write(message + '\\n'),
  })
  ctx.effect(() => { const stop = bridge.start(); return () => { void stop() } })
}
`

for (const model of ['finch-fixture-snapshot', pilot.model]) {
  test(`the recorded installed bridge runs isolated funded Research on ${model}`, { timeout: 60_000 }, async (t) => {
    const scratch = mkdtempSync(join(tmpdir(), 'sophia-funded-installed-'))
    const layout = homeLayout(scratch)
    let service
    let runtime
    t.after(async () => {
      await runtime?.stop()
      await service?.close()
      rmSync(scratch, { recursive: true, force: true })
    })
    const bundle = stageRecordedProfile(unit, layout, { fixturePeerLinks: true })
    const gate = verifyProfile({ unit, runtimeDir: RUNTIME_DIR, ...layout })
    assert.equal(gate.ok, true, JSON.stringify(gate.checks.filter(({ ok }) => !ok)))
    const module = join(scratch, 'funded-research-fixture.mjs')
    const trace = join(scratch, 'fixture-trace.txt')
    writeFileSync(module, fakeComposition(bundle))
    const policy = { projectId: randomUUID(), nativeResourceId: randomUUID(), resourceId: randomUUID(), ownerId: randomUUID(),
      payerAccountId: randomUUID(), vaultRef: randomUUID(), executorDigest: 'a'.repeat(64), model,
      providerOrg: 'org-fictional', providerProject: 'proj-fictional', maxInputBytes: 16_384, framingTokens: 512, maxOutputTokens: model === pilot.model ? 1024 : 64,
      timeoutMs: 3000, prices: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 } }
    const role = 'sophia-research-md-v1'
    const route = 'creative-flow-research-model-v1'
    const taskId = randomUUID()
    const sourceId = randomUUID()
    const source = 'RETAINED-FINCH-82: compare role ordering using only this fictional case.'
    const isPilot = model === pilot.model
    const boundMicros = isPilot ? 52_480 : 42_880
    const steps = [{ name: 'research_read_context', arguments: {} }]
    service = await startFixtureService({ runtimeUnitId: unit.id })
    if (isPilot) {
      service.onResearch('context', (body) => body.sourceId
        ? { sourceId, offset: 0, nextOffset: null, totalChars: source.length, truncated: false, text: source }
        : { taskId, rootTaskId: taskId, question: 'Fixture question?', outputs: ['markdown'], preferences: {},
          assumptions: [], inputs: [{ ref: 'input:' + sourceId, sourceId, sha256: createHash('sha256').update(source).digest('hex'), mime: 'text/markdown', byteLength: source.length }],
          urls: [], base: null, allowance: { capUsd: 2, headroomUsd: 0.1, committedUsd: 0, searchesLeft: 0, readsLeft: 1 },
          draft: null, roster: [] })
      service.onResearch('submit', ({ result }) => ({ taskId, outcome: 'published', artifactId: randomUUID(), versionId: randomUUID(),
        versionNumber: 1, sourceId: randomUUID(), sha256: result.draftSha256, resultSourceId: randomUUID() }))
      steps.push({ name: 'research_read_context', arguments: { sourceId } },
        { name: 'research_write_draft', arguments: { text: '# Fictional Finch\nCompare role ordering. ' + sourceId, expectedSha256: null } },
        { name: 'research_submit_result', arguments: { draftSha256: 'b'.repeat(64), title: 'Fictional Finch',
          summary: 'Compare role ordering.', resultSummary: 'The vessel should acknowledge first.', citations: [sourceId],
          limitations: ['Fictional example.'] } })
    } else {
      steps.push({ name: 'research_report_blocker', arguments: { reason: 'Reviewed evidence is incomplete.', remainingWork: 'Retain the limits.' } })
    }
    runtime = launchRuntime({ unit, runtimeDir: RUNTIME_DIR, layout, bridge: service,
      overlays: [JSON.stringify([{ id: 'sophia-control-bridge', disabled: true }, { insert: [{ id: 'funded-research-fixture',
        name: pathToFileURL(module).href, config: { policy, trace, taskId, steps, boundMicros } }] }])] })
    try {
      await service.waitForReady(12_000)
      assert.deepEqual(service.hellos[0].roles.map(({ id, route }) => [id, route]), [[role, route]])
      const create = command('create', { attemptId: randomUUID(), runtimeUnitId: unit.id, role, route,
        text: 'Use research_read_context to answer the saved Work question from reviewed sources. State gaps and cite the sources. Do not use web tools.' })
      Object.assign(create.binding, { projectId: policy.projectId, resourceId: policy.nativeResourceId })
      service.enqueue(create)
      await service.waitForReceipt(create.commandId, 'delivered', 8000)
      await service.waitFor(() => service.observations.find((event) => event.type === 'turn/end'), 12_000, 'the funded turn ends')
      const ops = isPilot ? ['context', 'context', 'draft', 'submit'] : ['context', 'submit']
      assert.deepEqual(service.research.map(({ op }) => op), ops.flatMap((op) => ['reserve', 'settle', op]))
      assert.deepEqual(service.research.filter(({ op }) => op === 'reserve').map(({ body }) => body.amountUsd), steps.map(() => boundMicros / 1_000_000))
      const settled = service.research.filter(({ op }) => op === 'settle').map(({ body }) =>
        [body.outcome, body.costUsd, body.providerRequestId, body.usage.model])
      assert.deepEqual(settled, steps.map((_, index) => ['settled', 0.001023, 'resp_fictional_finch_' + (index + 1), model]))
      if (isPilot) assert.deepEqual(service.research.at(-1).body.result.citations, [sourceId])
      service.enqueue(create)
      await service.waitFor(() => service.receiptsFor(create.commandId).filter(({ stage }) => stage === 'delivered').length === 2, 8000, 'create replay acknowledged')
      assert.equal(service.research.length, steps.length * 3)
      assert.equal(readFileSync(trace, 'utf8'), 'claim\nvault\nprovider\n'.repeat(steps.length))
      t.diagnostic(JSON.stringify({ model, count: steps.length, peakWireBytes: Math.max(...readFileSync(trace + '.bytes', 'utf8').trim().split('\n').map(Number)),
        callBoundMicros: boundMicros }))
    } catch (error) {
      throw new Error(`${error.message}\n${runtime.stderr()}\nResearch operations: ${JSON.stringify(service.research.map(({ op, body }) => [op, body.outcome]))}`, { cause: error })
    }
  })
}
