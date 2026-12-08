// A native task's own detail read and this person's own refusal of it (R-native-task-own-absence), kept apart from any
// report's: each task GET is stamped when set out; its own 401/403/not_found is kept, as it settles, in the account's
// query cache that ran it, for that project and task; so is the newest allowed read. The tab keeps the refusal across
// reloads, scoped to this account. While refused since, the task's
// detail (its private question, allowance, outputs, progress) is withheld; a task GET set out since and allowed
// restores it. A report read never lifts it, and it never marks a report.
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ownReportRefusal } from './report-read.ts'

const PREVIOUS_PAGE = 1
const page = crypto.randomUUID()
let order = PREVIOUS_PAGE
const taskOrder = (): number => ++order

export interface TaskScope {
  account: string
  projectId: string
  taskId: string
}

export const projectTaskFenceKey = (account: string, projectId: string) => ['task-fence', account, projectId]
export const taskFenceKey = ({ account, projectId, taskId }: TaskScope) => [
  ...projectTaskFenceKey(account, projectId),
  taskId,
]

export interface TaskFence {
  refusedAt: number
  allowedFrom: number
}

const NONE: TaskFence = { refusedAt: 0, allowedFrom: 0 }

export interface TaskOwner extends TaskScope {
  client: QueryClient
}

const storageKey = ({ account, projectId, taskId }: TaskScope) =>
  `sophia.native-task.refusal.v1:${JSON.stringify([account, projectId, taskId])}`

function rememberedFence(scope: TaskScope): TaskFence {
  try {
    const stored = sessionStorage.getItem(storageKey(scope))
    if (stored === null) return NONE
    const [writer, refused, allowed] = stored.split(':')
    const fence = { refusedAt: Number(refused) || 0, allowedFrom: Number(allowed) || 0 }
    if (writer === page) return fence
    // Ordering within a document is retained, but a reload only carries an unresolved refusal.
    return taskFenced(fence) ? { refusedAt: PREVIOUS_PAGE, allowedFrom: 0 } : NONE
  } catch {
    return NONE
  }
}

function rememberFence(scope: TaskScope, fence: TaskFence) {
  try {
    sessionStorage.setItem(storageKey(scope), `${page}:${fence.refusedAt}:${fence.allowedFrom}`)
  } catch {
    // The in-memory task fence still applies.
  }
}

export function taskAuthority(owner: TaskOwner): TaskFence {
  const cached = owner.client.getQueryData<TaskFence>(taskFenceKey(owner)) ?? NONE
  const remembered = rememberedFence(owner)
  return {
    refusedAt: Math.max(cached.refusedAt, remembered.refusedAt),
    allowedFrom: Math.max(cached.allowedFrom, remembered.allowedFrom),
  }
}

function keep(owner: TaskOwner, next: (was: TaskFence) => TaskFence): void {
  const key = taskFenceKey(owner)
  const was = taskAuthority(owner)
  const fence = next(was)
  if (fence.refusedAt) rememberFence(owner, fence)
  owner.client.setQueryDefaults(key, { gcTime: Infinity, staleTime: Infinity })
  owner.client.setQueryData(key, fence)
}

/** One task GET, stamped and settled: its own refusal (the same 401/403/not_found test as a report's) is the task's. */
export async function ownedTaskRead<T>(owner: TaskOwner, read: () => Promise<T>): Promise<T> {
  return (await stampedTaskRead(owner, read)).value
}

/** Consumers of derived task data can prove that this particular result still has the task's authorization. */
export async function stampedTaskRead<T>(owner: TaskOwner, read: () => Promise<T>) {
  const readFrom = taskOrder()
  try {
    const value = await read()
    keep(owner, (was) => ({ ...was, allowedFrom: Math.max(was.allowedFrom, readFrom) }))
    return { value, readFrom }
  } catch (error) {
    if (ownReportRefusal(error)) keep(owner, (was) => ({ ...was, refusedAt: taskOrder() }))
    throw error
  }
}

/** A task GET's query function, in the query's own client (its account). */
export const taskRead =
  <T>(scope: TaskScope, read: () => Promise<T>) =>
  ({ client }: { client: QueryClient }): Promise<T> =>
    ownedTaskRead({ client, ...scope }, read)

export const taskFenced = (fence: TaskFence): boolean => fence.refusedAt > fence.allowedFrom

/** A checked result remains current only if it is the latest allowed read and began after any refusal. */
export const currentTaskRead = (fence: TaskFence, readFrom: number): boolean =>
  fence.allowedFrom === readFrom && fence.refusedAt < readFrom

/** Only settled native fence updates can change this account's projection. */
export function subscribeTaskFences(client: QueryClient, account: string, projectId: string, changed: () => void) {
  return client.getQueryCache().subscribe(({ query, type }) => {
    const key: unknown = query.queryKey
    if (type !== 'updated' || !Array.isArray(key)) return
    if (key[0] === 'task-fence' && key[1] === account && key[2] === projectId) changed()
  })
}

/** Whether this task is refused to this person since its newest allowed read. Only read here. */
export function useTaskFence(scope: TaskScope): boolean {
  const client = useQueryClient()
  const { account, projectId } = scope
  // Read the shared fence directly so a refusal withholds the task in the same render pass.
  return useSyncExternalStore(
    useCallback(
      (changed: () => void) => subscribeTaskFences(client, account, projectId, changed),
      [client, account, projectId],
    ),
    () => taskFenced(taskAuthority({ client, ...scope })),
  )
}

export function useTaskAuthority(scope: TaskScope): TaskFence {
  const client = useQueryClient()
  const { account, projectId } = scope
  const snapshot = useSyncExternalStore(
    useCallback(
      (changed: () => void) => subscribeTaskFences(client, account, projectId, changed),
      [client, account, projectId],
    ),
    () => {
      const { refusedAt, allowedFrom } = taskAuthority({ client, ...scope })
      return `${refusedAt}:${allowedFrom}`
    },
  )
  return useMemo(() => {
    const [refusedAt = 0, allowedFrom = 0] = snapshot.split(':').map(Number)
    return { refusedAt, allowedFrom }
  }, [snapshot])
}

/** Every reader’s query of this task (any native-task key variant, the origin’s included), in this cache. */
export const taskQueryOf =
  (projectId: string, taskId: string) =>
  (q: { queryKey: readonly unknown[] }): boolean =>
    (q.queryKey[0] === 'native-task' || q.queryKey[0] === 'native-task-origin') &&
    q.queryKey[1] === projectId &&
    q.queryKey[2] === taskId
