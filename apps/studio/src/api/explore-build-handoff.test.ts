import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { canonicalJson } from '@sophia/coordination'
import {
  findBuildTransfer,
  getFullBuildVerification,
  matchesCurrentFullBuildVerification,
  type VerifiedBuildExport,
} from './explore-build-handoff.ts'

const id = (suffix: number) => `10000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`
const scope = { projectId: id(1), sessionId: id(2), approvalId: id(3), token: 'fixture' }
const entry = {
  id: id(4),
  sourceId: id(5),
  path: 'index.html',
  mime: 'text/html',
  sha256: 'a'.repeat(64),
  byteCount: 8,
} as const
const exportRecord: VerifiedBuildExport = {
  id: id(6),
  sha256: 'b'.repeat(64),
  revision: 3,
  file: entry,
  manifest: {
    approvalId: scope.approvalId,
    versionId: id(7),
    bindingId: id(8),
    recipient: id(9),
    repository: 'fixture/finch',
    repositoryId: '123',
    defaultBranch: 'main',
    seedCommit: 'c'.repeat(40),
    prototypeManifestSha256: 'd'.repeat(64),
    transport: 'manual_owner_codex',
    files: [entry],
    acceptanceCriteria: [],
  },
}

function transferStatus(profile: 'note' | 'native_self_contained', effects: string[]) {
  const { projectId, sessionId, approvalId } = scope
  const { id: exportId, sha256: exportSha256, manifest: source } = exportRecord
  const manifest = {
    format: 'sophia.founder-build-transfer.v1',
    assetProfile: profile,
    ...source,
    projectId,
    sessionId,
    approvalId,
    transferId: id(10),
    versionNumber: 2,
    privateConfirmed: true,
    approvedPrototypeManifestSha256: source.prototypeManifestSha256,
    sourcePackageSha256: 'e'.repeat(64),
    exportId,
    exportSha256,
    nativeApproval: { directionEvidence: { selected: 'B', notSelected: ['A'] } },
    authority: { writeScope: 'local_implementation_branch', implementationBranch: 'Finch/Local-Review', effects },
    files: {
      export: { path: entry.path, mime: entry.mime, sha256: entry.sha256, bytes: entry.byteCount },
      instructions: { path: 'build-brief.txt', mime: 'text/plain; charset=utf-8', sha256: 'f'.repeat(64), bytes: 42 },
    },
  }
  const manifestSha256 = createHash('sha256').update(canonicalJson(manifest)).digest('hex')
  return {
    transfer: { manifest, id: manifest.transferId, sha256: '1'.repeat(64), manifestSha256, revision: 4, byteCount: 70 },
    revision: 4,
    currentReturn: null,
    currentReturnScope: 'none',
    sourceCheck: 'awaiting_full_transfer_return',
  }
}

test('reads authenticated B/A and local effects from the native transfer manifest', async (t) => {
  let wire = transferStatus('native_self_contained', ['edit_checkout', 'run_local_tests'])
  t.mock.method(globalThis, 'fetch', () => Promise.resolve(Response.json(wire)))
  const read = () => findBuildTransfer(scope, exportRecord, new AbortController().signal)
  assert.deepEqual((await read()).status?.transfer.manifest.native, {
    selected: 'B',
    notSelected: ['A'],
    effects: ['edit_checkout', 'run_local_tests'],
  })

  wire = transferStatus('native_self_contained', ['edit_checkout', 'push'])
  await assert.rejects(read())

  wire = transferStatus('note', [])
  assert.equal((await read()).status?.transfer.manifest.native, undefined)
})

test('opts into a precision transfer and checks its separately identified parent', async (t) => {
  const prior = transferStatus('native_self_contained', ['edit_checkout'])
  const parentVersionId = id(11)
  const { nativeApproval, ...manifest } = prior.transfer.manifest
  const precision = {
    ...manifest,
    versionNumber: 3,
    parentVersionId,
    assetProfile: 'precision_self_contained',
    precisionApproval: {
      directionEvidence: nativeApproval.directionEvidence,
      operationId: id(12),
      parentRunId: id(13),
      parentBindingSha256: '6'.repeat(64),
      parent: { versionId: parentVersionId, packageSha256: '7'.repeat(64) },
    },
  }
  t.mock.method(globalThis, 'fetch', (_url: URL, init: RequestInit) => {
    assert.equal(new Headers(init.headers).get('accept'), 'application/json; profile=precision-build')
    const manifestSha256 = createHash('sha256').update(canonicalJson(precision)).digest('hex')
    return Promise.resolve(
      Response.json({ ...prior, transfer: { ...prior.transfer, manifest: precision, manifestSha256 } }),
    )
  })
  const read = () => findBuildTransfer(scope, exportRecord, new AbortController().signal)
  assert.deepEqual((await read()).status?.transfer.manifest.native, {
    selected: 'B',
    notSelected: ['A'],
    effects: ['edit_checkout'],
  })
  precision.precisionApproval.parent.versionId = id(14)
  await assert.rejects(read())
})

test('checks current full-transfer verification against the exact owner return', async (t) => {
  const prior = transferStatus('native_self_contained', ['edit_checkout'])
  const candidateSha = 'a'.repeat(40)
  const mergeSha = 'b'.repeat(40)
  const deployedSha = 'c'.repeat(40)
  const deploymentReference = 'https://finch.example.test/'
  const currentReturn = {
    id: id(12),
    status: 'reported',
    exportId: exportRecord.id,
    exportSha256: exportRecord.sha256,
    repositoryId: exportRecord.manifest.repositoryId,
    candidateSha,
    mergeSha,
    deployedSha,
    deploymentReference,
  }
  let wire: unknown = {
    ...prior,
    currentReturn,
    currentReturnScope: 'full_transfer',
    sourceCheck: 'awaiting_full_transfer_source_review',
  }
  t.mock.method(globalThis, 'fetch', () => Promise.resolve(Response.json(wire)))
  const signal = new AbortController().signal
  const { status } = await findBuildTransfer(scope, exportRecord, signal)
  assert.ok(status)
  const { transfer, revision } = status
  const { id: transferId, sha256: transferSha256, manifest } = transfer
  const sourceTarget = {
    ...currentReturn,
    format: 'full_transfer_v1',
    returnId: currentReturn.id,
    transferId,
    transferSha256,
    approvalId: manifest.approvalId,
    versionId: manifest.versionId,
    repository: manifest.repository,
    baseRef: 'refs/heads/main',
    seedCommit: manifest.seedCommit,
    implementationRef: 'refs/heads/Finch/Local-Review',
    pullRequestNumber: null,
  }
  const release = {
    id: id(13),
    sha256: 'a'.repeat(64),
    reference: 'release-fixture',
    observedAt: '2026-12-14T10:00:00Z',
    identity: {
      environment: 'qa',
      deploymentId: 'generation-2',
      deploymentReference,
      deployedSha,
      mappingSourceSha: mergeSha,
      artifactSha256: 'b'.repeat(64),
      configurationSha256: 'c'.repeat(64),
    },
  }
  const reply = {
    revision,
    currentReturnId: currentReturn.id,
    status: 'stale',
    sourceTarget,
    appTarget: { ...sourceTarget, release },
    checks: { sourceReview: 'passed', deployedApp: 'stale' },
    receipts: [],
  }
  wire = reply
  const read = () => getFullBuildVerification(scope, transfer, signal)
  const stale = await read()
  assert.equal(stale.checks.deployedApp, 'stale')
  assert.equal(matchesCurrentFullBuildVerification(stale, status), true)

  for (const identity of [
    { ...release.identity, deployedSha: 'd'.repeat(40) },
    { ...release.identity, deploymentReference: 'https://other.example.test/' },
  ]) {
    wire = { ...reply, appTarget: { ...sourceTarget, release: { ...release, identity } } }
    assert.equal(matchesCurrentFullBuildVerification(await read(), status), false)
  }
  wire = { ...reply, revision: revision - 1 }
  assert.equal(matchesCurrentFullBuildVerification(await read(), status), false)
  wire = { ...reply, sourceTarget: { ...sourceTarget, versionId: id(14) } }
  await assert.rejects(read())
})
