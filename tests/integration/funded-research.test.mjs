import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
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

// Synthetic-only plugin injected by this test. Production has no loader for these private services.
const fakeComposition = (bundle) => `
import assert from 'node:assert/strict'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { ControlBridge, FundedResearchSender, inject } from ${JSON.stringify(pathToFileURL(join(bundle, 'dist/index.js')).href)}
export { inject }
export function apply(ctx, { policy, trace, taskId }) {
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
        boundMicros: 42880, expiresAt: new Date(Date.now() + 5000).toISOString() }
    },
    async resolveVault(locator) {
      record('vault')
      assert.equal(locator.vaultRef, policy.vaultRef)
      return 'fictional-isolated-key'
    },
    async fetch(_url, init) {
      record('provider')
      const body = JSON.parse(init.body)
      assert.equal(init.headers.authorization, 'Bearer fictional-isolated-key')
      assert.equal(body.max_output_tokens, 64)
      assert.equal(body.service_tier, 'default')
      assert.equal(body.tools.length, 4)
      assert.ok(body.tools.every((t) => ['research_read_context', 'research_write_draft', 'research_submit_result', 'research_report_blocker'].includes(t.name)))
      calls++
      const name = calls === 1 ? 'research_read_context' : 'research_report_blocker'
      if (calls === 2) assert.ok(body.input.some((item) => item.type === 'function_call_output' && item.output.includes('Fixture question?')))
      assert.ok(calls <= 2)
      return Response.json({ id: 'resp_fictional_finch_' + calls, model: policy.model, status: 'completed', service_tier: 'default',
        output: [{ type: 'function_call', status: 'completed', call_id: 'call_fixture_' + calls, name,
          arguments: calls === 1 ? '{}' : JSON.stringify({ reason: 'Reviewed evidence is incomplete.', remainingWork: 'Retain the limits.' }) }],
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

test('the recorded installed bridge runs an isolated funded Research turn with a private fake sender', { timeout: 60_000 }, async (t) => {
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
    payerAccountId: randomUUID(), vaultRef: randomUUID(), executorDigest: 'a'.repeat(64), model: 'finch-fixture-snapshot',
    providerOrg: 'org-fictional', providerProject: 'proj-fictional', maxInputBytes: 16_384, framingTokens: 512, maxOutputTokens: 64,
    timeoutMs: 3000, prices: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 } }
  const role = 'sophia-research-md-v1'
  const route = 'creative-flow-research-model-v1'
  service = await startFixtureService({ runtimeUnitId: unit.id })
  runtime = launchRuntime({ unit, runtimeDir: RUNTIME_DIR, layout, bridge: service,
    overlays: [JSON.stringify([{ id: 'sophia-control-bridge', disabled: true }, { insert: [{ id: 'funded-research-fixture',
      name: pathToFileURL(module).href, config: { policy, trace, taskId: randomUUID() } }] }])] })
  try {
    await service.waitForReady(12_000)
    assert.deepEqual(service.hellos[0].roles.map(({ id, route }) => [id, route]), [[role, route]])
    const create = command('create', { attemptId: randomUUID(), runtimeUnitId: unit.id, role, route,
      text: 'Use research_read_context to answer the saved Work question from reviewed sources. State gaps and cite the sources. Do not use web tools.' })
    Object.assign(create.binding, { projectId: policy.projectId, resourceId: policy.nativeResourceId })
    service.enqueue(create)
    await service.waitForReceipt(create.commandId, 'delivered', 8000)
    await service.waitFor(() => service.observations.find((event) => event.type === 'turn/end'), 12_000, 'the funded turn ends')
    assert.deepEqual(service.research.map(({ op }) => op), ['reserve', 'settle', 'context', 'reserve', 'settle', 'submit'])
    assert.deepEqual(service.research.filter(({ op }) => op === 'reserve').map(({ body }) => body.amountUsd), [0.04288, 0.04288])
    assert.deepEqual(service.research.filter(({ op }) => op === 'settle').map(({ body }) => [body.outcome, body.costUsd, body.providerRequestId]),
      [['settled', 0.001023, 'resp_fictional_finch_1'], ['settled', 0.001023, 'resp_fictional_finch_2']])
    service.enqueue(create)
    await service.waitFor(() => service.receiptsFor(create.commandId).filter(({ stage }) => stage === 'delivered').length === 2, 8000, 'create replay acknowledged')
    assert.equal(service.research.length, 6)
    assert.equal(readFileSync(trace, 'utf8'), 'claim\nvault\nprovider\nclaim\nvault\nprovider\n')
  } catch (error) {
    throw new Error(`${error.message}\n${runtime.stderr()}`, { cause: error })
  }
})
