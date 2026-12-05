import type { WorkGitHubSourceReceipt } from '@sophia/contracts'
import { callApi } from './client.ts'

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

export interface WorkSourceExcerpt {
  github: WorkGitHubSourceReceipt
  excerpt: string
}

function matchesReceipt(value: unknown, receipt: WorkGitHubSourceReceipt): value is WorkGitHubSourceReceipt {
  return record(value) && Object.entries(receipt).every(([field, stored]) => value[field] === stored)
}

/** Reopen a saved answer's bounded source. The answer ID is the only locator supplied by Studio. */
export function readWorkSourceExcerpt(
  token: string,
  conversationId: string,
  answerId: string,
  receipt: WorkGitHubSourceReceipt,
  signal: AbortSignal,
) {
  return callApi(
    `/api/v1/conversations/${conversationId}/messages/${answerId}/source-excerpt`,
    { token, method: 'GET', protectedRead: true, signal },
    (value: unknown): WorkSourceExcerpt => {
      if (!record(value) || !matchesReceipt(value.github, receipt) || typeof value.excerpt !== 'string')
        throw new Error('The excerpt does not match the saved receipt')
      if (!value.excerpt.trim() || new TextEncoder().encode(value.excerpt).byteLength > 12_288)
        throw new Error('The source excerpt is missing or out of bounds')
      return { github: value.github, excerpt: value.excerpt }
    },
  )
}
