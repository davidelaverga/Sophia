import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { RetainedB2DigestReview } from '@sophia/contracts'
import { assembleB2Transfer, assembleRecoveredB2, savedB2Matches, verifyReviewPacket } from './retained-b2-packet.ts'

const sha = (text: string) => createHash('sha256').update(text).digest('hex')
const base64 = (text: string) => Buffer.from(text).toString('base64')
const scope = { actorId: randomUUID(), projectId: randomUUID(), conversationId: randomUUID() }
const versionId = randomUUID()
const expiresAt = new Date(Date.now() + 3600000).toISOString()
const signal = new AbortController().signal
const html = '<article>Fictional B2 · vessel first</article>'
const files = {
  'behavior-contract.json': JSON.stringify({ revisionRequest: 'Put the vessel first.' }),
  'brief.txt': 'Fictional brief',
  'index.html': html,
  'source.html': html,
  'test-vectors.json': '[]',
}
const request = {
  archivedB2: {
    acceptanceCriteria: ['Review the explanation after reload.'],
    approvalId: randomUUID(),
    approvedPrototypeManifestSha256: 'a'.repeat(64),
    sourcePackageSha256: 'b'.repeat(64),
    versionId,
    versionNumber: 2,
  },
  destinationConfirmedByOwner: {
    defaultBranch: 'main',
    ref: 'refs/heads/finch/review',
    repository: 'fictional/local',
    repositoryId: '4',
    seedCommit: 'c'.repeat(40),
    visibility: 'private',
  },
  excludedVersionId: randomUUID(),
  intendedWorkOnly: { projectId: scope.projectId, conversationId: scope.conversationId, taskId: null },
  requestedScope: {
    effectsAfterSeparateGo: ['edit_checkout', 'run_local_tests'],
    noPaidFallback: true,
    noPushMergeOrDeploy: true,
    route: 'Owner-operated signed-in Codex subscription only',
  },
  ownerStatement: 'I want to retain the B2 decision.',
  state: 'UNSIGNED_AWAITING_STUDIO',
  executionAuthorized: false,
  repositoryWritesAuthorized: false,
  signature: null,
  liveExpiry: null,
  liveTransferId: null,
  reviewInputs: Object.entries(files).map(([path, text]) => ({
    path,
    bytes: Buffer.byteLength(text),
    sha256: sha(text),
  })),
}
const provenance = {
  versionId,
  manifestSha256: request.archivedB2.approvedPrototypeManifestSha256,
  entrySha256: sha(html),
  approvalId: request.archivedB2.approvalId,
  feedbackId: randomUUID(),
  viewId: sha('original archive view'),
  sessionId: randomUUID(),
  parentVersionId: randomUUID(),
  text: 'I reviewed the displayed B2 in Work.',
}
const envelope = {
  format: 'sophia.retained-b2-package.v2',
  ownerSha256: sha(scope.actorId),
  request: base64(JSON.stringify(request)),
  provenance,
  files: Object.fromEntries(Object.entries(files).map(([path, text]) => [path, base64(text)])),
}
function encoded(value: Record<string, unknown> = envelope) {
  const text = JSON.stringify(value)
  const packet = new Blob([text])
  const review: RetainedB2DigestReview = {
    versionId,
    packageSha256: sha(text),
    expiresAt,
    viewed: false,
    receipt: null,
  }
  return { packet, review }
}
function sealed(review: RetainedB2DigestReview): RetainedB2DigestReview {
  return {
    ...review,
    viewed: true,
    receipt: {
      transferId: randomUUID(),
      viewId: randomUUID(),
      approvalId: randomUUID(),
      sealedAt: new Date().toISOString(),
      packageSha256: review.packageSha256,
    },
  }
}

test('the exact local packet verifies and reassembles only with its original receipt and signed Work', async () => {
  const { packet, review } = encoded()
  const reviewed = await verifyReviewPacket(packet, scope, review, signal)
  const bound = sealed(review)
  const transfer = await assembleB2Transfer(reviewed, scope, bound)
  assert.equal(reviewed.statement, request.ownerStatement)
  assert.equal(transfer.sha256, sha(transfer.manifest))
  assert.equal(transfer.files.length, 6)
  const manifest: unknown = JSON.parse(transfer.manifest)
  assert.ok(typeof manifest === 'object' && manifest !== null)
  assert.ok('receipt' in manifest)
  assert.deepEqual(manifest.receipt, bound.receipt)
  for (const [path, original] of Object.entries(files)) {
    assert.equal(transfer.files.find((file) => file.path === path)?.text, original)
  }
  for (const file of transfer.files) {
    assert.equal(file.sha256, sha(file.text))
    assert.equal(file.bytes, Buffer.byteLength(file.text))
  }
  const brief = transfer.files.find((file) => file.path === 'build-brief.txt')
  assert.ok(brief)
  assert.ok(brief.text.includes(bound.receipt?.transferId ?? 'missing'))
  assert.ok(brief.text.includes(request.ownerStatement))
  assert.ok(brief.text.includes(provenance.text))
  assert.ok(brief.text.includes(provenance.viewId))
  assert.ok(brief.text.includes(request.destinationConfirmedByOwner.ref))
  assert.ok(brief.text.includes(review.packageSha256))
  assert.deepEqual(
    await assembleB2Transfer(await verifyReviewPacket(packet, scope, review, signal), scope, bound),
    transfer,
  )
  const wrongDigest = sealed({ ...review, packageSha256: 'd'.repeat(64) })
  await assert.rejects(assembleB2Transfer(reviewed, scope, wrongDigest))
  await assert.rejects(assembleB2Transfer(reviewed, scope, review))
  await assert.rejects(assembleB2Transfer(reviewed, { ...scope, projectId: randomUUID() }, bound))
  await assert.rejects(assembleB2Transfer(reviewed, scope, { ...bound, expiresAt: new Date(0).toISOString() }))
})

test('mismatched bytes, B3, wrong owner or Work, and widened scope are refused', async () => {
  const { packet, review } = encoded()
  await assert.rejects(verifyReviewPacket(new Blob([packet, ' ']), scope, review, signal))
  await assert.rejects(verifyReviewPacket(new Blob([new Uint8Array(1_048_577)]), scope, review, signal))
  await assert.rejects(verifyReviewPacket(packet, scope, { ...review, versionId: request.excludedVersionId }, signal))
  await assert.rejects(verifyReviewPacket(packet, scope, review, AbortSignal.abort()))
  for (const field of ['actorId', 'projectId', 'conversationId']) {
    await assert.rejects(verifyReviewPacket(packet, { ...scope, [field]: randomUUID() }, review, signal))
  }
  for (const changed of [
    { ...request, archivedB2: { ...request.archivedB2, versionNumber: 3 } },
    { ...request, excludedVersionId: versionId },
    { ...request, destinationConfirmedByOwner: { ...request.destinationConfirmedByOwner, ref: 'refs/heads/main' } },
    { ...request, destinationConfirmedByOwner: { ...request.destinationConfirmedByOwner, visibility: 'public' } },
    { ...request, ownerStatement: ' ' },
    { ...request, signature: 'fictional' },
    { ...request, executionAuthorized: true },
    { ...request, repositoryWritesAuthorized: true },
    { ...request, requestedScope: { ...request.requestedScope, noPaidFallback: false } },
    { ...request, reviewInputs: request.reviewInputs.slice(1) },
  ]) {
    const bad = encoded({ ...envelope, request: base64(JSON.stringify(changed)) })
    await assert.rejects(verifyReviewPacket(bad.packet, scope, bad.review, signal))
  }
  for (const change of [
    { ...envelope, another: 'unexpected' },
    { ...envelope, provenance: { ...provenance, versionId: request.excludedVersionId } },
    { ...envelope, provenance: { ...provenance, entrySha256: sha('other version') } },
    { ...envelope, provenance: { ...provenance, viewId: randomUUID() } },
    { ...envelope, ownerSha256: sha('unrelated') },
    { ...envelope, files: { ...envelope.files, 'source.html': base64('changed') } },
    { ...envelope, files: { ...envelope.files, 'extra.txt': base64('extra') } },
    { ...envelope, files: { ...envelope.files, 'index.html': 'invalid base64' } },
  ]) {
    const bad = encoded(change)
    await assert.rejects(verifyReviewPacket(bad.packet, scope, bad.review, signal))
  }
})

test('recovery after signing expiry reproduces every original byte and verifies the actual chosen file', async (t) => {
  const { packet, review } = encoded()
  const verified = await verifyReviewPacket(packet, scope, review, signal)
  const signed = sealed(review)
  assert.ok(signed.receipt)
  const original = JSON.stringify(await assembleB2Transfer(verified, scope, signed))
  const later = Date.parse(signed.expiresAt) + 50000
  t.mock.method(Date, 'now', () => later)
  await assert.rejects(assembleB2Transfer(verified, scope, signed))
  const stamp = {
    ...signed,
    viewed: true as const,
    receipt: signed.receipt,
    recoveryExpiresAt: new Date(later + 5000).toISOString(),
  }
  const output = JSON.stringify(await assembleRecoveredB2(verified, scope, stamp))
  assert.equal(output, original)
  assert.equal(output.includes(stamp.recoveryExpiresAt), false)
  const pin = { sha256: sha(original), bytes: Buffer.byteLength(original) }
  assert.equal(await savedB2Matches(new File([output], 'renamed.json'), pin), true)
  assert.equal(await savedB2Matches(new File([output.replace('vessel', 'VESSEL')], 'b2-transfer.json'), pin), false)
  assert.equal(await savedB2Matches(packet, pin), false)
  await assert.rejects(assembleRecoveredB2(verified, scope, { ...stamp, recoveryExpiresAt: signed.expiresAt }))
  await assert.rejects(assembleRecoveredB2(verified, { ...scope, actorId: randomUUID() }, stamp))
  await assert.rejects(assembleRecoveredB2(verified, scope, { ...stamp, versionId: request.excludedVersionId }))
})
