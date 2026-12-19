import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Ajv } from 'ajv'
import addFormats from 'ajv-formats'
import { componentSchemas, type NativeInteractiveResultRequest } from './index.ts'

const id = 'a0f01602-914c-46c8-a173-e8b15fac0288'
const parentVersionId = 'c0eff46d-5d1c-4cfe-8405-e9783586beb8'
const hash = 'a'.repeat(64)

const rootRequest: NativeInteractiveResultRequest = {
  runId: id,
  attemptId: id,
  nativeSessionId: 'native-finch-child-fixture',
  commandId: id,
  authorityEpoch: 1,
  submissionId: id,
  briefSha256: hash,
  sourceDigest: hash,
  selection: 'B',
  direction: {
    id,
    label: 'Vessel acknowledgement first',
    firstActor: 'Vessel engineer',
    nextStep: 'Explain the exception',
    rationale: 'Shore needs the explanation',
    tradeoff: 'Assignment waits for explanation',
    steps: [
      { id: 'explain', label: 'Explain', lane: 'vessel' },
      { id: 'assign', label: 'Assign', lane: 'shore' },
    ],
    edges: [{ from: 'explain', to: 'assign' }],
  },
  profile: 'standalone-html-v1',
  componentIds: ['explain'],
  source: { text: 'Authored fixture', sha256: hash },
  export: { text: 'Authored fixture', sha256: hash },
  behaviorContract: '{}',
  testVectors: '{}',
  changeSummary: 'Require a nonblank explanation',
  acceptanceCriteria: ['Blank explanations leave assignment disabled'],
  mockReplacements: [],
  limitations: [],
}

const childRequest = { ...rootRequest, bindingSha256: hash }
const rootPointer = {
  sessionId: id,
  versionId: id,
  directionId: id,
  entrySha256: hash,
  manifestSha256: hash,
  packageSha256: hash,
}
const childPointer = { ...rootPointer, parentVersionId, lineageRevision: 2 }

function validator(name: string) {
  const ajv = new Ajv({ strict: false })
  addFormats.default(ajv)
  ajv.addSchema(componentSchemas())
  const validate = ajv.getSchema(name)
  assert.ok(validate, name)
  return validate
}

test('the B2 wire requires its binding and rejects a client-selected parent or a root request', () => {
  const root = validator('NativeInteractiveResultRequest')
  const child = validator('NativeInteractiveRevisionResultRequest')
  assert.equal(root(rootRequest), true)
  assert.equal(root(childRequest), false)
  assert.equal(child(childRequest), true)
  assert.equal(child(rootRequest), false)
  assert.equal(child({ ...childRequest, parentVersionId }), false)
  assert.equal(child({ ...childRequest, bindingSha256: 'changed' }), false)
})

test('child receipts require exact parent coordinates and progress distinguishes their complete pair', () => {
  const root = validator('NativeInteractiveResultReceipt')
  const child = validator('NativeInteractiveRevisionResultReceipt')
  const progress = validator('NativeInteractiveProgressPointer')
  const receipt = {
    runId: id,
    goalId: id,
    taskId: id,
    attemptId: id,
    submissionId: id,
    revision: 3,
    stage: 'draft_ready',
    accounting: { state: 'unverified', heldUsd: '0.050000' },
  }
  assert.equal(root({ ...receipt, result: rootPointer }), true)
  assert.equal(root({ ...receipt, result: childPointer }), false)
  assert.equal(child({ ...receipt, result: rootPointer }), false)
  assert.equal(child({ ...receipt, result: childPointer }), true)
  assert.equal(progress(rootPointer), true)
  assert.equal(progress(childPointer), true)
  assert.equal(progress({ ...rootPointer, parentVersionId }), false)
  assert.equal(progress({ ...rootPointer, lineageRevision: 2 }), false)
  assert.equal(progress({ ...childPointer, lineageRevision: 1 }), false)
})

test('B2 provenance requires the exact parent file set and a feedback release without the feedback text', () => {
  const validate = validator('NativeInteractiveRevisionResultProvenance')
  const file = (path: string, mime: string) => ({ sourceId: id, path, mime, bytes: 42, sha256: hash })
  const files = {
    source: file('source.html', 'text/html'),
    export: file('index.html', 'text/html'),
    behavior: file('behavior-contract.json', 'application/json'),
    vectors: file('test-vectors.json', 'application/json'),
  }
  const parent = {
    artifactId: id,
    sessionId: id,
    runId: id,
    versionId: parentVersionId,
    directionId: id,
    entrySha256: hash,
    manifestSha256: hash,
    packageSha256: hash,
    files,
  }
  const provenance = {
    parent,
    bindingSha256: hash,
    lineageRevision: 2,
    feedback: { id, bodySha256: hash, releaseId: id },
    parentSourceReleases: Object.values(files).map(({ sourceId, sha256 }) => ({ releaseId: id, sourceId, sha256 })),
  }
  assert.equal(validate(provenance), true)
  assert.equal(validate({ ...provenance, lineageRevision: 1 }), false)
  assert.equal(validate({ ...provenance, parentSourceReleases: provenance.parentSourceReleases.slice(1) }), false)
  assert.equal(validate({ ...provenance, feedback: { id, bodySha256: hash } }), false)
  assert.equal(validate({ ...provenance, feedback: { ...provenance.feedback, text: 'Private saved feedback' } }), false)
})
