import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { loadRuntimeUnit, RUNTIME_DIR } from '../../scripts/lib/common.mjs'
import { homeLayout } from '../../scripts/lib/profile.mjs'
import { launchRuntime } from '../../scripts/lib/runtime.mjs'
import { command, startFixtureService } from '../support/fixture-service.mjs'
import { stageRecordedProfile } from '../support/recorded-profile.mjs'

const unit = loadRuntimeUnit()
const pilot = unit.private_funded_routes.finch_solo_pilot
const hash = (text) => createHash('sha256').update(text).digest('hex')
const digest = (text) => 'sha256:' + hash(text)
const fixtureFile = (name) => readFileSync(new URL(`../../apps/api/src/fixtures/finch-explore-source/${name}.fixture`, import.meta.url), 'utf8')
const tool = 'interactive_read_input'
const b1Tool = 'interactive_submit_finch_b1'
const b2Tool = 'interactive_submit_finch_b2'
const b1Digest = digest(['sophia.native-interactive-inputs.v1', tool, b1Tool].join('\n'))
const fundedModel = 'gpt-6.2-sol'
const retiredModel = 'gpt-6.1-sol'
const toolPins = {
  b1: '9de988db26ef7e75ab5d1503cc9d66eece4b687c496f1a9a7fa937055724a3e5',
  b2: '8c2de50f5bbff059da40aa6064df6539d74b0b01779bdb1e3538d5951ce604c9',
}
const behavior = fixtureFile('behavior-contract.json')
const vectors = fixtureFile('test-vectors.json')
const htmlB1 = fixtureFile('B1.html').replace('id="ack"', 'id="ack" data-component-id="vessel_response"')
const htmlB2 = fixtureFile('B2.html').replace('id="vessel-response"', 'id="vessel-response" data-component-id="vessel_response"')
const htmlA = '<!doctype html><main><button type="button">Shore acknowledges first</button></main>'
const direction = (lane) => ({
  label: lane === 'vessel' ? 'Vessel-first' : 'Shore-first', firstActor: lane, nextStep: `Start on ${lane}`,
  rationale: 'Compare the first handoff.', tradeoff: 'The other role waits.',
  steps: [{ id: 'notice', label: 'Notice', lane }, { id: 'hand-off', label: 'Hand off', lane }],
  edges: [{ from: 'notice', to: 'hand-off' }],
})
const resultOf = (html) => ({
  html, direction: direction('vessel'), componentIds: ['vessel_response'], changeSummary: 'Require vessel explanation',
  acceptanceCriteria: ['Preserve role ordering'], mockReplacements: [], limitations: ['Fictional data only.'],
})

function fixturePlugin(bundle) {
  const resolved = (file) => JSON.stringify(pathToFileURL(join(bundle, 'dist', file)).href)
  return `
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { inject, ControlBridge } from ${resolved('index.js')}
import { fundedFinchConfig } from ${resolved('funded-finch-closure.js')}
import { fundedFinchProducer } from ${resolved('funded-finch-install.js')}
export { inject }
export function apply(ctx, { launch, policy, trace, steps, wrongAttempt }) {
  // Synthetic clock stays before the real cutoff without changing the shipped gate.
  const now = Date.now.bind(Date)
  const started = now()
  Date.now = () => Date.UTC(2026, 11, 23) + now() - started
  const sha = (text) => createHash('sha256').update(text).digest('hex')
  const record = (operation, wire) => appendFileSync(trace, JSON.stringify({ operation, wire }) + '\\n')
  const producer = fundedFinchProducer(fundedFinchConfig(launch), policy, {
    async dispatch(request) {
      record('dispatch', request)
      const { phase, ordinal, requestSha256, callId, nativeReservationId } = request
      assert.equal(requestSha256, sha(request.body))
      const [name, args] = steps[phase][ordinal - 1]
      const usage = { input_tokens: 321, output_tokens: 22, total_tokens: 343,
        input_tokens_details: { cached_tokens: 0, cache_write_tokens: 321 } }
      return { requestSha256, callId, nativeReservationId, response: {
        id: 'resp_fixture_' + phase + '_' + ordinal, status: 'completed', service_tier: 'default',
        model: request.attemptId === wrongAttempt ? '${retiredModel}' : '${fundedModel}', usage,
        output: [{ type: 'function_call', status: 'completed', name, call_id: 'fc_' + phase + '_' + ordinal,
          arguments: JSON.stringify(args) }],
      } }
    },
    async settle(settlement) {
      record('settle', settlement)
      return settlement
    },
  })
  const bridge = new ControlBridge(ctx, {
    protocolVersion: 1, bundle: '@sophia/dsh-bundle@0.1.0', dshVersion: '${unit.dsh.package_version}',
    runtimeUnitId: process.env.SOPHIA_RUNTIME_UNIT,
    service: { baseUrl: process.env.SOPHIA_BRIDGE_URL, token: process.env.SOPHIA_BRIDGE_TOKEN },
    journalDir: join(process.env.DSH_HOME, 'funded-finch-fixture-journal'), workspace: process.cwd(), pollWaitMs: 100,
    settleTimeoutMs: 5000, routes: {}, roleRoutes: {}, research: null, ...producer,
    log: (message) => process.stderr.write(message + '\\n'),
  })
  ctx.effect(() => { const stop = bridge.start(); return () => { void stop() } })
}
`
}

function inputsFixture() {
  const directionId = randomUUID()
  const b1 = randomUUID()
  const b2 = randomUUID()
  const briefText = ['Fictional Finch', `Finch B1 direction B ${directionId}`, `Finch B1 behavior SHA-256 ${hash(behavior)}`,
    `Finch B1 vectors SHA-256 ${hash(vectors)}`].join('\n')
  const sourceId = randomUUID()
  const sha256 = hash(briefText)
  const sourceDigest = hash(`[{"sha256": "${sha256}", "sourceId": "${sourceId}"}]`)
  const brief = { missionRevision: 1, decisionId: randomUUID(), decisionRevision: 1, sourceId, sha256,
    sources: [{ sourceId, sha256 }], sourceDigest }
  const sources = new Map([[sourceId, briefText]])
  const file = (path, mime, text) => {
    const sourceId = randomUUID()
    sources.set(sourceId, text)
    return { sourceId, path, mime, bytes: Buffer.byteLength(text), sha256: hash(text) }
  }
  const files = {
    source: file('source.html', 'text/html', htmlB1), export: file('index.html', 'text/html', htmlB1),
    behavior: file('behavior-contract.json', 'application/json', behavior), vectors: file('test-vectors.json', 'application/json', vectors),
  }
  const sessionId = randomUUID()
  const versionId = randomUUID()
  const manifest = { artifactId: sessionId, directionId, entry: 'index.html',
    files: [Object.fromEntries(['bytes', 'mime', 'path', 'sha256', 'sourceId'].map((key) => [key, files.export[key]]))],
    format: 'sophia.prototype.v1', parentVersionId: null, versionId }
  const feedback = 'FINCH-R54-FEEDBACK: ask the chief engineer for a nonblank explanation first.'
  const revision = { bindingSha256: hash('exact fixture revision'), lineageRevision: 1,
    parent: { artifactId: sessionId, sessionId, runId: b1, versionId, directionId, files,
      entrySha256: files.export.sha256, manifestSha256: hash(JSON.stringify(manifest)), packageSha256: hash('fixture package') },
    feedback: { id: randomUUID(), bodySha256: hash(feedback), text: feedback } }
  const report = 'FINCH-R54-RESEARCH: compare the vessel-first and shore-first decisions.'
  const research = { versionId: randomUUID(), sourceId: randomUUID(), sha256: hash(report), citationA: randomUUID(), citationB: randomUUID() }
  const steps = {
    b1: [[b1Tool, { ...resultOf(htmlB1), alternate: { html: htmlA, direction: direction('shore'), changeSummary: 'Start in the shore queue.' },
      citationA: research.citationA, citationB: research.citationB }]],
    b2: [[tool, {}], ...[brief.sourceId, files.source.sourceId, files.behavior.sourceId, files.vectors.sourceId].map((sourceId) => [tool, { sourceId }]),
      [b2Tool, resultOf(htmlB2)]],
  }
  return { b1, b2, brief, revision, report, research, sources, steps }
}

function serveInputs(service, context, b2Attempt) {
  const { b1, b2, brief, revision, report, research, sources } = context
  const allowance = { capUsd: '2.000000', committedUsd: '0.000000' }
  service.onNativeInteractive('context', (body) => {
    if (body.sourceId) {
      const text = sources.get(body.sourceId)
      assert.ok(text)
      return { sourceId: body.sourceId, offset: 0, nextOffset: null, totalChars: [...text].length, truncated: false, text }
    }
    return body.attemptId === b2Attempt ? { runId: b2, brief, allowance, revision } : { runId: b1, brief, allowance }
  })
  service.onNativeInteractive('sourced-context', () => ({ ...research, runId: b1, briefSha256: brief.sha256, sourceDigest: brief.sourceDigest, text: report }))
  service.onNativeInteractive('reserve', (body) => ({
    reservationId: randomUUID(), state: 'reserved', kind: 'model', purpose: 'call', target: null, amountUsd: body.amountUsd,
  }))
  service.onNativeInteractive('settle', (body) => ({ reservationId: body.reservationId, state: 'uncertain', settledUsd: null }))
  const receipt = (body, child) => {
    const { parent } = revision
    return { runId: child ? b2 : b1, goalId: randomUUID(), taskId: randomUUID(), attemptId: body.attemptId,
      submissionId: body.submissionId, revision: 1, stage: 'draft_ready',
      result: { sessionId: parent.sessionId, versionId: child ? randomUUID() : parent.versionId, directionId: parent.directionId,
        entrySha256: child ? hash(htmlB2) : parent.entrySha256, manifestSha256: hash('manifest'), packageSha256: hash('package'),
        ...(child ? { parentVersionId: parent.versionId, lineageRevision: 2 } : {}) },
      accounting: { state: 'unverified', heldUsd: '0.010000' } }
  }
  service.onNativeInteractive('sourced-result', (body) => receipt(body.b, false))
  service.onNativeInteractive('revision-result', (body) => receipt(body, true))
}

test('installed funded Finch sends sourced B1 and exact-feedback B2 through the measured-model producer', { timeout: 60_000 }, async (t) => {
  const scratch = mkdtempSync(join(tmpdir(), 'sophia-funded-finch-producer-'))
  const layout = homeLayout(scratch)
  const projectId = randomUUID()
  const nativeResourceId = randomUUID()
  const context = inputsFixture()
  const limits = { maxInputBytes: 32_768, framingTokens: 512, maxOutputTokens: 4096, maxCalls: 6 }
  const policy = { projectId, nativeResourceId, payerResourceId: randomUUID(), executorDigest: 'a'.repeat(64),
    timeoutMs: 4000, expiresAt: '2027-01-09T22:00:00.000Z', b1: limits, b2: limits }
  let service, runtime
  t.after(async () => {
    await runtime?.stop()
    await service?.close()
    rmSync(scratch, { recursive: true, force: true })
  })
  const bundle = stageRecordedProfile(unit, layout, { fixturePeerLinks: true })
  const native = await import(pathToFileURL(join(process.cwd(), 'packages/dsh-bundle/dist/native-interactive.js')).href)
  const make = (phase) => {
    const route = pilot.prototype[phase]
    const create = command('create', { role: 'sophia-' + route, route, attemptId: randomUUID(), runtimeUnitId: unit.id, commandId: randomUUID() })
    Object.assign(create.binding, { projectId, resourceId: nativeResourceId })
    create.payload.interactiveToolDigest = phase === 'b1' ? b1Digest : native.REVISION_TOOL_DIGEST
    if (phase === 'b2') create.payload.interactiveRevisionBindingSha256 = context.revision.bindingSha256
    return create
  }
  const b1 = make('b1')
  const b2 = make('b2')
  const wrong = make('b1')
  service = await startFixtureService({ runtimeUnitId: unit.id, projectId })
  serveInputs(service, context, b2.binding.attemptId)
  const module = join(scratch, 'funded-finch-fixture.mjs')
  const trace = join(scratch, 'wire.jsonl')
  writeFileSync(module, fixturePlugin(bundle))
  const launch = { model: pilot.model, sandboxDigest: digest('synthetic sandbox'), egressDigest: digest('synthetic egress'),
    finchB1: { toolDigest: b1Digest, behaviorContract: behavior, testVectors: vectors } }
  const config = { launch, policy, trace, steps: context.steps, wrongAttempt: wrong.binding.attemptId }
  runtime = launchRuntime({ unit, runtimeDir: RUNTIME_DIR, layout, bridge: service,
    overlays: [JSON.stringify([{ id: 'sophia-control-bridge', disabled: true }, { insert: [{ id: 'funded-finch-fixture',
      name: pathToFileURL(module).href, config }] }])] })
  const observed = () => readFileSync(trace, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
  async function run(create) {
    service.enqueue(create)
    await service.waitForReceipt(create.commandId, 'delivered', 8000)
    await service.waitFor(() => service.observations.find((event) => event.attemptId === create.binding.attemptId && event.type === 'turn/end'), 14_000, 'the installed Finch attempt ended')
  }
  try {
    await service.waitForReady(12_000)
    assert.deepEqual(service.hellos[0].roles.map(({ route }) => route).sort(), [pilot.prototype.b1, pilot.prototype.b2].sort())
    await run(b1)
    await run(b2)
    const calls = observed()
    assert.equal(calls.length, 14)
    const submissions = service.nativeInteractive.filter(({ op }) => op.endsWith('result'))
    assert.deepEqual(submissions.map(({ op }) => op), ['sourced-result', 'revision-result'])
    assert.deepEqual(submissions[0].body.research, context.research)
    assert.equal(submissions[0].body.a.entry.text, htmlA)
    assert.equal(submissions[0].body.b.export.text, htmlB1)
    assert.equal(submissions[1].body.export.text, htmlB2)
    assert.equal(submissions[1].body.bindingSha256, context.revision.bindingSha256)
    const metrics = []
    for (const [phase, count] of [['b1', 1], ['b2', 6]]) {
      const relevant = calls.filter(({ wire }) => wire.phase === phase)
      assert.deepEqual(relevant.map(({ operation }) => operation), Array.from({ length: count }, () => ['dispatch', 'settle']).flat())
      const toolNames = [tool, phase === 'b1' ? b1Tool : b2Tool]
      const dispatches = relevant.filter(({ operation }) => operation === 'dispatch').map(({ wire }) => wire)
      for (const [index, call] of dispatches.entries()) {
        const body = JSON.parse(call.body)
        assert.deepEqual([call.model, body.model, body.reasoning.effort, body.service_tier, body.max_output_tokens],
          [fundedModel, fundedModel, 'medium', 'default', 4096])
        assert.deepEqual([body.store, body.stream, body.parallel_tool_calls], [false, false, false])
        assert.deepEqual(body.tools.map(({ name }) => name), toolNames)
        assert.equal(hash(JSON.stringify(body.tools)), toolPins[phase])
        assert.equal(call.ordinal, index + 1)
        assert.equal(call.requestSha256, hash(call.body))
        assert.equal(call.inputBound, 33_280)
        assert.equal(call.boundMicros, 124_160)
        assert.equal(relevant[index * 2 + 1].wire.outcome, 'settled')
        assert.equal(relevant[index * 2 + 1].wire.costMicros, 1023)
      }
      if (phase === 'b1') assert.match(dispatches[0].body, /FINCH-R54-RESEARCH/)
      else assert.match(dispatches.at(-1).body, /FINCH-R54-FEEDBACK/)
      metrics.push({ phase, count, peakWireBytes: Math.max(...dispatches.map(({ body }) => Buffer.byteLength(body))), callBoundMicros: 124_160 })
    }
    service.enqueue(b2)
    await service.waitFor(() => service.receiptsFor(b2.commandId).filter(({ stage }) => stage === 'delivered').length === 2, 8000, 'B2 replay acknowledged')
    assert.equal(observed().length, calls.length)
    await run(wrong)
    const last = observed().slice(calls.length)
    assert.deepEqual(last.map(({ operation, wire }) => [operation, wire.outcome]), [['dispatch', undefined], ['settle', 'uncertain']])
    assert.equal(service.nativeInteractive.filter(({ op }) => op.endsWith('result')).length, 2)
    t.diagnostic(JSON.stringify(metrics))
  } catch (error) {
    throw new Error(`${error.message}\n${runtime.stderr()}\nObserved operations: ${service.nativeInteractive.map(({ op }) => op).join(', ')}`, { cause: error })
  }
})
