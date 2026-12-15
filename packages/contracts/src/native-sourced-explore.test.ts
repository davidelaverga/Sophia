import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Ajv } from 'ajv'
import addFormats from 'ajv-formats'
import {
  componentSchemas,
  type NativeSourcedExploreResultRequest,
  type Operations,
  type SourcedExploreInput,
} from './index.ts'
import {
  parseNativeSourcedExploreContext,
  parseNativeSourcedExploreResultRequest,
  parseSourcedExploreEligibility,
  parseSourcedExploreInput,
  parseSourcedExploreInputReceipt,
} from './validate.ts'

const id = (n: number) => `f1f10000-0000-4000-8000-${String(n).padStart(12, '0')}`
const sha256 = 'a'.repeat(64)
const binding: SourcedExploreInput = {
  versionId: id(1),
  sourceId: id(2),
  sha256,
  citationA: id(3),
  citationB: id(4),
}

test('signed input requires both exact citations and returns the bound run and report identity', () => {
  const { citationB: _citationB, ...incomplete } = binding
  assert.throws(() => parseSourcedExploreInput(incomplete), /citationB/)
  assert.throws(() => parseSourcedExploreInput({ ...binding, sha256: 'changed' }), /sha256/)
  assert.deepEqual(parseSourcedExploreInput(binding), binding)
  const receipt: Operations['bindNativeSourcedExploreInput']['response'] = {
    runId: id(5),
    versionId: binding.versionId,
    sourceId: binding.sourceId,
    sha256,
  }
  assert.deepEqual(parseSourcedExploreInputReceipt(receipt), receipt)
  assert.throws(() => parseSourcedExploreInputReceipt(binding), /runId/)
})

test('the capability context binds both citations to the delivered run and exact Brief', () => {
  const context: Operations['runtimeNativeSourcedExploreContext']['response'] = {
    ...binding,
    runId: id(5),
    briefSha256: sha256,
    sourceDigest: 'b'.repeat(64),
    text: 'Fictional Finch Research.',
  }
  assert.deepEqual(parseNativeSourcedExploreContext(context), context)
  assert.throws(() => parseNativeSourcedExploreContext({ ...context, text: '' }), /text/)
  assert.throws(() => parseNativeSourcedExploreContext({ ...context, sourceDigest: 'missing' }), /sourceDigest/)
})

test('only the sourced B1 schema accepts sourced input, keeping the current B1 route and B2 strict', () => {
  const ajv = new Ajv({ strict: false })
  addFormats.default(ajv)
  ajv.addSchema(componentSchemas())
  const root = ajv.getSchema('NativeInteractiveStart')
  const sourced = ajv.getSchema('NativeSourcedExploreStart')
  const child = ajv.getSchema('NativeInteractiveRevisionStartRequest')
  assert.ok(root && sourced && child)
  const start = { missionRevision: 1, decisionRevision: 1, decisionId: id(11), grantId: id(12), termsId: sha256 }
  const revision = {
    ...start,
    feedbackId: id(13),
    expectedLineageRevision: 1,
    manifestSha256: sha256,
    entrySha256: sha256,
    bindingSha256: sha256,
  }
  assert.equal(root(start), true)
  assert.equal(root({ ...start, sourcedInput: binding }), false)
  assert.equal(sourced(start), true)
  const wire: Operations['startNativeInteractive']['request'] = { ...start, sourcedInput: binding }
  assert.equal(sourced(wire), true)
  assert.equal(sourced({ ...start, sourcedInput: { ...binding, citationB: null } }), false)
  assert.equal(child(revision), true)
  assert.equal(child({ ...revision, sourcedInput: binding }), false)
})

test('eligibility is a boolean reply for one exact binding and quoted grant', () => {
  const ajv = new Ajv({ strict: false })
  addFormats.default(ajv)
  ajv.addSchema(componentSchemas())
  const request = ajv.getSchema('SourcedExploreEligibilityRequest')
  assert.ok(request)
  assert.equal(request({ grantId: id(12), sourcedInput: binding }), true)
  assert.equal(request({ grantId: id(12) }), false)
  assert.equal(request({ grantId: id(12), sourcedInput: [binding] }), false)
  assert.deepEqual(parseSourcedExploreEligibility({ eligible: false }), { eligible: false })
  assert.throws(() => parseSourcedExploreEligibility({ eligible: 'true' }), /eligible/)
})

test('the exact sourced result envelope retains an A preview alongside the existing B request', () => {
  const file = { sha256, text: '<main>Fictional Finch</main>' }
  const direction = {
    id: id(6),
    label: 'Vessel acknowledges first',
    firstActor: 'Vessel engineer',
    nextStep: 'Explain the exception',
    rationale: 'Shore needs the explanation',
    tradeoff: 'Assignment waits for explanation',
    steps: [
      { id: 'explain', label: 'Explain', lane: 'vessel' },
      { id: 'assign', label: 'Assign', lane: 'shore' },
    ],
    edges: [{ from: 'explain', to: 'assign' }],
  } as const
  const result: NativeSourcedExploreResultRequest = {
    a: {
      direction: { ...direction, id: id(7), label: 'Shore assigns first' },
      entry: file,
      changeSummary: 'Alternative',
    },
    b: {
      runId: id(5),
      attemptId: id(8),
      nativeSessionId: 'native-finch-fixture',
      commandId: id(9),
      authorityEpoch: 1,
      submissionId: id(10),
      briefSha256: sha256,
      sourceDigest: sha256,
      selection: 'B',
      direction,
      profile: 'standalone-html-v1',
      componentIds: ['explain'],
      source: file,
      export: file,
      behaviorContract: '{}',
      testVectors: '{}',
      changeSummary: 'Retained B',
      acceptanceCriteria: ['Assignment follows an explanation'],
      mockReplacements: [],
      limitations: [],
    },
    research: binding,
  }
  assert.deepEqual(parseNativeSourcedExploreResultRequest(result), result)
  assert.throws(() => parseNativeSourcedExploreResultRequest({ b: result.b, research: binding }), /a/)
  const { citationA: _citationA, ...unbound } = binding
  assert.throws(() => parseNativeSourcedExploreResultRequest({ ...result, research: unbound }), /citationA/)
})
