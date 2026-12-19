import { apiUrl } from './base.ts'
import { ApiError, callApi } from './client.ts'
import type { ExploreScope } from './managed-explore.ts'
import { apiFetch } from './renew.ts'
import { READ_TIMEOUT_MS } from './timeouts.ts'
import { checkedBlob, sha256Hex, utf8 } from '../features/artifacts/download.ts'

export const repositoryPattern = /^[a-z\d][a-z\d-]{0,38}\/[a-z\d_.-]{1,100}$/iu
export const gitShaPattern = /^[\da-f]{40}(?:[\da-f]{24})?$/u
const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u
const digestPattern = /^[\da-f]{64}$/u
const repositoryIdPattern = /^\d{1,30}$/u
const MAX_HTML_BYTES = 2_097_152
const MAX_TRANSFER_BYTES = 33_554_432
export const transferIdPattern = uuidPattern
// The server generates v4 transfer IDs. Reading the nil ID only distinguishes a missing route or schema.
const precisionTransferHeaders = { accept: 'application/json; profile=precision-build' }
const NO_TRANSFER_ID = '00000000-0000-0000-0000-000000000000'

function invalid(): Error {
  return new Error('The Build handoff data could not be verified.')
}

function field(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalid()
  return Reflect.get(value, key)
}
function string(value: unknown, pattern?: RegExp): string {
  if (typeof value !== 'string' || !value.trim() || (pattern && !pattern.test(value))) throw invalid()
  return value
}
const property = (value: unknown, key: string, pattern?: RegExp) => string(field(value, key), pattern)
function positive(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) throw invalid()
  return value
}
function list<T>(value: unknown, read: (input: unknown) => T): T[] {
  if (!Array.isArray(value)) throw invalid()
  return value.map((input: unknown) => read(input))
}
const nullable = <T>(value: unknown, read: (input: unknown) => T): T | null => (value === null ? null : read(value))
function literal<const T extends string | true>(value: unknown, expected: T): T {
  if (value !== expected) throw invalid()
  return expected
}

const repositoryTarget = (value: unknown) => ({
  repositoryId: property(value, 'repositoryId', repositoryIdPattern),
  repository: property(value, 'repository', repositoryPattern),
  defaultBranch: property(value, 'defaultBranch'),
  seedCommit: property(value, 'seedCommit', gitShaPattern),
})
const bindingInput = (value: unknown) => ({
  ...repositoryTarget(value),
  expectedRevision: positive(field(value, 'expectedRevision')),
  privateConfirmed: literal(field(value, 'privateConfirmed'), true),
})
function parseBinding(value: unknown) {
  const provenance = field(value, 'provenance')
  if (provenance !== 'reported' && provenance !== 'independently_checked') throw invalid()
  return {
    ...repositoryTarget(value),
    id: property(value, 'id', uuidPattern),
    revision: positive(field(value, 'revision')),
    privateConfirmed: literal(field(value, 'privateConfirmed'), true),
    provenance,
  }
}
function exactFile(value: unknown) {
  const byteCount = positive(field(value, 'byteCount'))
  if (byteCount > MAX_HTML_BYTES) throw invalid()
  return {
    byteCount,
    id: property(value, 'id', uuidPattern),
    mime: literal(field(value, 'mime'), 'text/html'),
    path: literal(field(value, 'path'), 'index.html'),
    sha256: property(value, 'sha256', digestPattern),
    sourceId: property(value, 'sourceId', uuidPattern),
  }
}

// A68 canonical keys are in lexical order here and in exactFile. Its single file and criteria keep their original order.
function parseManifest(value: unknown) {
  const files = list(field(value, 'files'), exactFile)
  if (files.length !== 1) throw invalid()
  return {
    acceptanceCriteria: list(field(value, 'acceptanceCriteria'), (item) => string(item)),
    approvalId: property(value, 'approvalId', uuidPattern),
    bindingId: property(value, 'bindingId', uuidPattern),
    defaultBranch: property(value, 'defaultBranch'),
    files,
    prototypeManifestSha256: property(value, 'prototypeManifestSha256', digestPattern),
    recipient: property(value, 'recipient'),
    repository: property(value, 'repository', repositoryPattern),
    repositoryId: property(value, 'repositoryId', repositoryIdPattern),
    seedCommit: property(value, 'seedCommit', gitShaPattern),
    transport: literal(field(value, 'transport'), 'manual_owner_codex'),
    versionId: property(value, 'versionId', uuidPattern),
  }
}
const prepared = (value: unknown) => ({
  id: property(value, 'id', uuidPattern),
  revision: positive(field(value, 'revision')),
  sha256: property(value, 'sha256', digestPattern),
  manifest: parseManifest(field(value, 'manifest')),
})
const optional = <T>(value: unknown, read: (input: unknown) => T) => (value === undefined ? undefined : read(value))
const gitSha = (value: unknown) => string(value, gitShaPattern)
const evidence = (value: unknown) => ({
  candidateSha: optional(field(value, 'candidateSha'), gitSha),
  pullRequestNumber: optional(field(value, 'pullRequestNumber'), positive),
  mergeSha: optional(field(value, 'mergeSha'), gitSha),
  deploymentReference: optional(field(value, 'deploymentReference'), string),
  deployedSha: optional(field(value, 'deployedSha'), gitSha),
})
const returnIdentity = (value: unknown) => ({
  exportId: property(value, 'exportId', uuidPattern),
  exportSha256: property(value, 'exportSha256', digestPattern),
  repositoryId: property(value, 'repositoryId', repositoryIdPattern),
})
const reported = (value: unknown) => ({
  ...returnIdentity(value),
  ...evidence(value),
  id: property(value, 'id', uuidPattern),
  status: literal(field(value, 'status'), 'reported'),
})
function choice<const T extends string>(value: unknown, options: readonly T[]): T {
  const match = options.find((option) => option === value)
  if (!match) throw invalid()
  return match
}

export const verificationOutcomes = ['passed', 'failed', 'blocked', 'unknown'] as const
const verificationKind = (value: unknown) => choice(value, ['source_review', 'deployed_app'])
const verificationOutcome = (value: unknown) => choice(value, verificationOutcomes)
const verificationTarget = (value: unknown) => ({
  ...returnIdentity(value),
  returnId: property(value, 'returnId', uuidPattern),
  repository: property(value, 'repository', repositoryPattern),
  candidateSha: property(value, 'candidateSha', gitShaPattern),
  pullRequestNumber: positive(field(value, 'pullRequestNumber')),
  mergeSha: property(value, 'mergeSha', gitShaPattern),
  deploymentReference: property(value, 'deploymentReference'),
  deployedSha: property(value, 'deployedSha', gitShaPattern),
})
const verificationObservations = (value: unknown) => ({
  kind: verificationKind(field(value, 'kind')),
  outcome: verificationOutcome(field(value, 'outcome')),
  scenario: property(value, 'scenario'),
  expected: property(value, 'expected'),
  observed: property(value, 'observed'),
  evidenceReference: optional(field(value, 'evidenceReference'), string),
  mappingSourceSha: optional(field(value, 'mappingSourceSha'), gitSha),
  observedDeployedSha: optional(field(value, 'observedDeployedSha'), gitSha),
  observedDeploymentReference: optional(field(value, 'observedDeploymentReference'), string),
})
const verificationReceipt = (value: unknown) => ({
  ...verificationObservations(value),
  id: property(value, 'id', uuidPattern),
  recordedAt: property(value, 'recordedAt'),
  target: verificationTarget(field(value, 'target')),
})
const verificationCheck = (value: unknown) => choice(value, [...verificationOutcomes, 'pending', 'authority_withdrawn'])
const verificationChecks = (value: unknown) => ({
  sourceReview: verificationCheck(field(value, 'sourceReview')),
  deployedApp: verificationCheck(field(value, 'deployedApp')),
})
export type VerificationChecks = ReturnType<typeof verificationChecks>
const verificationProjection = (value: unknown) => ({
  status: choice(field(value, 'status'), ['reported', 'awaiting_verification', 'verified_in_app']),
  currentReturnId: nullable(field(value, 'currentReturnId'), (input) => string(input, uuidPattern)),
  receipts: list(field(value, 'receipts'), verificationReceipt),
  checks: optional(field(value, 'checks'), verificationChecks),
})
const parseDestination = (value: unknown) => ({
  revision: positive(field(value, 'revision')),
  binding: nullable(field(value, 'binding'), parseBinding),
  export: nullable(field(value, 'export'), prepared),
  returns: list(field(value, 'returns'), reported),
  verification: optional(field(value, 'verification'), verificationProjection),
})
const prepareInput = (value: unknown) => ({
  expectedRevision: positive(field(value, 'expectedRevision')),
  bindingId: property(value, 'bindingId', uuidPattern),
})
const returnInput = (value: unknown) => ({
  ...returnIdentity(value),
  ...evidence(value),
  expectedRevision: positive(field(value, 'expectedRevision')),
})
const prepareTransferInput = (value: unknown) => ({
  expectedRevision: positive(field(value, 'expectedRevision')),
  exportId: property(value, 'exportId', uuidPattern),
  exportSha256: property(value, 'exportSha256', digestPattern),
})
const transferReturnInput = (value: unknown) => ({
  transferSha256: property(value, 'transferSha256', digestPattern),
  evidence: returnInput(field(value, 'evidence')),
})

export type RepositoryBinding = ReturnType<typeof parseBinding>
export type BuildExport = ReturnType<typeof prepared>
export type BuildDestination = ReturnType<typeof parseDestination>
export type BuildEvidence = ReturnType<typeof evidence>
export type VerificationReceipt = ReturnType<typeof verificationReceipt>
export type VerificationKind = VerificationReceipt['kind']
const verificationReview = (value: unknown) => ({
  revision: positive(field(value, 'revision')),
  kind: verificationKind(field(value, 'kind')),
  target: verificationTarget(field(value, 'target')),
})
export type VerificationReview = ReturnType<typeof verificationReview>
export const parseVerificationInput = (value: unknown) => ({
  ...verificationObservations(value),
  expectedRevision: positive(field(value, 'expectedRevision')),
  returnId: property(value, 'returnId', uuidPattern),
})
export type VerificationInput = ReturnType<typeof parseVerificationInput>

export const mergeLinkMethods = ['candidate_ancestor', 'reviewed_patch_equivalence'] as const
const sourceMatch = (value: unknown) => choice(value, ['pending', 'unmatched', 'matched'])
export type SourceMatch = ReturnType<typeof sourceMatch>

export function parseSourceObservation(value: unknown) {
  const observation = {
    observedExportManifestSha256: optional(field(value, 'observedExportManifestSha256'), (input) =>
      string(input, digestPattern),
    ),
    reviewedCandidateSha: optional(field(value, 'reviewedCandidateSha'), gitSha),
    mergeLink: optional(field(value, 'mergeLink'), (link) => ({
      reviewedMergeSha: property(link, 'reviewedMergeSha', gitShaPattern),
      method: choice(field(link, 'method'), mergeLinkMethods),
    })),
    retainedEvidence: optional(field(value, 'retainedEvidence'), (retained) => ({
      id: property(retained, 'id', uuidPattern),
      sha256: property(retained, 'sha256', digestPattern),
    })),
  }
  if (Object.values(observation).every((item) => item === undefined)) throw invalid()
  return observation
}

const sourceEvidenceReceipt = (value: unknown) => ({
  receiptId: property(value, 'receiptId', uuidPattern),
  observation: parseSourceObservation(field(value, 'observation')),
  matchAtRecord: sourceMatch(field(value, 'matchAtRecord')),
})
export type SourceEvidenceReceipt = ReturnType<typeof sourceEvidenceReceipt>
const sourceDestination = (value: unknown) => ({
  destination: parseDestination(field(value, 'destination')),
  sourceMatch: sourceMatch(field(value, 'sourceMatch')),
  sourceEvidenceReceipts: list(field(value, 'sourceEvidenceReceipts'), sourceEvidenceReceipt),
})
export type SourceDestinationEvidence = Omit<ReturnType<typeof sourceDestination>, 'destination'>

function sourceVerificationRequest(value: unknown) {
  const verification = parseVerificationInput(field(value, 'verification'))
  if (verification.kind !== 'source_review') throw invalid()
  return { verification, sourceObservation: optional(field(value, 'sourceObservation'), parseSourceObservation) }
}
export type VerificationAction =
  | { kind: 'standard'; body: VerificationInput }
  | { kind: 'source-evidence'; body: ReturnType<typeof sourceVerificationRequest> }

export function parseVerificationAction(value: unknown): VerificationAction {
  const kind = field(value, 'kind')
  if (kind === 'source-evidence') return { kind, body: sourceVerificationRequest(field(value, 'body')) }
  if (kind === 'standard') return { kind, body: parseVerificationInput(field(value, 'body')) }
  // An unanswered A69 request saved in this tab before the update keeps its original route and payload.
  return { kind: 'standard', body: parseVerificationInput(value) }
}

export type BuildAction =
  | { kind: 'repository-binding'; body: ReturnType<typeof bindingInput> }
  | { kind: 'exports'; body: ReturnType<typeof prepareInput> }
  | { kind: 'returns'; body: ReturnType<typeof returnInput> }
  | { kind: 'transfers'; body: ReturnType<typeof prepareTransferInput> }
  | { kind: 'transfer-return'; transferId: string; body: ReturnType<typeof transferReturnInput> }

export function parseBuildAction(value: unknown): BuildAction {
  const kind = field(value, 'kind')
  const body = field(value, 'body')
  switch (kind) {
    case 'repository-binding':
      return { kind, body: bindingInput(body) }
    case 'exports':
      return { kind, body: prepareInput(body) }
    case 'returns':
      return { kind, body: returnInput(body) }
    case 'transfers':
      return { kind, body: prepareTransferInput(body) }
    case 'transfer-return':
      return { kind, transferId: property(value, 'transferId', uuidPattern), body: transferReturnInput(body) }
    default:
      throw invalid()
  }
}

export interface BuildScope extends ExploreScope {
  sessionId: string
  approvalId: string
}
const esc = encodeURIComponent
const base = ({ projectId, sessionId, approvalId }: BuildScope) =>
  `/api/v1/projects/${esc(projectId)}/explore/sessions/${esc(sessionId)}/handoff/${esc(approvalId)}` as const
export interface BuildReviewScope extends BuildScope {
  returnId: string
}
const verificationPath = (scope: BuildScope) => `${base(scope)}/verifications` as const

function noSourceEvidence(error: unknown): error is ApiError {
  return unavailableOperation(error, 'Build verification is unavailable')
}

function unavailableOperation(error: unknown, message: string): error is ApiError {
  return (
    error instanceof ApiError &&
    ((error.status === 404 && error.unstructuredHttp) ||
      (error.status === 503 && error.code === 'unavailable' && error.message === message))
  )
}

const getBuildReview = (scope: BuildReviewScope, signal: AbortSignal, exact = false) =>
  callApi(
    `${verificationPath(scope)}${exact ? '/source-evidence' : ''}?returnId=${esc(scope.returnId)}`,
    { token: scope.token, method: 'GET', ...(exact ? { doorRead: true } : { memberRead: true }), signal },
    (value) => {
      const read = verificationReview(value)
      if (read.target.returnId !== scope.returnId) throw invalid()
      return read
    },
  )

export async function getAvailableBuildReview(scope: BuildReviewScope, signal: AbortSignal) {
  try {
    const review = await getBuildReview(scope, signal, true)
    return { ...review, exactSourceEvidence: review.kind === 'source_review' }
  } catch (error) {
    if (!noSourceEvidence(error)) throw error
    const review = await getBuildReview(scope, signal)
    return { ...review, exactSourceEvidence: false }
  }
}

function scopedReceipt(scope: BuildReviewScope, body: VerificationInput, value: unknown) {
  const receipt = verificationReceipt(value)
  if (receipt.target.returnId !== scope.returnId || receipt.kind !== body.kind || receipt.outcome !== body.outcome) {
    throw invalid()
  }
  return receipt
}

export async function sendBuildVerification(
  scope: BuildReviewScope,
  action: VerificationAction,
  key: string,
  signal: AbortSignal,
) {
  const init = { token: scope.token, body: action.body, key, signal }
  if (action.kind === 'standard') {
    const receipt = await callApi(verificationPath(scope), init, (value) => scopedReceipt(scope, action.body, value))
    return { receipt, sourceEvidence: undefined, exactSourceEvidence: false }
  }
  try {
    return await callApi(`${verificationPath(scope)}/source-evidence`, init, (value) => {
      const receipt = scopedReceipt(scope, action.body.verification, field(value, 'receipt'))
      const sourceEvidence = optional(field(value, 'sourceEvidence'), sourceEvidenceReceipt)
      if (
        (sourceEvidence && sourceEvidence.receiptId !== receipt.id) ||
        JSON.stringify(sourceEvidence?.observation) !== JSON.stringify(action.body.sourceObservation)
      ) {
        throw invalid()
      }
      return { receipt, sourceEvidence, exactSourceEvidence: true }
    })
  } catch (error) {
    // An older API may have answered a retry after the first request reached the newer API.
    // Recover on the same route with the original key and body.
    if (!noSourceEvidence(error)) throw error
    throw new ApiError(error.status, error.code, error.message, 'same_admission_key', { cause: error })
  }
}
export type VerificationSave = Awaited<ReturnType<typeof sendBuildVerification>>

const exportPath = (scope: BuildScope, exportId: string) => `${base(scope)}/exports/${esc(exportId)}` as const

const getBuildDestination = (scope: BuildScope, signal: AbortSignal) =>
  callApi(
    `${base(scope)}/destination`,
    { token: scope.token, method: 'GET', memberRead: true, signal },
    parseDestination,
  )

export async function getAvailableBuildDestination(scope: BuildScope, signal: AbortSignal) {
  try {
    const { destination, ...source } = await callApi(
      `${base(scope)}/destination/source-evidence`,
      { token: scope.token, method: 'GET', doorRead: true, signal },
      sourceDestination,
    )
    return { destination, source }
  } catch (error) {
    if (!noSourceEvidence(error)) throw error
    return { destination: await getBuildDestination(scope, signal), source: undefined }
  }
}

export async function sendBuildAction(scope: BuildScope, action: BuildAction, key: string, signal: AbortSignal) {
  const path = `${base(scope)}/${action.kind}` as const
  const init = { token: scope.token, body: action.body, key, signal }
  switch (action.kind) {
    case 'repository-binding':
      return callApi(path, init, parseBinding)
    case 'exports':
      return callApi(path, init, prepared)
    case 'returns':
      return callApi(path, init, reported)
    case 'transfers':
    case 'transfer-return':
      return sendTransferAction(scope, action, key, signal)
    default:
      throw invalid()
  }
}

function boundedBytes(value: unknown) {
  const bytes = positive(value)
  if (bytes > MAX_TRANSFER_BYTES) throw invalid()
  return bytes
}

export function parseTransferLocator(value: unknown) {
  return {
    id: property(value, 'id', uuidPattern),
    sha256: property(value, 'sha256', digestPattern),
    manifestSha256: property(value, 'manifestSha256', digestPattern),
  }
}
export type TransferLocator = ReturnType<typeof parseTransferLocator>

const transferFile = (file: unknown, path: string, mime: string) => ({
  path: literal(field(file, 'path'), path),
  mime: literal(field(file, 'mime'), mime),
  bytes: boundedBytes(field(file, 'bytes')),
  sha256: property(file, 'sha256', digestPattern),
})

function nativeTransferDetails(value: unknown, authority: unknown) {
  const profile = field(value, 'assetProfile')
  if (profile !== 'native_self_contained' && profile !== 'precision_self_contained') return undefined
  const approval = field(value, profile === 'precision_self_contained' ? 'precisionApproval' : 'nativeApproval')
  if (profile === 'precision_self_contained') {
    const parent = field(approval, 'parent')
    if (
      field(value, 'versionNumber') !== 3 ||
      property(parent, 'versionId', uuidPattern) !== property(value, 'parentVersionId', uuidPattern)
    )
      throw invalid()
    property(approval, 'operationId')
    property(approval, 'parentRunId', uuidPattern)
    property(approval, 'parentBindingSha256', digestPattern)
    property(parent, 'packageSha256', digestPattern)
  }
  const directions = field(approval, 'directionEvidence')
  const notSelected = list(field(directions, 'notSelected'), (item) => literal(item, 'A'))
  const effects = list(field(authority, 'effects'), (item) => choice(item, ['edit_checkout', 'run_local_tests']))
  if (notSelected.length !== 1 || !effects.includes('edit_checkout')) throw invalid()
  return {
    selected: literal(field(directions, 'selected'), 'B'),
    notSelected,
    effects,
  }
}

function parseTransferManifest(value: unknown) {
  literal(field(value, 'format'), 'sophia.founder-build-transfer.v1')
  literal(field(value, 'privateConfirmed'), true)
  literal(field(value, 'transport'), 'manual_owner_codex')
  const authority = field(value, 'authority')
  literal(field(authority, 'writeScope'), 'local_implementation_branch')
  const files = field(value, 'files')
  return {
    ...repositoryTarget(value),
    transferId: property(value, 'transferId', uuidPattern),
    projectId: property(value, 'projectId', uuidPattern),
    sessionId: property(value, 'sessionId', uuidPattern),
    approvalId: property(value, 'approvalId', uuidPattern),
    versionId: property(value, 'versionId', uuidPattern),
    versionNumber: positive(field(value, 'versionNumber')),
    approvedPrototypeManifestSha256: property(value, 'approvedPrototypeManifestSha256', digestPattern),
    sourcePackageSha256: property(value, 'sourcePackageSha256', digestPattern),
    exportId: property(value, 'exportId', uuidPattern),
    exportSha256: property(value, 'exportSha256', digestPattern),
    bindingId: property(value, 'bindingId', uuidPattern),
    recipient: property(value, 'recipient', uuidPattern),
    implementationBranch: property(authority, 'implementationBranch'),
    native: nativeTransferDetails(value, authority),
    entry: transferFile(field(files, 'export'), 'index.html', 'text/html'),
    instructions: transferFile(field(files, 'instructions'), 'build-brief.txt', 'text/plain; charset=utf-8'),
  }
}

// A84 hashes the full manifest with lexically sorted keys, preserving array order.
function canonicalTransferManifest(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonicalTransferManifest).join(',') + ']'
  if (value !== null && typeof value === 'object')
    return (
      '{' +
      Object.keys(value)
        .toSorted()
        .map((key) => JSON.stringify(key) + ':' + canonicalTransferManifest(field(value, key)))
        .join(',') +
      '}'
    )
  return JSON.stringify(value)
}

function parseTransferReceipt(value: unknown) {
  const rawManifest = field(value, 'manifest')
  return {
    ...parseTransferLocator(value),
    revision: positive(field(value, 'revision')),
    byteCount: boundedBytes(field(value, 'byteCount')),
    manifest: parseTransferManifest(rawManifest),
    canonicalManifest: canonicalTransferManifest(rawManifest),
  }
}

async function checkTransferReceipt(
  scope: BuildScope,
  { canonicalManifest, ...receipt }: ReturnType<typeof parseTransferReceipt>,
  signal: AbortSignal,
) {
  const { manifest } = receipt
  if (
    receipt.id !== manifest.transferId ||
    manifest.projectId !== scope.projectId ||
    manifest.sessionId !== scope.sessionId ||
    manifest.approvalId !== scope.approvalId ||
    (await sha256Hex(utf8(canonicalManifest))) !== receipt.manifestSha256
  )
    throw invalid()
  signal.throwIfAborted()
  return receipt
}
export type BuildTransfer = Awaited<ReturnType<typeof checkTransferReceipt>>

export function matchesBuildExport(transfer: BuildTransfer, record: VerifiedBuildExport) {
  const { manifest } = transfer
  return (
    manifest.exportId === record.id &&
    manifest.exportSha256 === record.sha256 &&
    manifest.versionId === record.manifest.versionId &&
    manifest.approvedPrototypeManifestSha256 === record.manifest.prototypeManifestSha256 &&
    manifest.entry.sha256 === record.file.sha256 &&
    manifest.entry.bytes === record.file.byteCount &&
    manifest.recipient === record.manifest.recipient &&
    matchesDestination(manifest, { ...record.manifest, id: record.manifest.bindingId })
  )
}

const transferPath = (scope: BuildScope, id: string) => `${base(scope)}/transfers/${esc(id)}` as const
const transferUnavailable = 'Full Build transfers are unavailable'

async function buildTransferReadMode(scope: BuildScope, signal: AbortSignal) {
  try {
    await callApi(
      transferPath(scope, NO_TRANSFER_ID),
      { token: scope.token, method: 'GET', doorRead: true, signal },
      () => {
        throw invalid()
      },
    )
  } catch (error) {
    if (unavailableOperation(error, transferUnavailable)) return error.status === 404 ? 'legacy' : 'lookup-unavailable'
    if (error instanceof ApiError && error.status === 404 && error.code === 'not_found') return 'by-id'
    throw error
  }
  throw invalid()
}

function parseTransferStatus(value: unknown) {
  const currentReturn = nullable(field(value, 'currentReturn'), reported)
  const currentReturnScope = choice(field(value, 'currentReturnScope'), ['none', 'render_only', 'full_transfer'])
  const sourceCheck = choice(field(value, 'sourceCheck'), [
    'awaiting_full_transfer_return',
    'awaiting_full_transfer_source_review',
  ])
  if (
    (currentReturn === null) !== (currentReturnScope === 'none') ||
    (currentReturnScope === 'full_transfer') !== (sourceCheck === 'awaiting_full_transfer_source_review')
  )
    throw invalid()
  return {
    transfer: parseTransferReceipt(field(value, 'transfer')),
    revision: positive(field(value, 'revision')),
    currentReturn,
    currentReturnScope,
    sourceCheck,
  }
}

async function verifiedTransferStatus(
  scope: BuildScope,
  read: ReturnType<typeof parseTransferStatus>,
  record: VerifiedBuildExport,
  signal: AbortSignal,
) {
  const transfer = await checkTransferReceipt(scope, read.transfer, signal)
  if (!matchesBuildExport(transfer, record) || read.revision < transfer.revision) throw invalid()
  if (read.currentReturn && !matchesReturnExport(read.currentReturn, transfer.manifest)) throw invalid()
  return { ...read, transfer }
}
export type BuildTransferStatus = Awaited<ReturnType<typeof verifiedTransferStatus>>

const verificationUnavailable = 'Full Build verification is unavailable'
export const fullVerificationUnavailable = (error: unknown): error is ApiError =>
  unavailableOperation(error, verificationUnavailable)

function timestamp(input: unknown) {
  const date = string(input)
  if (!Number.isFinite(Date.parse(date))) throw invalid()
  return date
}

const fullEvidenceRef = (value: unknown) => ({
  id: property(value, 'id', uuidPattern),
  sha256: property(value, 'sha256', digestPattern),
  reference: property(value, 'reference'),
  observedAt: timestamp(field(value, 'observedAt')),
})

function fullRelease(value: unknown) {
  const identity = field(value, 'identity')
  return {
    ...fullEvidenceRef(value),
    identity: {
      environment: property(identity, 'environment'),
      deploymentId: property(identity, 'deploymentId'),
      deploymentReference: property(identity, 'deploymentReference'),
      deployedSha: property(identity, 'deployedSha', gitShaPattern),
      mappingSourceSha: property(identity, 'mappingSourceSha', gitShaPattern),
      artifactSha256: property(identity, 'artifactSha256', digestPattern),
      configurationSha256: property(identity, 'configurationSha256', digestPattern),
    },
  }
}

function fullVerificationTarget(value: unknown) {
  literal(field(value, 'format'), 'full_transfer_v1')
  const mergeSha = property(value, 'mergeSha', gitShaPattern)
  const release = optional(field(value, 'release'), fullRelease)
  if (release && release.identity.mappingSourceSha !== mergeSha) throw invalid()
  return {
    ...returnIdentity(value),
    format: 'full_transfer_v1' as const,
    returnId: property(value, 'returnId', uuidPattern),
    transferId: property(value, 'transferId', uuidPattern),
    transferSha256: property(value, 'transferSha256', digestPattern),
    approvalId: property(value, 'approvalId', uuidPattern),
    versionId: property(value, 'versionId', uuidPattern),
    repository: property(value, 'repository', repositoryPattern),
    baseRef: property(value, 'baseRef'),
    seedCommit: property(value, 'seedCommit', gitShaPattern),
    implementationRef: property(value, 'implementationRef'),
    candidateSha: property(value, 'candidateSha', gitShaPattern),
    mergeSha,
    pullRequestNumber: nullable(field(value, 'pullRequestNumber'), positive),
    ...(release && { release }),
  }
}

export type FullVerificationTarget = ReturnType<typeof fullVerificationTarget>
export type FullVerificationRelease = ReturnType<typeof fullRelease>
export const sameFullVerificationTarget = (a: FullVerificationTarget, b: FullVerificationTarget) =>
  JSON.stringify(a) === JSON.stringify(b)

function fullVerificationReceipt(value: unknown) {
  const kind = verificationKind(field(value, 'kind'))
  const target = fullVerificationTarget(field(value, 'target'))
  if ((kind === 'deployed_app') !== Boolean(target.release)) throw invalid()
  return {
    id: property(value, 'id', uuidPattern),
    kind,
    target,
    outcome: verificationOutcome(field(value, 'outcome')),
    matchAtRecord: choice(field(value, 'matchAtRecord'), ['matched', 'pending', 'failed', 'unmatched']),
    evidence: fullEvidenceRef(field(value, 'evidence')),
    reviewerId: property(value, 'reviewerId', uuidPattern),
    sourceAuthorId: property(value, 'sourceAuthorId', uuidPattern),
    recordedAt: timestamp(field(value, 'recordedAt')),
    revision: positive(field(value, 'revision')),
  }
}

export type FullVerificationReceipt = ReturnType<typeof fullVerificationReceipt>
const fullCheck = (input: unknown) => choice(input, [...verificationOutcomes, 'pending', 'unmatched', 'stale'])

function fullVerificationStatus(value: unknown, transfer: BuildTransfer) {
  const { manifest } = transfer
  const targetInTransfer = (target: FullVerificationTarget) => {
    if (
      target.transferId !== transfer.id ||
      target.transferSha256 !== transfer.sha256 ||
      target.approvalId !== manifest.approvalId ||
      target.versionId !== manifest.versionId ||
      !matchesReturnExport(target, manifest) ||
      target.repository !== manifest.repository ||
      target.baseRef !== `refs/heads/${manifest.defaultBranch}` ||
      target.seedCommit !== manifest.seedCommit ||
      target.implementationRef !== `refs/heads/${manifest.implementationBranch}`
    )
      throw invalid()
  }
  const currentReturnId = nullable(field(value, 'currentReturnId'), (id) => string(id, uuidPattern))
  const sourceTarget = nullable(field(value, 'sourceTarget'), fullVerificationTarget)
  const appTarget = nullable(field(value, 'appTarget'), fullVerificationTarget)
  for (const target of [sourceTarget, appTarget]) {
    if (!target) continue
    targetInTransfer(target)
    if (target.returnId !== currentReturnId) throw invalid()
  }
  if (sourceTarget?.release) throw invalid()
  if (appTarget) {
    const { release, ...source } = appTarget
    if (!release || !sourceTarget || !sameFullVerificationTarget(source, sourceTarget)) throw invalid()
  }
  const checks = field(value, 'checks')
  const receipts = list(field(value, 'receipts'), fullVerificationReceipt)
  for (const { target } of receipts) targetInTransfer(target)
  return {
    revision: positive(field(value, 'revision')),
    currentReturnId,
    sourceTarget,
    appTarget,
    status: choice(field(value, 'status'), [
      'awaiting_full_transfer_return',
      'awaiting_verification',
      'unmatched',
      'changes_required',
      'stale',
      'verified_in_app',
    ]),
    checks: {
      sourceReview: fullCheck(field(checks, 'sourceReview')),
      deployedApp: fullCheck(field(checks, 'deployedApp')),
    },
    receipts,
  }
}

export type FullVerificationStatus = ReturnType<typeof fullVerificationStatus>

export function matchesCurrentFullBuildVerification(projection: FullVerificationStatus, status: BuildTransferStatus) {
  const { currentReturn, currentReturnScope } = status
  const returnId = currentReturnScope === 'full_transfer' && currentReturn ? currentReturn.id : null
  if (projection.currentReturnId !== returnId || projection.revision < status.revision) return false
  const { sourceTarget: target } = projection
  if (!target) return true
  return (
    currentReturn !== null &&
    target.candidateSha === currentReturn.candidateSha &&
    target.mergeSha === currentReturn.mergeSha &&
    target.pullRequestNumber === (currentReturn.pullRequestNumber ?? null) &&
    matchesReportedDeployment(currentReturn, projection.appTarget?.release)
  )
}

function matchesReportedDeployment(currentReturn: BuildEvidence, release: FullVerificationRelease | undefined) {
  if (!release) return true
  const { deployedSha, deploymentReference } = currentReturn
  return (
    (deployedSha === undefined || deployedSha === release.identity.deployedSha) &&
    (deploymentReference === undefined || deploymentReference === release.identity.deploymentReference)
  )
}

export function getFullBuildVerification(scope: BuildScope, transfer: BuildTransfer, signal: AbortSignal) {
  return callApi(
    `${transferPath(scope, transfer.id)}/verification`,
    { headers: precisionTransferHeaders, token: scope.token, method: 'GET', doorRead: true, signal },
    (value) => fullVerificationStatus(value, transfer),
  )
}

export interface FullBuildReviewScope extends BuildReviewScope {
  transferId: string
  conversationId?: string
}

const fullReviewPath = (scope: FullBuildReviewScope) =>
  `${transferPath(scope, scope.transferId)}/returns/${esc(scope.returnId)}/verification${
    scope.conversationId ? `?conversationId=${esc(scope.conversationId)}` : ''
  }` as const

function fullReviewTarget(scope: FullBuildReviewScope, kind: VerificationKind, target: FullVerificationTarget) {
  if (
    target.approvalId !== scope.approvalId ||
    target.transferId !== scope.transferId ||
    target.returnId !== scope.returnId ||
    (kind === 'deployed_app') !== Boolean(target.release)
  )
    throw invalid()
  return target
}

export function getFullBuildReview(scope: FullBuildReviewScope, signal: AbortSignal) {
  return callApi(
    fullReviewPath(scope),
    { headers: precisionTransferHeaders, token: scope.token, method: 'GET', doorRead: true, signal },
    (value) => {
      const kind = verificationKind(field(value, 'kind'))
      return {
        revision: positive(field(value, 'revision')),
        kind,
        target: fullReviewTarget(scope, kind, fullVerificationTarget(field(value, 'target'))),
      }
    },
  )
}

export function parseFullVerificationAction(value: unknown) {
  const body = field(value, 'body')
  return {
    kind: verificationKind(field(value, 'kind')),
    target: fullVerificationTarget(field(value, 'target')),
    body: {
      expectedRevision: positive(field(body, 'expectedRevision')),
      outcome: verificationOutcome(field(body, 'outcome')),
      evidenceId: property(body, 'evidenceId', uuidPattern),
      evidenceSha256: property(body, 'evidenceSha256', digestPattern),
    },
  }
}

export type FullVerificationAction = ReturnType<typeof parseFullVerificationAction>

export async function sendFullBuildVerification(
  scope: FullBuildReviewScope,
  { kind, target, body }: FullVerificationAction,
  key: string,
  signal: AbortSignal,
) {
  fullReviewTarget(scope, kind, target)
  // Use the same field order for a fresh action and an action parsed back from the held intent.
  const { expectedRevision, outcome, evidenceId, evidenceSha256 } = body
  const request = { expectedRevision, outcome, evidenceId, evidenceSha256 }
  try {
    return await callApi(
      fullReviewPath(scope),
      { headers: precisionTransferHeaders, token: scope.token, body: request, key, signal },
      (value) => {
        const receipt = fullVerificationReceipt(value)
        if (
          receipt.kind !== kind ||
          !sameFullVerificationTarget(receipt.target, target) ||
          receipt.evidence.id !== body.evidenceId ||
          receipt.evidence.sha256 !== body.evidenceSha256 ||
          receipt.outcome !== body.outcome
        )
          throw invalid()
        return receipt
      },
    )
  } catch (error) {
    if (!fullVerificationUnavailable(error)) throw error
    throw new ApiError(error.status, error.code, error.message, 'same_admission_key', { cause: error })
  }
}

export async function getBuildTransfer(
  scope: BuildScope,
  id: string,
  record: VerifiedBuildExport,
  signal: AbortSignal,
) {
  const read = await callApi(
    transferPath(scope, id),
    { headers: precisionTransferHeaders, token: scope.token, method: 'GET', memberRead: true, signal },
    parseTransferStatus,
  )
  if (read.transfer.id !== id) throw invalid()
  return verifiedTransferStatus(scope, read, record, signal)
}

export async function findBuildTransfer(scope: BuildScope, record: VerifiedBuildExport, signal: AbortSignal) {
  try {
    const read = await callApi(
      `${base(scope)}/transfers`,
      { headers: precisionTransferHeaders, token: scope.token, method: 'GET', doorRead: true, signal },
      (value) => (field(value, 'transfer') === null ? null : parseTransferStatus(value)),
    )
    return { mode: 'current' as const, status: read && (await verifiedTransferStatus(scope, read, record, signal)) }
  } catch (error) {
    if (!unavailableOperation(error, 'Build transfer lookup is unavailable')) throw error
    if (error.status === 503) return { mode: 'lookup-unavailable' as const, status: null }
    // A84 installations before approval-scoped discovery support reads by ID.
    return { mode: await buildTransferReadMode(scope, signal), status: null }
  }
}

function matchesReturnExport(actual: BuildEvidenceIdentity, expected: BuildEvidenceIdentity) {
  return (
    actual.exportId === expected.exportId &&
    actual.exportSha256 === expected.exportSha256 &&
    actual.repositoryId === expected.repositoryId
  )
}
type BuildEvidenceIdentity = ReturnType<typeof returnIdentity>

async function sendTransferAction(
  scope: BuildScope,
  action: Extract<BuildAction, { kind: 'transfers' | 'transfer-return' }>,
  key: string,
  signal: AbortSignal,
) {
  const init = { headers: precisionTransferHeaders, token: scope.token, body: action.body, key, signal }
  try {
    if (action.kind === 'transfers') {
      const read = await callApi(`${base(scope)}/transfers`, init, parseTransferReceipt)
      const transfer = await checkTransferReceipt(scope, read, signal)
      if (
        transfer.manifest.exportId !== action.body.exportId ||
        transfer.manifest.exportSha256 !== action.body.exportSha256
      )
        throw invalid()
      return transfer
    }
    return await callApi(`${transferPath(scope, action.transferId)}/returns`, init, (value) => {
      const result = reported(field(value, 'return'))
      literal(field(value, 'transferId'), action.transferId)
      literal(field(value, 'transferSha256'), action.body.transferSha256)
      if (
        !matchesReturnExport(result, action.body.evidence) ||
        JSON.stringify(evidence(result)) !== JSON.stringify(evidence(action.body.evidence))
      )
        throw invalid()
      return result
    })
  } catch (error) {
    if (!unavailableOperation(error, transferUnavailable)) throw error
    throw new ApiError(error.status, error.code, error.message, 'same_admission_key', { cause: error })
  }
}

interface PinnedExport {
  binding: RepositoryBinding
  record: BuildExport
  versionId: string
  prototypeManifestSha256: string
  acceptanceCriteria: readonly string[]
  entrySha256: string
  entryByteCount: number
}

function matchesDestination(
  manifest: ReturnType<typeof repositoryTarget> & { bindingId: string },
  binding: ReturnType<typeof repositoryTarget> & { id: string },
) {
  return (
    manifest.bindingId === binding.id &&
    manifest.repositoryId === binding.repositoryId &&
    manifest.repository === binding.repository &&
    manifest.defaultBranch === binding.defaultBranch &&
    manifest.seedCommit === binding.seedCommit
  )
}
export type VerifiedBuildExport = Awaited<ReturnType<typeof getVerifiedBuildManifest>>

export async function getVerifiedBuildManifest(scope: BuildScope, expected: PinnedExport, signal: AbortSignal) {
  const read = await callApi(
    `${exportPath(scope, expected.record.id)}/manifest`,
    { token: scope.token, method: 'GET', memberRead: true, signal },
    prepared,
  )
  const { manifest } = read
  const file = manifest.files[0]
  if (
    read.id !== expected.record.id ||
    read.sha256 !== expected.record.sha256 ||
    manifest.approvalId !== scope.approvalId ||
    manifest.versionId !== expected.versionId ||
    manifest.prototypeManifestSha256 !== expected.prototypeManifestSha256 ||
    !matchesDestination(manifest, expected.binding) ||
    JSON.stringify(manifest.acceptanceCriteria) !== JSON.stringify(expected.acceptanceCriteria) ||
    !file ||
    file.sha256 !== expected.entrySha256 ||
    file.byteCount !== expected.entryByteCount
  )
    throw invalid()
  if ((await sha256Hex(utf8(JSON.stringify(manifest)))) !== read.sha256) throw invalid()
  signal.throwIfAborted()
  return { ...read, file }
}

async function exactBytes(response: Response, expectedLength: number): Promise<Uint8Array<ArrayBuffer>> {
  const reader = response.body?.getReader()
  if (!reader) throw invalid()
  const bytes = new Uint8Array(expectedLength)
  let size = 0
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      if (size + chunk.value.byteLength > expectedLength) throw invalid()
      bytes.set(chunk.value, size)
      size += chunk.value.byteLength
    }
    if (size !== expectedLength) throw invalid()
    return bytes
  } finally {
    void reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}

/** Reauthorize at the API and check the decoded transport octets. Never navigate to a server-provided URL. */
export async function getVerifiedBuildBlob(
  scope: BuildScope,
  record: VerifiedBuildExport,
  signal: AbortSignal,
): Promise<Blob> {
  const { file } = record
  const bytes = await readBuildBytes(
    scope,
    `${exportPath(scope, record.id)}/files/${esc(file.id)}`,
    file.byteCount,
    signal,
  )
  const blob = await checkedBlob(bytes, file.sha256, 'text/plain;charset=utf-8')
  signal.throwIfAborted()
  return blob
}

export const buildTransferFilename = 'sophia-build-transfer.json'

export async function getBuildTransferBundle(scope: BuildScope, transfer: BuildTransfer, signal: AbortSignal) {
  const bytes = await readBuildBytes(
    scope,
    `${transferPath(scope, transfer.id)}/bundle`,
    transfer.byteCount,
    signal,
    'text/plain; profile=precision-build',
  )
  const blob = await checkedBlob(bytes, transfer.sha256, 'application/json')
  signal.throwIfAborted()
  return blob
}

export async function getBuildTransferBrief(scope: BuildScope, transfer: BuildTransfer, signal: AbortSignal) {
  const { instructions } = transfer.manifest
  const bytes = await readBuildBytes(
    scope,
    `${transferPath(scope, transfer.id)}/files/instructions`,
    instructions.bytes,
    signal,
    'text/plain; profile=precision-build',
  )
  if ((await sha256Hex(bytes)) !== instructions.sha256) throw invalid()
  signal.throwIfAborted()
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
}

async function readBuildBytes(
  scope: BuildScope,
  path: `/api/${string}`,
  length: number,
  signal: AbortSignal,
  accept?: string,
) {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, READ_TIMEOUT_MS)
  try {
    const response = await apiFetch(apiUrl(path), {
      headers: { authorization: `Bearer ${scope.token}`, ...(accept ? { accept } : {}) },
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
    })
    if (
      response.status !== 200 ||
      !/^text\/plain\s*;\s*charset=utf-8$/iu.test(response.headers.get('content-type') ?? '')
    ) {
      void response.body?.cancel().catch(() => undefined)
      throw new ApiError(
        response.status,
        'build_source_unavailable',
        'The approved source could not be read.',
        'safe_read',
      )
    }
    const bytes = await exactBytes(response, length)
    controller.signal.throwIfAborted()
    return bytes
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}
