import type { LocalWorkResearchStart } from '@sophia/contracts'
import { parseLocalWorkResearchReceipt } from '@sophia/contracts/validate'
import { apiUrl } from './base.ts'
import { ApiError, callApi, inTime } from './client.ts'
import { pilotUuid } from './creative-flow-pilot.ts'
import { READ_TIMEOUT_MS } from './timeouts.ts'

interface Scope {
  projectId: string
  conversationId: string
  me: string
  token: string
  funded: boolean
}

export class FundedResearchRecoveryUnavailable extends ApiError {
  constructor(error: ApiError) {
    super(error.status, error.code, 'The original Research receipt couldn’t be confirmed.', 'same_admission_key')
  }
}

function cannotConfirmResearchReceipt(error: ApiError): boolean {
  if ([401, 403, 404].includes(error.status)) return true
  if (error.status === 422) return error.code === 'not_found'
  // The qualified route can withhold an existing receipt while its executor or approval is unavailable.
  return error.status === 503 && (error.code === 'native_capability_unavailable' || error.code === 'unavailable')
}

interface ResearchAttempt {
  recovery?: boolean
}

export function startWorkResearch(
  scope: Scope,
  key: string,
  request: LocalWorkResearchStart,
  { recovery }: ResearchAttempt = {},
) {
  const { projectId, conversationId, me, token, funded } = scope
  const path = `/api/v1/conversations/${encodeURIComponent(conversationId)}/research` as const
  return callApi(
    funded ? `${path}/qualified` : path,
    // Each qualified submit or explicit recovery gets one POST, even if the bearer can be renewed.
    { token, key, body: request, ...(funded && { mayRenew: () => false }) },
    (value) => {
      const receipt = parseLocalWorkResearchReceipt(value)
      const { message, scope: saved, task } = receipt
      if (
        task.kind !== 'research' ||
        task.projectId !== projectId ||
        saved.conversationId !== conversationId ||
        saved.briefDecisionId !== request.briefDecisionId ||
        message.author !== 'member' ||
        message.actorId !== me ||
        message.text !== request.question ||
        message.withdrawn !== null
      )
        throw new Error('Research receipt does not match the saved Work request')
      return receipt
    },
  ).catch((error: unknown) => {
    if (funded && recovery && error instanceof ApiError && cannotConfirmResearchReceipt(error))
      throw new FundedResearchRecoveryUnavailable(error)
    throw error
  })
}

/** Read the signed reference for the held request. This route returns no original delivery bytes. */
export async function readWorkResearchReceipt(
  token: string,
  conversationId: string,
  briefDecisionId: string,
  key: string,
): Promise<{ attemptId: string; taskId: string } | null> {
  if (!pilotUuid(conversationId) || !pilotUuid(briefDecisionId) || !pilotUuid(key)) return null
  const path =
    `/api/v1/conversations/${conversationId}/research/qualified/receipt?briefDecisionId=${briefDecisionId}` as const
  return inTime(READ_TIMEOUT_MS, async (signal) => {
    const response = await fetch(apiUrl(path), {
      method: 'GET',
      headers: { authorization: `Bearer ${token}`, 'idempotency-key': key },
      cache: 'no-store',
      redirect: 'error',
      signal,
    })
    const cache = response.headers
      .get('cache-control')
      ?.toLowerCase()
      .split(',')
      .map((part) => part.trim())
    if (response.status !== 200 || !cache?.includes('private') || !cache.includes('no-store')) {
      void response.body?.cancel().catch(() => undefined)
      return null
    }
    const value: unknown = await response.json()
    signal.throwIfAborted()
    return receiptReference(value)
  })
}

function receiptReference(value: unknown) {
  if (
    !value ||
    typeof value !== 'object' ||
    Object.keys(value).length !== 2 ||
    !('attemptId' in value) ||
    !('taskId' in value) ||
    !pilotUuid(value.attemptId) ||
    !pilotUuid(value.taskId)
  )
    return null
  return { attemptId: value.attemptId, taskId: value.taskId }
}
