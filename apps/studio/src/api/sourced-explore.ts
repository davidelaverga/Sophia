import { parseSourcedExplorePair } from '@sophia/contracts/validate'
import { callApi } from './client.ts'
import type { ExploreScope } from './managed-explore.ts'

export function readSourcedPair({ projectId, token }: ExploreScope, sessionId: string, signal: AbortSignal) {
  const project = encodeURIComponent(projectId)
  const session = encodeURIComponent(sessionId)
  return callApi(
    `/api/v1/projects/${project}/explore/sessions/${session}/sourced-pair`,
    { token, method: 'GET', memberRead: true, signal },
    (value) => {
      const pair = parseSourcedExplorePair(value)
      const ids = new Set(pair.directions.map(({ id }) => id))
      if (
        pair.projectId !== projectId ||
        pair.sessionId !== sessionId ||
        ids.size !== 2 ||
        (pair.selectedDirectionId !== null && !ids.has(pair.selectedDirectionId))
      )
        throw new Error('Sourced Explore response does not match this session')
      return pair
    },
  )
}
