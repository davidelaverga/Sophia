import type { LocalWorkResearchStart } from '@sophia/contracts'
import { parseLocalWorkResearchReceipt } from '@sophia/contracts/validate'
import { callApi } from './client.ts'

interface Scope {
  projectId: string
  conversationId: string
  me: string
  token: string
  funded: boolean
}

export function startWorkResearch(
  scope: Scope,
  key: string,
  request: LocalWorkResearchStart,
  mayRenew?: () => boolean,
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
  )
}
