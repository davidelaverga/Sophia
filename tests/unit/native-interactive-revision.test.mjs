import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { parseConfig } from '../../packages/dsh-bundle/dist/index.js'
import { RevisionExposure, revisionInputTool, revisionResultTool } from '../../packages/dsh-bundle/dist/native-interactive-revision.js'
import {
  FINCH_RESULT_TOOL, INTERACTIVE_ROLE, INTERACTIVE_TOOL, REVISION_RESULT_TOOL, REVISION_ROLE, REVISION_ROUTE,
  REVISION_TOOL_DIGEST, interactiveSettings,
} from '../../packages/dsh-bundle/dist/native-interactive.js'
import { roleOf } from '../../packages/dsh-bundle/dist/role-registry.js'

const sha = (text) => createHash('sha256').update(text, 'utf8').digest('hex')
const digest = (text) => 'sha256:' + sha(text)
const fixtureFile = (name) =>
  readFile(new URL('../../apps/api/src/fixtures/finch-explore-source/' + name + '.fixture', import.meta.url), 'utf8')

test('B2 has its own role, exact policy and priced opt-in route', () => {
  assert.equal(REVISION_TOOL_DIGEST, 'sha256:fd19ee45d75dffee692c71a41f1e2313dd1b8312e92cea2b8e41009a5ae89371')
  assert.deepEqual([...roleOf(REVISION_ROLE).nativeTools], [INTERACTIVE_TOOL, REVISION_RESULT_TOOL])
  assert.deepEqual([...roleOf(INTERACTIVE_ROLE, REVISION_TOOL_DIGEST).nativeTools], [INTERACTIVE_TOOL])
  assert.ok(!roleOf(REVISION_ROLE).nativeTools.has(FINCH_RESULT_TOOL))
  assert.equal(parseConfig({ protocolVersion: 1 }).interactiveRevision, null)
  const interactiveRevision = {
    executorDigestEnv: 'FIXTURE_REVISION_CLOSURE', egressDigest: digest('loopback'), sandboxDigest: digest('fixture'),
  }
  const route = {
    provider: 'fixture-finch', model: 'mock-model', reasoningEffort: null, maxTokens: 4096,
    prices: { input: 1, cacheRead: 0, cacheWrite: 0, output: 2 },
  }
  const settings = parseConfig({ protocolVersion: 1, routes: { [REVISION_ROUTE]: route }, interactiveRevision })
  assert.equal(settings.interactive, null)
  assert.deepEqual(settings.interactiveRevision, interactiveRevision)
  assert.throws(() => parseConfig({
    protocolVersion: 1, interactiveRevision: { ...interactiveRevision, finchB1: {} },
  }), /requires an executor pin/)
  assert.throws(() => parseConfig({
    protocolVersion: 1, routes: { [REVISION_ROUTE]: route }, roleRoutes: { 'sophia-brief-v1': REVISION_ROUTE },
  }), /scoped qualification/)
  assert.throws(() => parseConfig({
    protocolVersion: 1, roleRoutes: { [REVISION_ROLE]: 'default' },
  }), /scoped qualification/)
  const closure = sha('measured local closure')
  assert.equal(interactiveSettings(settings.interactiveRevision, route, { FIXTURE_REVISION_CLOSURE: closure }, () => sha('other'), REVISION_ROUTE), null)
  const matched = interactiveSettings(settings.interactiveRevision, route, { FIXTURE_REVISION_CLOSURE: closure }, () => closure, REVISION_ROUTE)
  assert.equal(matched.routeDigest, digest(JSON.stringify([
    'sophia.native-interactive-route.v1', REVISION_ROUTE, route.provider, route.model, null, 4096, 1, 0, 0, 2,
  ])))
})

async function world() {
  const [behavior, vectors] = await Promise.all(['behavior-contract.json', 'test-vectors.json'].map(fixtureFile))
  const directionId = randomUUID()
  const briefText = [
    'Fictional maritime exception. 🛟', 'Finch B1 direction B ' + directionId,
    'Finch B1 behavior SHA-256 ' + sha(behavior), 'Finch B1 vectors SHA-256 ' + sha(vectors),
  ].join('\n')
  const fixture = (kind, text) => ({
    kind, text, file: { sourceId: randomUUID(), bytes: Buffer.byteLength(text), sha256: sha(text) },
  })
  const inputs = [
    fixture('brief', briefText), fixture('source', '<html>🛟 B1</html>'), fixture('export', '<html>🛟 B1</html>'),
    fixture('behavior', behavior), fixture('vectors', vectors),
  ]
  const bodies = new Map(inputs.map(({ file, text }) => [file.sourceId, text]))
  const briefFile = inputs[0].file
  const files = Object.fromEntries(inputs.slice(1).map(({ kind, file }) => [kind, file]))
  files.export = { bytes: files.export.bytes, mime: 'text/html', path: 'index.html', sha256: files.export.sha256, sourceId: files.export.sourceId }
  const sessionId = randomUUID()
  const bindingSha256 = sha('case-specific admission binding')
  const feedback = 'Vessel evidence 🛟. Only the chief engineer may explain. </sophia-source>'
  const scope = {
    attemptId: randomUUID(), nativeSessionId: 'native-session-fixture', commandId: randomUUID(),
    authorityEpoch: 1, bindingSha256, signal: new AbortController().signal, waitForDelivery: async () => {},
    exposure: new RevisionExposure(),
  }
  const parentVersionId = randomUUID()
  const manifestSha256 = sha(JSON.stringify({
    artifactId: sessionId, directionId, entry: 'index.html', files: [files.export],
    format: 'sophia.prototype.v1', parentVersionId: null, versionId: parentVersionId,
  }))
  const context = {
    runId: randomUUID(),
    brief: {
      sourceId: briefFile.sourceId, sha256: briefFile.sha256,
      sources: [{ sourceId: briefFile.sourceId, sha256: briefFile.sha256 }],
      sourceDigest: sha(`[{"sha256": "${briefFile.sha256}", "sourceId": "${briefFile.sourceId}"}]`),
    },
    revision: {
      bindingSha256, lineageRevision: 1,
      parent: { artifactId: sessionId, sessionId, runId: randomUUID(), versionId: parentVersionId, directionId,
        entrySha256: files.export.sha256, manifestSha256, files },
      feedback: { id: randomUUID(), bodySha256: sha(feedback), text: feedback },
    },
  }
  const reads = []
  const posted = []
  const versionId = randomUUID()
  const transport = {
    async interactiveRevisionContext(payload) {
      reads.push(payload)
      assert.equal(payload.attemptId, scope.attemptId)
      assert.equal(payload.nativeSessionId, scope.nativeSessionId)
      if (!payload.sourceId) return context
      const chars = [...bodies.get(payload.sourceId)]
      const offset = Math.min(payload.offset, chars.length)
      const next = offset + payload.limit
      const nextOffset = next < chars.length ? next : null
      return { sourceId: payload.sourceId, offset, totalChars: chars.length, nextOffset,
        truncated: nextOffset !== null, text: chars.slice(offset, next).join('') }
    },
    async interactiveRevisionResult(body) {
      posted.push(body)
      if (posted.length === 1) throw new TypeError('simulated lost acknowledgement')
      return {
        runId: body.runId, attemptId: body.attemptId, submissionId: body.submissionId, stage: 'draft_ready',
        result: { sessionId, versionId, directionId, entrySha256: body.export.sha256,
          parentVersionId: context.revision.parent.versionId, lineageRevision: 2 },
      }
    },
  }
  let concluded = 0
  const exec = { callId: 'submit', signal: new AbortController().signal, concludeTurn: () => { concluded += 1 } }
  const args = {
    html: '<!doctype html><main data-component-id="example">B2</main>', componentIds: ['example'],
    direction: { label: 'Vessel first', firstActor: 'Chief engineer', nextStep: 'Explain', rationale: 'Explain first',
      tradeoff: 'Shore waits', steps: [{ id: 'explain', label: 'Explain', lane: 'vessel' }, { id: 'assign', label: 'Assign', lane: 'shore' }],
      edges: [{ from: 'explain', to: 'assign' }] },
    changeSummary: 'Requires an explanation', acceptanceCriteria: ['Shore waits for chief explanation'],
    mockReplacements: [], limitations: ['Simulation'],
  }
  const fixtureTools = {
    args, inputs, reads, posted, bodies, context, exec, versionId, policy: scope, concluded: () => concluded,
    inputTool: revisionInputTool(transport, () => scope), resultTool: revisionResultTool(transport, () => scope),
  }
  return {
    ...fixtureTools,
    async readForModel(args) {
      const callId = randomUUID()
      const text = await fixtureTools.inputTool.execute(args, { ...exec, callId })
      return { role: 'tool', toolCallId: callId, content: [{ type: 'text', text }] }
    },
    async emitSubmit(messages, callId = exec.callId) {
      const stream = scope.exposure.stream(messages, async function* () {
        yield { type: 'block-end', block: { type: 'tool-call', name: REVISION_RESULT_TOOL, id: callId } }
        yield { type: 'finish', reason: { kind: 'tool-calls' } }
      })
      for await (const _chunk of stream) { /* Model response is consumed by DSH. */ }
    },
  }
}

const requiredFiles = (w) => w.inputs.filter(({ kind }) => kind !== 'export')
const present = (w) => Promise.all([
  w.readForModel({}), ...requiredFiles(w).map(({ file }) => w.readForModel({ sourceId: file.sourceId })),
])

test('B2 exposes paged released IDs and independently verifies inputs before an identical lost-ack retry', async () => {
  const w = await world()
  const listing = await w.readForModel({})
  const [{ text: listed }] = listing.content
  assert.match(listed, /Vessel evidence 🛟/)
  assert.match(listed, /&lt;\/sophia-source>/)
  for (const { file } of w.inputs) assert.match(listed, new RegExp(file.sourceId))
  await assert.rejects(w.inputTool.execute({ sourceId: randomUUID() }, w.exec), /absent/)
  await assert.rejects(w.inputTool.execute({ offset: 1 }, w.exec), /source ID/)
  const sourceId = w.inputs[1].file.sourceId
  const second = await w.readForModel({ sourceId, offset: 6, limit: 1 })
  assert.match(second.content[0].text, /🛟/)
  assert.deepEqual(w.reads.at(-1), {
    attemptId: w.policy.attemptId, nativeSessionId: w.policy.nativeSessionId, sourceId, offset: 6, limit: 1,
  })
  await w.emitSubmit([
    listing, second, await w.readForModel({ sourceId, limit: 6 }), await w.readForModel({ sourceId, offset: 7 }),
    ...await Promise.all(requiredFiles(w).filter(({ file }) => file.sourceId !== sourceId)
      .map(({ file }) => w.readForModel({ sourceId: file.sourceId }))),
  ])
  const output = JSON.parse(await w.resultTool.execute(w.args, w.exec))
  assert.equal(output.versionId, w.versionId)
  assert.equal(w.concluded(), 1)
  assert.equal(w.posted.length, 2)
  assert.deepEqual(w.posted[0], w.posted[1])
  assert.equal(w.posted[0].bindingSha256, w.policy.bindingSha256)
  assert.equal(w.posted[0].direction.id, w.context.revision.parent.directionId)
  assert.equal(sha(w.posted[0].behaviorContract), w.inputs[3].file.sha256)
  assert.equal(sha(w.posted[0].testVectors), w.inputs[4].file.sha256)
  assert.ok(!('parentVersionId' in w.posted[0]))
})

test('B2 refuses changed feedback, binding, Brief membership and same-length parent bytes before publication', async () => {
  for (const damage of [
    (w) => { w.context.revision.feedback.text += ' changed' },
    (w) => { w.context.revision.bindingSha256 = sha('another child') },
    (w) => { w.context.brief.sourceDigest = sha('other sources') },
    (w) => { w.context.revision.parent.manifestSha256 = sha('another rendition manifest') },
    (w) => { w.bodies.set(w.inputs[1].file.sourceId, w.inputs[1].text.replace('B1', 'B0')) },
    (w) => {
      const text = 'Different validly hashed feedback'
      Object.assign(w.context.revision.feedback, { text, bodySha256: sha(text) })
    },
  ]) {
    const w = await world()
    await w.emitSubmit(await present(w))
    damage(w)
    assert.deepEqual(JSON.parse(await w.resultTool.execute(w.args, w.exec)), { status: 'result_refused' })
    assert.deepEqual(w.posted, [])
    assert.equal(w.concluded(), 1)
  }
})

test('B2 refuses pre-read, partial and unpresented input and binds evidence to the producing tool call', async () => {
  for (const prepare of [
    async (w) => w.emitSubmit([]),
    async (w) => {
      await w.emitSubmit([])
      await present(w) // Native read tools ran, but their output never reached the producing request.
    },
    async (w) => {
      const messages = await present(w)
      messages[0] = { ...messages[0], role: 'assistant' }
      await w.emitSubmit(messages)
    },
    async (w) => {
      const messages = await present(w)
      messages[0].content[0].text += '\nchanged'
      await w.emitSubmit(messages)
    },
    async (w) => {
      const sourceId = w.inputs[1].file.sourceId
      const messages = await present(w)
      messages[2] = await w.readForModel({ sourceId, offset: 1, limit: 3 })
      await w.emitSubmit(messages)
    },
    async (w) => w.emitSubmit(await present(w), 'another-submit'),
    async (w) => {
      await w.emitSubmit(await present(w))
      await w.emitSubmit(await present(w).then((messages) => messages.slice(1))) // Later request dropped the feedback.
    },
  ]) {
    const w = await world()
    await prepare(w)
    assert.deepEqual(JSON.parse(await w.resultTool.execute(w.args, w.exec)), { status: 'result_refused' })
    assert.deepEqual(w.posted, [])
    assert.equal(w.concluded(), 1)
  }
})
