// The signed-in account's read refusals discard protected drafts even away from their editors.
// This account-lifecycle code can load before the signed-in Studio, without loading its API client.
import type { QueryClient, QueryState } from '@tanstack/react-query'
import { forgetExactTabDrafts } from './held-in-tab.ts'
import { forgetProjectPreviewFeedback } from './preview-feedback-draft.ts'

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

/** Definitive current project evidence is shared by persistent cleanup and open editors. */
export function projectDraftReadRefused(kind: unknown, state: QueryState<unknown, unknown> | undefined): boolean {
  if (!state || (kind !== 'membership' && kind !== 'snapshot')) return false
  return unauthorized(state.error) || (kind === 'membership' && state.status === 'success' && lostEditor(state.data))
}

export const PROJECT_DRAFT_FENCE = 'project-draft-read-fence'
type ProjectRead = 'membership' | 'snapshot'
type DraftRefusal = 'denied' | 'viewer'
type ProjectDraftRefusals = Partial<Record<ProjectRead, DraftRefusal>> & { refreshSnapshot?: 'needed' | 'reading' }

const projectDraftFenceKey = (projectId: string, viewer: string) => [PROJECT_DRAFT_FENCE, projectId, viewer]

export function projectDraftRefusal(client: QueryClient, projectId: string, viewer: string, kind: ProjectRead) {
  return client.getQueryData<ProjectDraftRefusals>(projectDraftFenceKey(projectId, viewer))?.[kind]
}

export function projectDraftsFenced(client: QueryClient, projectId: string, viewer: string): boolean {
  const refusals = client.getQueryData<ProjectDraftRefusals>(projectDraftFenceKey(projectId, viewer))
  return Boolean(refusals?.membership || refusals?.snapshot)
}

export function projectSnapshotNeedsFreshRead(client: QueryClient, projectId: string, viewer: string): boolean {
  const state = client.getQueryData<ProjectDraftRefusals>(projectDraftFenceKey(projectId, viewer))
  return state?.snapshot === 'denied' || state?.refreshSnapshot !== undefined
}

function verifiedEditor(data: unknown): boolean {
  return (
    typeof data === 'object' && data !== null && 'role' in data && (data.role === 'admin' || data.role === 'editor')
  )
}

function projectReadOutcome(
  kind: ProjectRead,
  state: QueryState<unknown, unknown>,
  event: 'error' | 'success',
): DraftRefusal | 'allowed' | null {
  if (event === 'error') return unauthorized(state.error) ? 'denied' : null
  if (state.status !== 'success') return null
  if (kind === 'snapshot') return 'allowed'
  if (lostEditor(state.data)) return 'viewer'
  return verifiedEditor(state.data) ? 'allowed' : null
}

function afterProjectRead(before: ProjectDraftRefusals, kind: ProjectRead, outcome: DraftRefusal | 'allowed') {
  const after = { ...before }
  if (outcome === 'allowed') delete after[kind]
  else after[kind] = outcome
  // A membership recovery restores the project door. The private projection needs a new signed snapshot too.
  if (kind === 'membership' && outcome === 'denied') after.refreshSnapshot = 'needed'
  if (kind === 'snapshot' && outcome === 'allowed' && after.refreshSnapshot === 'reading') delete after.refreshSnapshot
  return after
}

// A new network error can replace a denial in QueryState while the older authorized data stays cached.
function rememberProjectDraftAccess(
  client: QueryClient,
  queryKey: unknown,
  state: QueryState<unknown, unknown>,
  event: 'error' | 'success',
): void {
  if (!Array.isArray(queryKey)) return
  const kind: unknown = queryKey[0]
  const projectId: unknown = queryKey[1]
  const viewer: unknown = queryKey[2]
  if ((kind !== 'membership' && kind !== 'snapshot') || typeof projectId !== 'string' || typeof viewer !== 'string')
    return
  const outcome = projectReadOutcome(kind, state, event)
  if (outcome === null) return

  const key = projectDraftFenceKey(projectId, viewer)
  const before = client.getQueryData<ProjectDraftRefusals>(key) ?? {}
  const after = afterProjectRead(before, kind, outcome)
  if (before[kind] === after[kind] && before.refreshSnapshot === after.refreshSnapshot) return
  if (Object.keys(after).length === 0) client.removeQueries({ queryKey: key, exact: true })
  else {
    client.setQueryDefaults(key, { gcTime: Infinity, staleTime: Infinity })
    client.setQueryData(key, after)
  }
}

function noteSnapshotReadStart(client: QueryClient, queryKey: unknown) {
  if (!Array.isArray(queryKey)) return
  const kind: unknown = queryKey[0]
  const projectId: unknown = queryKey[1]
  const viewer: unknown = queryKey[2]
  if (kind !== 'snapshot' || typeof projectId !== 'string' || typeof viewer !== 'string') return
  const key = projectDraftFenceKey(projectId, viewer)
  const before = client.getQueryData<ProjectDraftRefusals>(key)
  if (before?.refreshSnapshot === 'needed') {
    client.setQueryData<ProjectDraftRefusals>(key, { ...before, refreshSnapshot: 'reading' })
  }
}

function refusedTarget(key: unknown, state: QueryState<unknown, unknown>) {
  if (!Array.isArray(key)) return null
  const kind: unknown = key[0]
  const id: unknown = key[1]
  if (typeof id !== 'string') return null
  if (kind === 'report-fence' && reportRefused(state.data)) return { artifactId: id }
  if (projectDraftReadRefused(kind, state)) return { projectId: id }
  return null
}

export function watchRevisionAccess(client: QueryClient, account: string | null): () => void {
  if (!account) return () => undefined
  return client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated') return
    const action = event.action
    if (action.type === 'fetch') noteSnapshotReadStart(client, event.query.queryKey)
    if (action.type === 'error' || (action.type === 'success' && !action.manual))
      rememberProjectDraftAccess(client, event.query.queryKey, event.query.state, action.type)
    const gone = refusedTarget(event.query.queryKey, event.query.state)
    if (!gone) return
    const matches = (scope: readonly unknown[]) =>
      gone.projectId !== undefined ? gone.projectId === scope[0] : gone.artifactId === scope[2]
    forgetExactTabDrafts(account, REVISION_PART, matches)
    if (gone.projectId !== undefined) forgetProjectPreviewFeedback(account, gone.projectId)
    client.removeQueries({
      predicate: ({ queryKey }: { queryKey: readonly unknown[] }) =>
        queryKey[0] === REVISION_PART && matches(queryKey.slice(1)),
    })
  })
}
