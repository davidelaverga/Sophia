import type { LocalWorkResearchStart } from '@sophia/contracts'
import { parseLocalWorkResearchReceipt } from '@sophia/contracts/validate'
import { ApiError, callApi } from './client.ts'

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
  mayRenew?: () => boolean
}

export function startWorkResearch(
  scope: Scope,
  key: string,
  request: LocalWorkResearchStart,
  { recovery, mayRenew }: ResearchAttempt = {},
) {
  const { projectId, conversationId, me, token, funded } = scope
  const path = `/api/v1/conversations/${encodeURIComponent(conversationId)}/research` as const
  return callApi(
    funded ? `${path}/qualified` : path,
    { token, key, body: request, ...(mayRenew && { mayRenew }) },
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
