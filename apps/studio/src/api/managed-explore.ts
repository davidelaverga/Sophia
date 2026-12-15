import type {
  ManagedExploreFeedback,
  ManagedExploreFeedbackRequest,
  ManagedExplorePrecisionAddress,
  ManagedExplorePrecisionChange,
  ManagedExplorePrecisionDraft,
  ManagedExplorePrecisionPatch,
  ManagedExplorePrecisionQuestionPreflight,
  ManagedExplorePrecisionQuestionPreflightRequest,
  ManagedExplorePrecisionReceipt,
  ManagedExplorePrecisionSave,
  ManagedExplorePrecisionSelection,
  ManagedExplorePrecisionValues,
} from '@sophia/contracts'
import {
  parseNativeInteractiveExploreSession,
  parseManagedExploreFeedback,
  parseManagedExploreFeedbackList,
  parseManagedExploreFeedbackPreviewPermit,
  parseManagedExploreFixedFeedbackPreviewPermit,
} from '@sophia/contracts/validate'
import { sha256Hex, utf8 } from '../features/artifacts/download.ts'
import { ApiError, callApi } from './client.ts'
import { isDateTime } from './shape.ts'
import { READ_TIMEOUT_MS } from './timeouts.ts'

const invalid = () => new Error('Invalid Explore response')
const field = (value: unknown, key: string): unknown => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalid()
  return Reflect.get(value, key)
}
function text(value: unknown): string {
  if (typeof value !== 'string') throw invalid()
  return value
}
function integer(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) throw invalid()
  return value
}
function digest(value: unknown): string {
  const hash = text(value)
  if (!/^[a-f0-9]{64}$/u.test(hash)) throw invalid()
  return hash
}
function list<T>(value: unknown, parse: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw invalid()
  return value.map(parse)
}
function choice<const T extends string>(value: unknown, allowed: readonly T[]): T {
  const selected = allowed.find((candidate) => candidate === value)
  if (selected === undefined) throw invalid()
  return selected
}
const nullableText = (value: unknown) => (value === null ? null : text(value))
const kind = (value: unknown) => choice(value, ['text', 'directions', 'prototype', 'revision'])

const parseSeed = (value: unknown) => ({
  entryId: text(field(value, 'entryId')),
  revision: integer(field(value, 'revision')),
  text: text(field(value, 'text')),
  sha256: digest(field(value, 'sha256')),
})
export interface ExploreAccountSnapshot {
  balanceCents: number | null
  currency: 'USD'
  autoRechargeEnabled: boolean | null
  observedAt: string
}

function accountSnapshot(value: unknown): ExploreAccountSnapshot | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const observedAt = field(value, 'observedAt')
  const currency = field(value, 'currency')
  if (typeof observedAt !== 'string' || !isDateTime(observedAt) || currency !== 'USD') return undefined
  const balance = field(value, 'balanceCents')
  const autoRecharge = field(value, 'autoRechargeEnabled')
  return {
    observedAt,
    currency,
    balanceCents: typeof balance === 'number' && Number.isSafeInteger(balance) ? balance : null,
    autoRechargeEnabled: typeof autoRecharge === 'boolean' ? autoRecharge : null,
  }
}

function parseFunding(value: unknown) {
  const snapshot = accountSnapshot(field(value, 'accountSnapshot'))
  return {
    routeId: text(field(value, 'routeId')),
    label: choice(field(value, 'label'), ['OpenAI API credits']),
    ...(snapshot ? { accountSnapshot: snapshot } : {}),
  }
}

export type ExploreFunding = ReturnType<typeof parseFunding>

const parsePreflight = (value: unknown) => ({
  seed: parseSeed(field(value, 'seed')),
  funding: parseFunding(field(value, 'funding')),
  sessionId: nullableText(field(value, 'sessionId')),
})
const parseTurn = (value: unknown) => ({
  id: text(field(value, 'id')),
  kind: kind(field(value, 'kind')),
  status: choice(field(value, 'status'), [
    'queued',
    'running',
    'retaining',
    'completed',
    'failed',
    'cancelled',
    'outcome_unknown',
  ]),
  instruction: text(field(value, 'instruction')),
  reply: nullableText(field(value, 'reply')),
  resultVersionId: nullableText(field(value, 'resultVersionId')),
  error: nullableText(field(value, 'error')),
})
const parseStep = (value: unknown) => ({
  id: text(field(value, 'id')),
  label: text(field(value, 'label')),
  lane: choice(field(value, 'lane'), ['vessel', 'shore']),
})
const parseEdge = (value: unknown) => ({ from: text(field(value, 'from')), to: text(field(value, 'to')) })
function parseDirection(value: unknown) {
  const steps = list(field(value, 'steps'), parseStep)
  const edges = list(field(value, 'edges'), parseEdge)
  const ids = new Set(steps.map((step) => step.id))
  if (steps.length < 2 || steps.length > 6 || ids.size !== steps.length || edges.length > 8) throw invalid()
  if (edges.some((edge) => !ids.has(edge.from) || !ids.has(edge.to))) throw invalid()
  return {
    id: text(field(value, 'id')),
    revision: integer(field(value, 'revision')),
    label: text(field(value, 'label')),
    firstActor: text(field(value, 'firstActor')),
    nextStep: text(field(value, 'nextStep')),
    rationale: text(field(value, 'rationale')),
    tradeoff: text(field(value, 'tradeoff')),
    steps,
    edges,
  }
}
const parseVersion = (value: unknown) => ({
  id: text(field(value, 'id')),
  number: integer(field(value, 'number')),
  parentVersionId: nullableText(field(value, 'parentVersionId')),
  directionId: text(field(value, 'directionId')),
  entrySha256: digest(field(value, 'entrySha256')),
  manifestSha256: digest(field(value, 'manifestSha256')),
  changeSummary: text(field(value, 'changeSummary')),
  acceptanceCriteria: list(field(value, 'acceptanceCriteria'), text),
  mockReplacements: list(field(value, 'mockReplacements'), text),
})
const parseApproval = (value: unknown) => ({
  id: text(field(value, 'id')),
  versionId: text(field(value, 'versionId')),
  manifestSha256: digest(field(value, 'manifestSha256')),
  approvedAt: text(field(value, 'approvedAt')),
  acceptanceCriteria: list(field(value, 'acceptanceCriteria'), text),
})
function parseNoteSession(value: unknown) {
  const directions = list(field(value, 'directions'), parseDirection)
  if (directions.length !== 0 && (directions.length !== 2 || directions[0]?.id === directions[1]?.id)) throw invalid()
  return {
    id: text(field(value, 'id')),
    revision: integer(field(value, 'revision')),
    seed: parseSeed(field(value, 'seed')),
    funding: parseFunding(field(value, 'funding')),
    turns: list(field(value, 'turns'), parseTurn),
    directions,
    selectedDirectionId: nullableText(field(value, 'selectedDirectionId')),
    versions: list(field(value, 'versions'), parseVersion),
    approvals: list(field(value, 'approvals'), parseApproval),
  }
}
function parseNativeSession(value: unknown) {
  const view = parseNativeInteractiveExploreSession(value)
  return {
    ...view,
    turns: view.turns.map(parseTurn),
    directions: view.directions.map(parseDirection),
    versions: view.versions.map(parseVersion),
    approvals: view.approvals.map(parseApproval),
  }
}

const parsePermit = (value: unknown) => ({
  url: text(field(value, 'url')),
  expiresAt: text(field(value, 'expiresAt')),
  versionId: text(field(value, 'versionId')),
  manifestSha256: digest(field(value, 'manifestSha256')),
  entrySha256: digest(field(value, 'entrySha256')),
})
const readTurn = (value: unknown) => ({ turnId: text(field(value, 'turnId')) })
const readRevision = (value: unknown) => ({ revision: integer(field(value, 'revision')) })

const parseExploreTurn = (value: unknown) => {
  const directionId = field(value, 'directionId')
  const parentVersionId = field(value, 'parentVersionId')
  return {
    kind: kind(field(value, 'kind')),
    instruction: text(field(value, 'instruction')),
    expectedSessionRevision: integer(field(value, 'expectedSessionRevision')),
    ...(directionId === undefined ? {} : { directionId: text(directionId) }),
    ...(parentVersionId === undefined ? {} : { parentVersionId: text(parentVersionId) }),
  }
}
const parseExploreDirection = (value: unknown) => ({
  directionId: text(field(value, 'directionId')),
  expectedDirectionRevision: integer(field(value, 'expectedDirectionRevision')),
  expectedSessionRevision: integer(field(value, 'expectedSessionRevision')),
})
const parseExploreApproval = (value: unknown) => ({
  prototypeVersionId: text(field(value, 'prototypeVersionId')),
  expectedManifestDigest: digest(field(value, 'expectedManifestDigest')),
  expectedSessionRevision: integer(field(value, 'expectedSessionRevision')),
  acceptanceCriteria: list(field(value, 'acceptanceCriteria'), text),
})

export function parseNativeExploreApproval(value: unknown) {
  return { ...parseExploreApproval(value), viewId: digest(field(value, 'viewId')) }
}

export type NativeExploreApprovalRequest = ReturnType<typeof parseNativeExploreApproval>

export type ExploreSession = ReturnType<typeof parseNoteSession>
export type ExploreVersion = ReturnType<typeof parseVersion>
export type ExploreTurn = ReturnType<typeof parseTurn>
export type ExploreDirection = ReturnType<typeof parseDirection>
export type ExploreApproval = ReturnType<typeof parseApproval>
export type ExploreReviewAction =
  | { type: 'select'; body: ReturnType<typeof parseExploreDirection> }
  | { type: 'approve'; body: ReturnType<typeof parseExploreApproval> }

export type ExploreAction = ExploreReviewAction | { type: 'turn'; body: ReturnType<typeof parseExploreTurn> }

export function parseExploreReviewAction(value: unknown): ExploreReviewAction {
  const action = parseExploreAction(value)
  if (action.type === 'turn') throw invalid()
  return action
}

export function parseExploreAction(value: unknown): ExploreAction {
  const type = choice(field(value, 'type'), ['turn', 'select', 'approve'])
  const body = field(value, 'body')
  switch (type) {
    case 'turn':
      return { type, body: parseExploreTurn(body) }
    case 'select':
      return { type, body: parseExploreDirection(body) }
    case 'approve':
      return { type, body: parseExploreApproval(body) }
    default:
      throw invalid()
  }
}

export interface ExploreScope {
  projectId: string
  token: string
}
const esc = encodeURIComponent
const base = (projectId: string) => `/api/v1/projects/${esc(projectId)}/explore` as const
const sessionPath = (projectId: string, sessionId: string) => `${base(projectId)}/sessions/${esc(sessionId)}` as const

export const getExplorePreflight = (
  { projectId, token }: ExploreScope,
  seedEntryId: string,
  expectedSeedRevision: number,
  signal: AbortSignal,
) =>
  callApi(
    `${base(projectId)}/preflight?seedEntryId=${esc(seedEntryId)}&expectedSeedRevision=${String(expectedSeedRevision)}`,
    { method: 'GET', token, signal, memberRead: true },
    parsePreflight,
  )

export async function getExploreSession({ projectId, token }: ExploreScope, sessionId: string, signal: AbortSignal) {
  const session = await callApi(
    sessionPath(projectId, sessionId),
    { method: 'GET', token, signal, memberRead: true },
    (value) => (field(value, 'origin') === 'native_interactive' ? parseNativeSession(value) : parseNoteSession(value)),
  )
  if (session.id !== sessionId) throw invalid()
  return session
}

export type ExploreSessionView = Awaited<ReturnType<typeof getExploreSession>>

export const getExploreTurnReceipt = ({ projectId, token }: ExploreScope, sessionId: string, key: string) =>
  callApi(
    `${sessionPath(projectId, sessionId)}/turn-receipt`,
    { method: 'GET', token, headers: { 'idempotency-key': key }, memberRead: true },
    readTurn,
  )

export async function sendExploreAction(
  { projectId, token }: ExploreScope,
  sessionId: string,
  action: ExploreReviewAction,
  key: string,
) {
  const path = sessionPath(projectId, sessionId)
  const init = { token, key, body: action.body }
  switch (action.type) {
    case 'select':
      return callApi(`${path}/direction-selection`, init, readRevision)
    case 'approve':
      return sendExploreApproval({ projectId, token }, sessionId, key, action.body)
    default:
      throw invalid()
  }
}

export function sendExploreApproval(
  { projectId, token }: ExploreScope,
  sessionId: string,
  key: string,
  body: ReturnType<typeof parseExploreApproval> | NativeExploreApprovalRequest,
) {
  return callApi(`${sessionPath(projectId, sessionId)}/approvals`, { token, key, body }, (value) => {
    const receipt = parseApproval(value)
    if (
      'viewId' in body &&
      (receipt.versionId !== body.prototypeVersionId ||
        receipt.manifestSha256 !== body.expectedManifestDigest ||
        receipt.acceptanceCriteria.length !== body.acceptanceCriteria.length ||
        receipt.acceptanceCriteria.some((criterion, index) => criterion !== body.acceptanceCriteria[index]))
    )
      throw invalid()
    return receipt
  })
}

const feedbackPath = ({ projectId, sessionId, versionId }: ExploreFeedbackScope) =>
  `${sessionPath(projectId, sessionId)}/versions/${esc(versionId)}/feedback` as const

export interface ExploreFeedbackScope extends ExploreScope {
  sessionId: string
  versionId: string
  actorId: string
  manifestSha256: string
  entrySha256: string
}

function checkExploreFeedback(scope: ExploreFeedbackScope, receipt: ManagedExploreFeedback) {
  if (
    receipt.projectId !== scope.projectId ||
    receipt.sessionId !== scope.sessionId ||
    receipt.artifactId !== scope.sessionId ||
    receipt.versionId !== scope.versionId ||
    receipt.actorId !== scope.actorId ||
    receipt.target.manifestSha256 !== scope.manifestSha256 ||
    receipt.target.entrySha256 !== scope.entrySha256
  )
    throw invalid()
  return receipt
}

export const readExploreFeedback = (scope: ExploreFeedbackScope, signal: AbortSignal) =>
  callApi(feedbackPath(scope), { method: 'GET', token: scope.token, signal, memberRead: 'typed-not-found' }, (value) =>
    parseManagedExploreFeedbackList(value).map((receipt) => checkExploreFeedback(scope, receipt)),
  )

export const saveExploreFeedback = (scope: ExploreFeedbackScope, key: string, body: ManagedExploreFeedbackRequest) =>
  callApi(feedbackPath(scope), { token: scope.token, key, body }, (value) => {
    const receipt = checkExploreFeedback(scope, parseManagedExploreFeedback(value))
    if (receipt.target.viewId !== body.target.viewId || receipt.text !== body.text) throw invalid()
    return receipt
  })

const readOptInPreviewPermit = (value: unknown) =>
  field(value, 'viewId') === undefined ? parsePermit(value) : parseManagedExploreFeedbackPreviewPermit(value)

export async function mintExplorePreview(
  { projectId, token }: ExploreScope,
  sessionId: string,
  { id, entrySha256, manifestSha256 }: ExploreVersion,
  signal: AbortSignal,
) {
  const path = `${sessionPath(projectId, sessionId)}/versions/${esc(id)}` as const
  const options = { token, body: { entrySha256, manifestSha256 }, key: crypto.randomUUID(), signal }
  try {
    return await callApi(`${path}/feedback/preview-permits`, options, readOptInPreviewPermit)
  } catch (error: unknown) {
    // Older APIs still serve the ordinary preview. A legacy permit never authorizes feedback.
    if (!(error instanceof ApiError) || error.status !== 404 || signal.aborted) throw error
    return callApi(`${path}/preview-permits`, options, parsePermit)
  }
}

/** Fixed mode requires the exact feedback view and has no legacy route fallback. */
export function mintFixedExplorePreview(
  { projectId, token }: ExploreScope,
  sessionId: string,
  { id, entrySha256, manifestSha256 }: ExploreVersion,
  signal: AbortSignal,
) {
  const path = `${sessionPath(projectId, sessionId)}/versions/${esc(id)}/feedback/preview-permits` as const
  return callApi(
    path,
    { token, body: { entrySha256, manifestSha256 }, key: crypto.randomUUID(), signal },
    parseManagedExploreFixedFeedbackPreviewPermit,
  )
}

const parseHandoffFile = (value: unknown) => ({
  path: choice(field(value, 'path'), ['index.html']),
  mime: choice(field(value, 'mime'), ['text/html']),
  byteCount: integer(field(value, 'byteCount')),
  sha256: digest(field(value, 'sha256')),
})
const parseHandoff = (value: unknown) => ({
  approvalId: text(field(value, 'approvalId')),
  versionId: text(field(value, 'versionId')),
  manifestSha256: digest(field(value, 'manifestSha256')),
  seedText: text(field(value, 'seedText')),
  acceptanceCriteria: list(field(value, 'acceptanceCriteria'), text),
  mockReplacements: list(field(value, 'mockReplacements'), text),
  limitations: list(field(value, 'limitations'), text),
  files: list(field(value, 'files'), parseHandoffFile),
})
export async function getExploreHandoff(
  { projectId, token }: ExploreScope,
  sessionId: string,
  approval: ExploreApproval,
  version: ExploreVersion,
  signal: AbortSignal,
) {
  const read = await callApi(
    `${sessionPath(projectId, sessionId)}/handoff/${esc(approval.id)}`,
    { method: 'GET', token, signal, memberRead: true },
    parseHandoff,
  )
  if (
    read.approvalId !== approval.id ||
    read.versionId !== approval.versionId ||
    read.manifestSha256 !== approval.manifestSha256 ||
    read.files.length !== 1 ||
    read.files[0]?.sha256 !== version.entrySha256
  )
    throw invalid()
  return read
}

const precisionComponent = 'explanation_label'
const precisionPath = (scope: ExploreScope, sessionId: string, versionId: string) =>
  `${sessionPath(scope.projectId, sessionId)}/versions/${esc(versionId)}/precision-edit/${precisionComponent}` as const

export const validPrecisionText = (value: string) =>
  !!value.trim() && Array.from(value).length <= 120 && !/[\p{Cc}\p{Cs}]/u.test(value)

export const validPrecisionSpacing = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 64

function parsePrecisionValues(value: unknown): ManagedExplorePrecisionValues {
  const label = text(field(value, 'text'))
  const spacingPx = field(value, 'spacingPx')
  if (!validPrecisionText(label) || !validPrecisionSpacing(spacingPx)) throw invalid()
  return { text: label, spacingPx }
}

function parsePrecisionAddress(value: unknown): ManagedExplorePrecisionAddress {
  const mappingSha256 = field(value, 'mappingSha256')
  return {
    versionId: text(field(value, 'versionId')),
    entrySha256: digest(field(value, 'entrySha256')),
    manifestSha256: digest(field(value, 'manifestSha256')),
    packageSha256: digest(field(value, 'packageSha256')),
    componentId: choice(field(value, 'componentId'), [precisionComponent]),
    mappingRevision: choice(field(value, 'mappingRevision'), ['finch-explanation-label.v1']),
    ...(mappingSha256 === undefined ? {} : { mappingSha256: digest(mappingSha256) }),
  }
}

function parsePrecisionSelection(value: unknown): ManagedExplorePrecisionSelection {
  return { base: parsePrecisionAddress(field(value, 'base')), before: parsePrecisionValues(field(value, 'before')) }
}

function parsePrecisionChange(value: unknown): ManagedExplorePrecisionChange {
  return {
    ...parsePrecisionSelection(value),
    after: parsePrecisionValues(field(value, 'after')),
    entrySha256: digest(field(value, 'entrySha256')),
  }
}

export function parsePrecisionSave(value: unknown): ManagedExplorePrecisionSave {
  if (field(value, 'confirmed') !== true) throw invalid()
  const patch = field(value, 'patch')
  return {
    patch: { base: parsePrecisionAddress(field(patch, 'base')), after: parsePrecisionValues(field(patch, 'after')) },
    previewEntrySha256: digest(field(value, 'previewEntrySha256')),
    confirmed: true,
  }
}

export const samePrecisionValues = (a: ManagedExplorePrecisionValues, b: ManagedExplorePrecisionValues) =>
  a.text === b.text && a.spacingPx === b.spacingPx

export const precisionBaseMatches = (address: ManagedExplorePrecisionAddress, version: ExploreVersion) =>
  address.versionId === version.id &&
  address.entrySha256 === version.entrySha256 &&
  address.manifestSha256 === version.manifestSha256

export const selectExplorePrecision = (
  scope: ExploreScope,
  sessionId: string,
  version: ExploreVersion,
  signal: AbortSignal,
) =>
  callApi(
    precisionPath(scope, sessionId, version.id),
    { method: 'GET', token: scope.token, signal, memberRead: true },
    (value) => {
      const selection = parsePrecisionSelection(value)
      if (!precisionBaseMatches(selection.base, version)) throw invalid()
      return selection
    },
  )

export async function previewExplorePrecision(
  scope: ExploreScope,
  sessionId: string,
  selection: ManagedExplorePrecisionSelection,
  after: ManagedExplorePrecisionValues,
  signal: AbortSignal,
): Promise<ManagedExplorePrecisionDraft> {
  const body: ManagedExplorePrecisionPatch = { base: selection.base, after }
  const draft = await callApi(
    `${precisionPath(scope, sessionId, selection.base.versionId)}/preview`,
    { token: scope.token, body, signal },
    (value) => {
      const change = parsePrecisionChange(value)
      if (
        JSON.stringify(change.base) !== JSON.stringify(selection.base) ||
        !samePrecisionValues(change.before, selection.before) ||
        !samePrecisionValues(change.after, after)
      )
        throw invalid()
      return { ...change, html: text(field(value, 'html')) }
    },
  )
  if ((await sha256Hex(utf8(draft.html))) !== draft.entrySha256) throw invalid()
  signal.throwIfAborted()
  return draft
}

export const saveExplorePrecision = (
  scope: ExploreScope,
  sessionId: string,
  key: string,
  body: ManagedExplorePrecisionSave,
) =>
  callApi(
    `${precisionPath(scope, sessionId, body.patch.base.versionId)}/save`,
    { token: scope.token, key, body },
    (value) => {
      const receipt: ManagedExplorePrecisionReceipt = {
        versionId: text(field(value, 'versionId')),
        parentVersionId: text(field(value, 'parentVersionId')),
        lineageRevision: 3,
        entrySha256: digest(field(value, 'entrySha256')),
        manifestSha256: digest(field(value, 'manifestSha256')),
        packageSha256: digest(field(value, 'packageSha256')),
        operationId: text(field(value, 'operationId')),
      }
      if (
        field(value, 'lineageRevision') !== 3 ||
        receipt.versionId === body.patch.base.versionId ||
        receipt.parentVersionId !== body.patch.base.versionId ||
        receipt.entrySha256 !== body.previewEntrySha256 ||
        receipt.operationId !== key
      )
        throw invalid()
      return receipt
    },
  )

// The retained source-package digest covers the whole manifest, including the optional A100 address member.
function canonicalPrecisionManifest(manifest: unknown): string {
  return JSON.stringify(manifest, (_key, value: unknown) =>
    value === null || typeof value !== 'object' || Array.isArray(value)
      ? value
      : Object.fromEntries(
          Object.keys(value)
            .toSorted()
            .map((key) => [key, field(value, key)]),
        ),
  )
}

export async function readExplorePrecisionChange(
  scope: ExploreScope,
  sessionId: string,
  version: ExploreVersion,
  parent: ExploreVersion,
  signal: AbortSignal,
) {
  const retained = await callApi(
    `${sessionPath(scope.projectId, sessionId)}/versions/${esc(version.id)}/source-package`,
    { method: 'GET', token: scope.token, signal, memberRead: true },
    (value) => {
      const manifest = field(value, 'manifest')
      if (field(manifest, 'format') !== 'sophia.prototype-source.precision.v1') return null
      const change = parsePrecisionChange(field(manifest, 'edit'))
      if (
        field(manifest, 'projectId') !== scope.projectId ||
        field(manifest, 'sessionId') !== sessionId ||
        field(manifest, 'versionId') !== version.id ||
        field(manifest, 'parentVersionId') !== parent.id ||
        field(manifest, 'directionId') !== version.directionId ||
        field(manifest, 'previewManifestSha256') !== version.manifestSha256 ||
        change.entrySha256 !== version.entrySha256 ||
        !precisionBaseMatches(change.base, parent)
      )
        throw invalid()
      return { manifest, change, packageSha256: digest(field(value, 'sha256')) }
    },
  )
  if (!retained) return null
  const { manifest, change, packageSha256 } = retained
  if ((await sha256Hex(utf8(canonicalPrecisionManifest(manifest)))) !== packageSha256) throw invalid()
  signal.throwIfAborted()
  return { ...change, packageSha256 }
}

type PrecisionQuestion = ManagedExplorePrecisionQuestionPreflight
type PrecisionQuestionAddress = Omit<ManagedExplorePrecisionQuestionPreflightRequest, 'resourceId'>

const precisionQuestionResourceReason = {
  active: 'viewer_private_runtime_unqualified',
  revoked: 'resource_revoked',
  needs_connection: 'resource_needs_connection',
} as const

function questionId(value: unknown): string {
  const id = text(value)
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(id)) throw invalid()
  return id
}

function questionRevision(value: unknown): string {
  const revision = text(value)
  if (!/^(0|[1-9][0-9]*)$/u.test(revision)) throw invalid()
  return revision
}

function questionTime(value: unknown): string {
  const at = text(value)
  if (!isDateTime(at)) throw invalid()
  return at
}

function readQuestionResource(value: unknown): PrecisionQuestion['resource'] {
  if (value === null) return null
  return {
    id: questionId(field(value, 'id')),
    revision: questionRevision(field(value, 'revision')),
    harness: choice(field(value, 'harness'), ['dsh', 'codex-native', 'claude-native']),
    state: choice(field(value, 'state'), ['active', 'revoked', 'needs_connection']),
    selection: choice(field(value, 'selection'), ['prototype_producer']),
  }
}

function readQuestionBehavior(value: unknown): PrecisionQuestion['context']['behavior'] {
  const rules = list(field(value, 'rules'), text)
  if (rules.length !== 3 || rules.some((rule) => !rule.trim())) throw invalid()
  return { sourceId: questionId(field(value, 'sourceId')), sha256: digest(field(value, 'sha256')), rules }
}

function readQuestionContext(value: unknown): PrecisionQuestion['context'] {
  const view = field(value, 'view')
  if (field(value, 'lineageRevision') !== 2) throw invalid()
  return {
    purpose: choice(field(value, 'purpose'), ['precision_question']),
    audience: choice(field(value, 'audience'), ['viewer_private']),
    viewerId: questionId(field(value, 'viewerId')),
    recipientId: questionId(field(value, 'recipientId')),
    projectId: questionId(field(value, 'projectId')),
    sessionId: questionId(field(value, 'sessionId')),
    memberRevision: questionRevision(field(value, 'memberRevision')),
    base: parsePrecisionAddress(field(value, 'base')),
    selectionRevision: questionId(field(value, 'selectionRevision')),
    stage: choice(field(value, 'stage'), ['retained']),
    lineageRevision: 2,
    view: {
      id: digest(field(view, 'id')),
      servedAt: questionTime(field(view, 'servedAt')),
      expiresAt: questionTime(field(view, 'expiresAt')),
    },
    behavior: readQuestionBehavior(field(value, 'behavior')),
  }
}

function questionContextMatches(
  context: PrecisionQuestion['context'],
  expected: PrecisionQuestionAddress & { actorId: string; projectId: string; sessionId: string },
) {
  return (
    context.viewerId === expected.actorId &&
    context.recipientId === expected.actorId &&
    context.projectId === expected.projectId &&
    context.sessionId === expected.sessionId &&
    context.view.id === expected.viewId &&
    context.selectionRevision === expected.selectionRevision &&
    JSON.stringify(context.base) === JSON.stringify(expected.base)
  )
}

export function readExplorePrecisionQuestion(
  scope: ExploreScope,
  sessionId: string,
  actorId: string,
  { base: address, viewId, selectionRevision }: PrecisionQuestionAddress,
  signal: AbortSignal,
): Promise<PrecisionQuestion> {
  const body = { base: address, viewId, selectionRevision }
  return callApi(
    `${precisionPath(scope, sessionId, address.versionId)}/question-preflight`,
    { token: scope.token, body, signal: AbortSignal.any([signal, AbortSignal.timeout(READ_TIMEOUT_MS)]) },
    (value) => {
      const state = choice(field(value, 'state'), ['held'])
      const observedAt = questionTime(field(value, 'observedAt'))
      const resource = readQuestionResource(field(value, 'resource'))
      const reason = resource ? precisionQuestionResourceReason[resource.state] : 'resource_not_found'
      const context = readQuestionContext(field(value, 'context'))
      const observedMs = Date.parse(observedAt)
      if (
        field(value, 'reason') !== reason ||
        !questionContextMatches(context, { ...body, actorId, projectId: scope.projectId, sessionId }) ||
        observedMs < Date.parse(context.view.servedAt) ||
        observedMs >= Date.parse(context.view.expiresAt)
      )
        throw invalid()
      return { state, reason, observedAt, resource, context }
    },
  )
}
