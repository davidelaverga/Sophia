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

const target = (value: unknown) => ({
  repositoryId: property(value, 'repositoryId', repositoryIdPattern),
  repository: property(value, 'repository', repositoryPattern),
  defaultBranch: property(value, 'defaultBranch'),
  seedCommit: property(value, 'seedCommit', gitShaPattern),
})
const bindingInput = (value: unknown) => ({
  ...target(value),
  expectedRevision: positive(field(value, 'expectedRevision')),
  privateConfirmed: literal(field(value, 'privateConfirmed'), true),
})
function parseBinding(value: unknown) {
  const provenance = field(value, 'provenance')
  if (provenance !== 'reported' && provenance !== 'independently_checked') throw invalid()
  return {
    ...target(value),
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
  return (
    error instanceof ApiError &&
    ((error.status === 404 && error.unstructuredHttp) ||
      (error.status === 503 && error.code === 'unavailable' && error.message === 'Build verification is unavailable'))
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
    default:
      throw invalid()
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

function matchesDestination(manifest: BuildExport['manifest'], binding: RepositoryBinding) {
  return (
    manifest.bindingId === binding.id &&
    manifest.repositoryId === binding.repositoryId &&
    manifest.repository === binding.repository &&
    manifest.defaultBranch === binding.defaultBranch &&
    manifest.seedCommit === binding.seedCommit
  )
}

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
  record: Awaited<ReturnType<typeof getVerifiedBuildManifest>>,
  signal: AbortSignal,
): Promise<Blob> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, READ_TIMEOUT_MS)
  const { file } = record
  try {
    const response = await apiFetch(apiUrl(`${exportPath(scope, record.id)}/files/${esc(file.id)}`), {
      headers: { authorization: `Bearer ${scope.token}` },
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
    const bytes = await exactBytes(response, file.byteCount)
    const blob = await checkedBlob(bytes, file.sha256, 'text/plain;charset=utf-8')
    controller.signal.throwIfAborted()
    return blob
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}
