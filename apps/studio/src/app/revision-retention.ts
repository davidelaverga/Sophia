// The signed-in account's read refusals discard that scope's revision drafts even away from the reader.
// This account-lifecycle code can load before the signed-in Studio, without loading its API client.
import type { QueryClient, QueryState } from '@tanstack/react-query'
import { forgetExactTabDrafts } from './held-in-tab.ts'

export const REVISION_PART = 'report-revision'

function unauthorized(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'status' in error && (error.status === 401 || error.status === 403)
  )
}

function reportRefused(data: unknown): boolean {
  return (
    typeof data === 'object' &&
    data !== null &&
    'refusedAt' in data &&
    'allowedFrom' in data &&
    typeof data.refusedAt === 'number' &&
    typeof data.allowedFrom === 'number' &&
    data.refusedAt > data.allowedFrom
  )
}

function lostEditor(data: unknown): boolean {
  return typeof data === 'object' && data !== null && 'role' in data && data.role === 'viewer'
}

function refusedTarget(key: unknown, state: QueryState<unknown, unknown>) {
  if (!Array.isArray(key)) return null
  const kind: unknown = key[0]
  const id: unknown = key[1]
  if (typeof id !== 'string') return null
  if (kind === 'report-fence' && reportRefused(state.data)) return { artifactId: id }
  if (kind === 'membership' && state.status === 'success' && lostEditor(state.data)) return { projectId: id }
  if ((kind === 'membership' || kind === 'snapshot') && unauthorized(state.error)) return { projectId: id }
  return null
}

export function watchRevisionAccess(client: QueryClient, account: string | null): () => void {
  if (!account) return () => undefined
  return client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated') return
    const gone = refusedTarget(event.query.queryKey, event.query.state)
    if (!gone) return
    const matches = (scope: readonly unknown[]) =>
      gone.projectId !== undefined ? gone.projectId === scope[0] : gone.artifactId === scope[2]
    forgetExactTabDrafts(account, REVISION_PART, matches)
    client.removeQueries({
      predicate: ({ queryKey }: { queryKey: readonly unknown[] }) =>
        queryKey[0] === REVISION_PART && matches(queryKey.slice(1)),
    })
  })
}
