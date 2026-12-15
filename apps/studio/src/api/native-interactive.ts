import type { NativeInteractivePreflight, NativeInteractiveReceipt, Operations } from '@sophia/contracts'
import { parseSourcedExploreEligibility } from '@sophia/contracts/validate'
import { callApi } from './client.ts'
import { exactly, list, problemsOf, record, text, whole, type Check } from './shape.ts'

interface Scope {
  projectId: string
  token: string
}

export type InteractiveQuote = Extract<NativeInteractivePreflight, { state: 'ready' }>

const matching = (max: number, pattern: RegExp) => text(max, { ok: (s) => pattern.test(s), says: String(pattern) })
const uuid = matching(36, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u)
const sha = matching(64, /^[0-9a-f]{64}$/u)
const digest = matching(71, /^sha256:[0-9a-f]{64}$/u)
const revision: Check = (value, at, problems) => {
  whole(1)(value, at, problems)
  if (!Number.isSafeInteger(value)) problems.push(`${at}: a safe integer`)
}
const named = (max: number) => matching(max, /\S/u)
const cap = matching(13, /^(?!0\.000000$)[0-9]{1,6}\.[0-9]{6}$/u)

// A88's public browser responses are not in the generated browser validator set.
const quoteFields = {
  brief: record({
    missionRevision: revision,
    decisionId: uuid,
    decisionRevision: revision,
    sourceId: uuid,
    sha256: sha,
    sources: list(record({ sourceId: uuid, sha256: sha }), 8, { min: 1 }),
    sourceDigest: sha,
  }),
  resource: record({
    grantId: uuid,
    resourceId: uuid,
    resourceRevision: revision,
    runtimeUnitId: named(160),
    label: named(300),
    routeId: exactly('native-interactive-v1'),
    payerLabel: named(100),
    capUsd: cap,
    currency: exactly('USD'),
    egress: exactly('model-only-v1'),
    routeDigest: digest,
    toolDigest: digest,
    egressDigest: digest,
    sandboxDigest: digest,
  }),
  termsId: sha,
}
const ready = record({ state: exactly('ready'), ...quoteFields })
const unavailable = record({ state: exactly('unavailable') })
const admitted = record({
  id: uuid,
  projectId: uuid,
  actorId: uuid,
  taskId: uuid,
  goalId: uuid,
  attemptId: uuid,
  stage: exactly('admitted'),
  ...quoteFields,
})

export const isInteractiveQuote = (value: unknown): value is InteractiveQuote => !problemsOf(ready, value).length
const isUnavailable = (value: unknown): value is { state: 'unavailable' } => !problemsOf(unavailable, value).length
const isReceipt = (value: unknown): value is NativeInteractiveReceipt => !problemsOf(admitted, value).length

export function parseInteractivePreflight(value: unknown): NativeInteractivePreflight {
  if (isInteractiveQuote(value) || isUnavailable(value)) return value
  throw new Error('Invalid interactive preflight')
}

export function parseInteractiveReceipt(value: unknown): NativeInteractiveReceipt {
  if (isReceipt(value)) return value
  throw new Error('Invalid interactive receipt')
}

const path = (projectId: string) => `/api/v1/projects/${projectId}/native-interactive-runs` as const

export const readInteractiveTerms = ({ projectId, token }: Scope, signal: AbortSignal) =>
  callApi(`${path(projectId)}/preflight`, { method: 'GET', memberRead: true, token, signal }, parseInteractivePreflight)

export const startInteractive = (
  { projectId, token }: Scope,
  key: string,
  body: Operations['startNativeInteractive']['request'],
) => callApi(path(projectId), { token, key, body }, parseInteractiveReceipt)

export const readSourcedEligibility = (
  { projectId, token }: Scope,
  body: Operations['readSourcedExploreEligibility']['request'],
  signal: AbortSignal,
) => callApi(`${path(projectId)}/sourced-eligibility`, { token, body, signal }, parseSourcedExploreEligibility)

export const readInteractiveReceipt = ({ projectId, token }: Scope, id: string, signal: AbortSignal) =>
  callApi(`${path(projectId)}/${id}`, { method: 'GET', memberRead: true, token, signal }, parseInteractiveReceipt)
