import type {
  NativeInteractiveProgress,
  NativeInteractiveRevisionPreflight,
  NativeInteractiveRevisionPreflightRequest,
  NativeInteractiveRevisionQuote,
  NativeInteractiveRevisionQuoteRequest,
  NativeInteractiveRevisionReceipt,
  NativeInteractiveRevisionStartRequest,
} from '@sophia/contracts'
import { parseManagedExploreFeedback } from '@sophia/contracts/validate'
import { callApi } from './client.ts'
import { exactly, list, oneOf, problemsOf, record, text, whole, type Check } from './shape.ts'

export interface RevisionScope {
  projectId: string
  sessionId: string
  versionId: string
  token: string
}

const matching = (max: number, pattern: RegExp) => text(max, { ok: (s) => pattern.test(s), says: String(pattern) })
const uuid = matching(36, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u)
const sha = matching(64, /^[0-9a-f]{64}$/u)
const digest = matching(71, /^sha256:[0-9a-f]{64}$/u)
const cap = matching(13, /^(?!0\.000000$)[0-9]{1,6}\.[0-9]{6}$/u)
const revision: Check = (value, at, problems) => {
  whole(1)(value, at, problems)
  if (!Number.isSafeInteger(value)) problems.push(`${at}: a safe integer`)
}

const identity = { missionRevision: revision, decisionId: uuid, decisionRevision: revision }
const source = { sourceId: uuid, sha256: sha }
const rendition = { entrySha256: sha, manifestSha256: sha }
const parent = { artifactId: uuid, sessionId: uuid, runId: uuid, versionId: uuid, directionId: uuid, ...rendition }
const file = record({
  ...source,
  path: oneOf(['source.html', 'source.json', 'index.html', 'behavior-contract.json', 'test-vectors.json']),
  mime: oneOf(['text/html', 'application/json']),
  bytes: whole(1),
})
const feedback: Check = (value, at, problems) => {
  try {
    parseManagedExploreFeedback(structuredClone(value))
  } catch {
    problems.push(`${at}: a feedback receipt`)
  }
}

const preflight = record({
  state: exactly('target_ready'),
  bindingSha256: sha,
  admission: record({ state: exactly('unavailable'), reason: exactly('child_execution_authority_unavailable') }),
  binding: record({
    projectId: uuid,
    actorId: uuid,
    lineageRevision: revision,
    brief: record({ ...identity, ...source, sourceDigest: sha, sources: list(record(source), 8, { min: 1 }) }),
    briefSourceReleases: list(record({ releaseId: uuid, ...source }), 8, { min: 1 }),
    parent: record({
      ...parent,
      packageSha256: sha,
      files: record({ source: file, export: file, behavior: file, vectors: file }),
    }),
    feedback,
    feedbackBodySha256: sha,
  }),
})

const terms = {
  bindingSha256: sha,
  termsId: sha,
  resource: record({
    grantId: uuid,
    resourceId: uuid,
    resourceRevision: revision,
    runtimeUnitId: text(160),
    label: text(300),
    roleId: exactly('sophia-native-interactive-revision-v1'),
    routeId: exactly('native-interactive-revision-v1'),
    provider: text(63),
    model: text(128),
    payerLabel: text(100),
    capUsd: cap,
    currency: exactly('USD'),
    egress: exactly('model-only-v1'),
    routeDigest: digest,
    toolDigest: exactly('sha256:fd19ee45d75dffee692c71a41f1e2313dd1b8312e92cea2b8e41009a5ae89371'),
    egressDigest: digest,
    sandboxDigest: digest,
  }),
}
const quoted = record({ state: exactly('ready'), ...terms })
const unavailable = record({ state: exactly('unavailable') })
const receipt = record({
  ...terms,
  id: uuid,
  projectId: uuid,
  actorId: uuid,
  taskId: uuid,
  goalId: uuid,
  attemptId: uuid,
  stage: exactly('admitted'),
  sessionId: uuid,
  parentVersionId: uuid,
  directionId: uuid,
})
const confirmation = record({
  ...identity,
  ...rendition,
  expectedLineageRevision: revision,
  feedbackId: uuid,
  bindingSha256: sha,
  grantId: uuid,
  termsId: sha,
})

type ReadyQuote = Extract<NativeInteractiveRevisionQuote, { state: 'ready' }>
export const isRevisionQuote = (value: unknown): value is ReadyQuote => !problemsOf(quoted, value).length
export const isRevisionStart = (value: unknown): value is NativeInteractiveRevisionStartRequest =>
  !problemsOf(confirmation, value).length
const isPreflight = (value: unknown): value is NativeInteractiveRevisionPreflight =>
  !problemsOf(preflight, value).length
const isReceipt = (value: unknown): value is NativeInteractiveRevisionReceipt => !problemsOf(receipt, value).length
const isUnavailable = (value: unknown): value is { state: 'unavailable' } => !problemsOf(unavailable, value).length

const coreProgress = {
  runId: uuid,
  taskId: uuid,
  goalId: uuid,
  attemptId: uuid,
  revision,
  stage: oneOf(['queued', 'running', 'stopping', 'stopped', 'outcome_unknown', 'ended_without_result', 'draft_ready']),
}
const result = record({
  sessionId: uuid,
  versionId: uuid,
  directionId: uuid,
  ...rendition,
  packageSha256: sha,
  parentVersionId: uuid,
  lineageRevision: (v, at, problems) => {
    if (v !== 2) problems.push(`${at}: B2 lineage`)
  },
})
const progress: Check = (value, at, problems) => {
  const fields: Record<string, Check> = { ...coreProgress }
  if (typeof value === 'object' && value !== null) {
    if ('result' in value || ('stage' in value && value.stage === 'draft_ready')) fields.result = result
    if ('reason' in value)
      fields.reason = oneOf(['completed_without_result', 'runtime_ended', 'authority_lost', 'result_unavailable'])
    if ('accounting' in value)
      fields.accounting = record({
        state: oneOf(['no_unverified_usage', 'unverified']),
        heldUsd: matching(13, /^[0-9]{1,6}\.[0-9]{6}$/u),
      })
  }
  record(fields)(value, at, problems)
}
const isProgress = (value: unknown): value is NativeInteractiveProgress => !problemsOf(progress, value).length

function parse<T>(matches: (value: unknown) => value is T) {
  return (value: unknown): T => {
    if (matches(value)) return value
    throw new Error('Invalid interactive revision response')
  }
}

const versionPath = ({ projectId, sessionId, versionId }: RevisionScope) =>
  `/api/v1/projects/${projectId}/explore/sessions/${sessionId}/versions/${versionId}` as const

export const preflightRevision = (
  scope: RevisionScope,
  body: NativeInteractiveRevisionPreflightRequest,
  signal: AbortSignal,
) => callApi(`${versionPath(scope)}/revision-preflight`, { token: scope.token, body, signal }, parse(isPreflight))

export const quoteRevision = (scope: RevisionScope, body: NativeInteractiveRevisionQuoteRequest, signal: AbortSignal) =>
  callApi(
    `${versionPath(scope)}/revision-quote`,
    { token: scope.token, body, signal },
    parse((value): value is NativeInteractiveRevisionQuote => isRevisionQuote(value) || isUnavailable(value)),
  )

export const startRevision = (scope: RevisionScope, key: string, body: NativeInteractiveRevisionStartRequest) =>
  callApi(`${versionPath(scope)}/revisions`, { token: scope.token, key, body }, parse(isReceipt))

export const readRevisionProgress = ({ projectId, token }: RevisionScope, id: string, signal: AbortSignal) =>
  callApi(
    `/api/v1/projects/${projectId}/native-interactive-runs/${id}/progress`,
    { method: 'GET', memberRead: true, token, signal },
    parse(isProgress),
  )
