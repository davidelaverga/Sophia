import type { WorkGitHubSourceReceipt } from '@sophia/contracts'
import { parseWorkSourceExcerpt } from '@sophia/contracts/validate'
import { callApi } from './client.ts'

function matchesReceipt(github: WorkGitHubSourceReceipt, receipt: WorkGitHubSourceReceipt): boolean {
  return (
    github.provider === receipt.provider &&
    github.repositoryId === receipt.repositoryId &&
    github.commitSha === receipt.commitSha &&
    github.path === receipt.path &&
    github.startLine === receipt.startLine &&
    github.endLine === receipt.endLine &&
    github.fetchedAt === receipt.fetchedAt &&
    github.permalink === receipt.permalink &&
    github.connectionId === receipt.connectionId &&
    github.blobSha === receipt.blobSha &&
    github.httpStatus === receipt.httpStatus
  )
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
    (value: unknown) => {
      const { github, excerpt } = parseWorkSourceExcerpt(value)
      if (!matchesReceipt(github, receipt)) throw new Error('The excerpt does not match the saved receipt')
      if (!excerpt.trim() || new TextEncoder().encode(excerpt).byteLength > 12_288)
        throw new Error('The source excerpt is missing or out of bounds')
      return { github, excerpt }
    },
  )
}
