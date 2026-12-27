import type { RetainedB2DigestReview, RetainedB2RecoveryReceipt } from '@sophia/contracts'
import { pilotUuid, type CreativeFlowPilotScope } from '../../api/creative-flow-pilot.ts'
import { sha256Hex, utf8 } from '../artifacts/download.ts'

const packetFormat = 'sophia.retained-b2-package.v2'
const filePaths = ['behavior-contract.json', 'brief.txt', 'index.html', 'source.html', 'test-vectors.json'] as const
const maxPacketBytes = 1_048_576
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const shaPattern = /^[0-9a-f]{64}$/u
const laterEffects = ['edit_checkout', 'run_local_tests'] as const

type ArchivePath = (typeof filePaths)[number]
type FileName = ArchivePath | 'build-brief.txt'
interface PacketFile<T extends FileName = FileName> {
  readonly path: T
  readonly bytes: number
  readonly sha256: string
  readonly text: string
}

interface ArchiveContext {
  readonly versionId: string
  readonly manifestSha256: string
  readonly entrySha256: string
  readonly approvalId: string
  readonly feedbackId: string
  readonly viewId: string
  readonly sessionId: string
  readonly parentVersionId: string
  readonly text: string
}

type WorkAddress = Pick<CreativeFlowPilotScope, 'projectId' | 'conversationId'>
type PacketPin = Pick<RetainedB2DigestReview, 'versionId' | 'packageSha256'>

interface PacketContents {
  readonly packageSha256: string
  readonly scope: WorkAddress & { taskId: string | null }
  readonly versionId: string
  readonly archivedApprovalId: string
  readonly manifestSha256: string
  readonly sourcePackageSha256: string
  readonly statement: string
  readonly archiveContext: ArchiveContext
  readonly criteria: readonly string[]
  readonly destination: Readonly<{ repository: string; repositoryId: string; ref: string; seedCommit: string }>
  readonly files: Readonly<Record<ArchivePath, PacketFile<ArchivePath>>>
}

export interface ReviewPacket extends PacketContents {
  readonly scope: PacketContents['scope'] & Pick<CreativeFlowPilotScope, 'actorId'>
}

function requirePacket(ok: unknown): asserts ok {
  if (!ok) throw new Error('B2 review file could not be verified.')
}

function record(value: unknown): Record<string, unknown> {
  requirePacket(typeof value === 'object' && value !== null && !Array.isArray(value))
  return Object.fromEntries(Object.entries(value))
}

function jsonRecord(bytes: Uint8Array<ArrayBuffer>) {
  try {
    const value: unknown = JSON.parse(decoder.decode(bytes))
    return record(value)
  } catch {
    // Syntax errors can include the private input. Keep that content out of exceptions.
    throw new Error('B2 review file could not be verified.')
  }
}

function digest(value: unknown): value is string {
  return typeof value === 'string' && shaPattern.test(value)
}

function matches(value: unknown, pattern: RegExp): value is string {
  return typeof value === 'string' && pattern.test(value)
}

function words(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function base64(value: unknown) {
  requirePacket(typeof value === 'string' && value.length > 0)
  const raw = atob(value)
  requirePacket(btoa(raw) === value)
  return Uint8Array.from(raw, (char) => char.charCodeAt(0))
}

function destination(value: unknown): ReviewPacket['destination'] {
  const { visibility, repository, repositoryId, defaultBranch, ref, seedCommit } = record(value)
  requirePacket(
    visibility === 'private' &&
      matches(repository, /^[\w.-]+\/[\w.-]+$/u) &&
      matches(repositoryId, /^[1-9][0-9]*$/u) &&
      matches(defaultBranch, /^[\w./-]+$/u) &&
      matches(ref, /^refs\/heads\/[\w.-]+(?:\/[\w.-]+)*$/u) &&
      ref !== `refs/heads/${defaultBranch}` &&
      !ref.includes('..') &&
      ref
        .split('/')
        .slice(2)
        .every((part) => !part.startsWith('.') && !part.endsWith('.') && !part.endsWith('.lock')) &&
      matches(seedCommit, /^[0-9a-f]{40}$/u),
  )
  return { repository, repositoryId, ref, seedCommit }
}

function verifiedArchive(value: unknown, versionId: string) {
  const archive = record(value)
  const { approvalId, approvedPrototypeManifestSha256, sourcePackageSha256 } = archive
  const criteria: unknown = archive.acceptanceCriteria
  requirePacket(
    archive.versionNumber === 2 &&
      archive.versionId === versionId &&
      pilotUuid(approvalId) &&
      digest(approvedPrototypeManifestSha256) &&
      digest(sourcePackageSha256) &&
      Array.isArray(criteria) &&
      criteria.length > 0 &&
      criteria.every(words),
  )
  return {
    versionId,
    archivedApprovalId: approvalId,
    manifestSha256: approvedPrototypeManifestSha256,
    sourcePackageSha256,
    criteria,
  }
}

function verifyUnissuedRequest(request: Record<string, unknown>, versionId: string) {
  requirePacket(
    pilotUuid(request.excludedVersionId) &&
      request.excludedVersionId !== versionId &&
      request.state === 'UNSIGNED_AWAITING_STUDIO' &&
      request.signature === null &&
      request.liveTransferId === null &&
      request.liveExpiry === null &&
      request.executionAuthorized === false &&
      request.repositoryWritesAuthorized === false,
  )
  verifyRequestedScope(request.requestedScope)
}

function verifyRequestedScope(value: unknown) {
  const permissions = record(value)
  const effects: unknown = permissions.effectsAfterSeparateGo
  requirePacket(
    permissions.route === 'Owner-operated signed-in Codex subscription only' &&
      permissions.noPaidFallback === true &&
      permissions.noPushMergeOrDeploy === true &&
      Array.isArray(effects) &&
      effects.length === laterEffects.length &&
      laterEffects.every((effect, index) => effects[index] === effect),
  )
}

function verifiedMetadata(request: Record<string, unknown>, work: WorkAddress, versionId: string) {
  verifyUnissuedRequest(request, versionId)
  const intended = record(request.intendedWorkOnly)
  const { ownerStatement } = request
  requirePacket(
    intended.projectId === work.projectId &&
      intended.conversationId === work.conversationId &&
      (intended.taskId === null || pilotUuid(intended.taskId)) &&
      words(ownerStatement),
  )
  return {
    ...verifiedArchive(request.archivedB2, versionId),
    scope: { projectId: work.projectId, conversationId: work.conversationId, taskId: intended.taskId },
    statement: ownerStatement,
    destination: destination(request.destinationConfirmedByOwner),
  }
}

async function verifiedFiles(inputs: unknown, encodedFiles: Record<string, unknown>) {
  requirePacket(Array.isArray(inputs) && inputs.length === filePaths.length)
  const pins = new Map(
    inputs.map((item: unknown) => {
      const pin = record(item)
      return [pin.path, pin] as const
    }),
  )
  const read = async (path: ArchivePath) => {
    const bytes = base64(encodedFiles[path])
    const sha256 = await sha256Hex(bytes)
    const pin = pins.get(path)
    requirePacket(pin?.sha256 === sha256 && pin.bytes === bytes.byteLength)
    return { path, sha256, bytes: bytes.byteLength, text: decoder.decode(bytes) }
  }
  const [behavior, brief, index, source, vectors] = await Promise.all([
    read('behavior-contract.json'),
    read('brief.txt'),
    read('index.html'),
    read('source.html'),
    read('test-vectors.json'),
  ])
  requirePacket(index.sha256 === source.sha256)
  return {
    'behavior-contract.json': behavior,
    'brief.txt': brief,
    'index.html': index,
    'source.html': source,
    'test-vectors.json': vectors,
  }
}

function verifiedProvenance(
  value: unknown,
  metadata: ReturnType<typeof verifiedMetadata>,
  files: ReviewPacket['files'],
): ArchiveContext {
  const { versionId, manifestSha256, entrySha256, approvalId, feedbackId, viewId, sessionId, parentVersionId, text } =
    record(value)
  requirePacket(
    versionId === metadata.versionId &&
      manifestSha256 === metadata.manifestSha256 &&
      entrySha256 === files['index.html'].sha256 &&
      approvalId === metadata.archivedApprovalId &&
      pilotUuid(feedbackId) &&
      digest(viewId) &&
      pilotUuid(sessionId) &&
      pilotUuid(parentVersionId) &&
      parentVersionId !== versionId &&
      words(text),
  )
  return { versionId, manifestSha256, entrySha256, approvalId, feedbackId, viewId, sessionId, parentVersionId, text }
}

export async function inspectReviewPacket(
  file: Blob,
  scope: Readonly<WorkAddress & { ownerSha256: string }>,
  review: PacketPin,
  signal: AbortSignal,
): Promise<PacketContents> {
  signal.throwIfAborted()
  requirePacket(file.size > 0 && file.size <= maxPacketBytes && pilotUuid(review.versionId))
  const bytes = new Uint8Array(await file.arrayBuffer())
  const packageSha256 = await sha256Hex(bytes)
  requirePacket(packageSha256 === review.packageSha256)
  const packet = jsonRecord(bytes)
  const { ownerSha256, request } = packet
  requirePacket(packet.format === packetFormat && digest(ownerSha256) && ownerSha256 === scope.ownerSha256)
  requirePacket(pilotUuid(scope.projectId) && pilotUuid(scope.conversationId))
  const files = record(packet.files)
  const metadata = jsonRecord(base64(request))
  const fields = verifiedMetadata(metadata, scope, review.versionId)
  const verified = await verifiedFiles(metadata.reviewInputs, files)
  const archiveContext = verifiedProvenance(packet.provenance, fields, verified)
  // Rebuild the canonical envelope to reject unknown or duplicate keys and alternate byte representations.
  requirePacket(
    decoder.decode(bytes) ===
      JSON.stringify({
        format: packetFormat,
        ownerSha256,
        request,
        provenance: archiveContext,
        files: Object.fromEntries(filePaths.map((path) => [path, files[path]])),
      }),
  )
  signal.throwIfAborted()
  return { ...fields, packageSha256, files: verified, archiveContext }
}

// The Studio path always derives the expected owner hash from the current signed Work identity.
export async function verifyReviewPacket(
  file: Blob,
  work: CreativeFlowPilotScope,
  review: PacketPin,
  signal: AbortSignal,
): Promise<ReviewPacket> {
  requirePacket(pilotUuid(work.actorId))
  const ownerSha256 = await sha256Hex(utf8(work.actorId))
  const contents = await inspectReviewPacket(file, { ownerSha256, ...work }, review, signal)
  return { ...contents, scope: { ...contents.scope, actorId: work.actorId } }
}

export function samePacket(packet: ReviewPacket, work: CreativeFlowPilotScope, review: PacketPin) {
  return (
    packet.packageSha256 === review.packageSha256 &&
    packet.versionId === review.versionId &&
    packet.scope.actorId === work.actorId &&
    packet.scope.projectId === work.projectId &&
    packet.scope.conversationId === work.conversationId
  )
}

function buildBrief(packet: ReviewPacket, receipt: NonNullable<RetainedB2DigestReview['receipt']>, expiresAt: string) {
  const { transferId, approvalId, viewId, sealedAt } = receipt
  const {
    destination: dest,
    versionId,
    manifestSha256,
    sourcePackageSha256,
    statement,
    criteria,
    archiveContext,
  } = packet
  const text = [
    'Private retained B2. Owner-operated signed-in Codex subscription only. No paid fallback.',
    'This transfer authorizes no execution. Require separate owner approval before checkout edits or local tests.',
    'No repository write, push, merge, publishing, deployment or provider dispatch.',
    `Transfer ${transferId}. Approval ${approvalId}. Review ${viewId}. Sealed ${sealedAt}. Expires ${expiresAt}.`,
    `Review packet SHA-256 ${packet.packageSha256}.`,
    `Verify private repository ${dest.repository} (ID ${dest.repositoryId}) at exact ref ${dest.ref} and seed ${dest.seedCommit}.`,
    `Original Work ${packet.scope.conversationId} in project ${packet.scope.projectId}.`,
    `Retained B2 ${versionId}. Original approval ${packet.archivedApprovalId}.`,
    `Prototype manifest SHA-256 ${manifestSha256}. Source package SHA-256 ${sourcePackageSha256}.`,
    `Owner reason: ${statement}`,
    `Feedback on viewed B2 (${archiveContext.feedbackId}, view ${archiveContext.viewId}): ${archiveContext.text}`,
    ...criteria.map((criterion) => `Criterion: ${criterion}`),
    'Use the retained behavior contract and test vectors. Verify the approved behavior across reload.',
    packet.files['brief.txt'].text,
    '',
  ].join('\n')
  return text
}

export async function assembleB2Transfer(
  packet: ReviewPacket,
  work: CreativeFlowPilotScope,
  review: RetainedB2DigestReview,
) {
  requirePacket(Date.parse(review.expiresAt) > Date.now())
  return assembleSignedTransfer(packet, work, review)
}

// The recovery clock governs retrieval only. Both the brief and the manifest retain the original signed expiry.
export async function assembleRecoveredB2(
  packet: ReviewPacket,
  work: CreativeFlowPilotScope,
  recovery: RetainedB2RecoveryReceipt,
) {
  requirePacket(Date.parse(recovery.recoveryExpiresAt) > Date.now())
  return assembleSignedTransfer(packet, work, recovery)
}

async function assembleSignedTransfer(
  packet: ReviewPacket,
  work: CreativeFlowPilotScope,
  review: RetainedB2DigestReview,
) {
  const { receipt, expiresAt } = review
  requirePacket(
    samePacket(packet, work, review) &&
      review.viewed &&
      receipt?.packageSha256 === packet.packageSha256 &&
      Date.parse(receipt.sealedAt) <= Date.parse(expiresAt),
  )
  const brief = buildBrief(packet, receipt, expiresAt)
  const briefBytes = utf8(brief)
  const files: PacketFile[] = [
    ...filePaths.map((path) => packet.files[path]),
    { path: 'build-brief.txt', bytes: briefBytes.byteLength, sha256: await sha256Hex(briefBytes), text: brief },
  ]
  const pins = await Promise.all(
    files.map(async ({ path, bytes, sha256, text }) => {
      const contents = utf8(text)
      requirePacket(bytes === contents.byteLength && sha256 === (await sha256Hex(contents)))
      return { path, bytes, sha256 }
    }),
  )
  const manifest = JSON.stringify({
    format: 'sophia.retained-b2-local-transfer.v1',
    versionNumber: 2,
    versionId: packet.versionId,
    archiveContext: packet.archiveContext,
    manifestSha256: packet.manifestSha256,
    sourcePackageSha256: packet.sourcePackageSha256,
    packageSha256: packet.packageSha256,
    scope: packet.scope,
    destination: packet.destination,
    receipt,
    expiresAt,
    route: 'manual_owner_codex_subscription',
    effectsAfterSeparateApproval: laterEffects,
    executionAuthorized: false,
    repositoryWritesAuthorized: false,
    paidFallback: false,
    files: pins,
  })
  return { manifest, sha256: await sha256Hex(utf8(manifest)), files }
}

export async function savedB2Matches(file: Blob, expected: { bytes: number; sha256: string }) {
  if (file.size !== expected.bytes) return false
  return (await sha256Hex(new Uint8Array(await file.arrayBuffer()))) === expected.sha256
}
