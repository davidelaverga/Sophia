import type { KnowledgePassage, WorkGitHubSourceReceipt } from '@sophia/contracts'
import { callApi } from './client.ts'

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(value)

/** Restoring the exact request from the tab must never downgrade it into a record-only send. */
export function readKnowledgePassage(value: unknown): KnowledgePassage | null {
  if (!record(value) || value.version !== 1 || !uuid(value.artifactId) || !uuid(value.artifactVersionId)) return null
  const at = value.locator
  if (!record(at) || !index(at.block, 0, 9999) || !index(at.word, 0, 99999) || !index(at.count, 1, 60)) return null
  return {
    version: 1,
    artifactId: value.artifactId,
    artifactVersionId: value.artifactVersionId,
    locator: { block: at.block, word: at.word, count: at.count },
  }
}

const index = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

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
