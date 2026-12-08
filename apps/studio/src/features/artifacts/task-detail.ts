// A native task's detail as one reader reads it (its own task GET, task-detail-read.ts): withheld while the task is
// refused to this person, whoever saw the refusal. Each reader keeps its own query key; the fence is the task's.
import { useQuery } from '@tanstack/react-query'
import type { NativeTask, NativeTaskDetail } from '@sophia/contracts'
import { getNativeTask } from '../../api/conversation.ts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { taskRead, useTaskFence } from './task-detail-read.ts'

const taskScope = (projectId: string, taskId: string, identity: Identity) => ({
  account: accountOf(identity),
  projectId,
  taskId,
})

export const nativeTaskRead = (projectId: string, taskId: string, identity: Identity) =>
  taskRead(taskScope(projectId, taskId, identity), () => getNativeTask(identity.token, projectId, taskId))

export const useNativeTaskFence = (projectId: string, taskId: string, identity: Identity) =>
  useTaskFence(taskScope(projectId, taskId, identity))

/** A workspace reader recovering from refusal must not reuse a pre-refusal result. */
export function nativeTaskDetailKey(projectId: string, task: NativeTask, viewer: string, readEpoch = 0) {
  const phase = task.kind === 'draft_brief' ? [] : [task.phase]
  return ['native-task', projectId, task.id, ...phase, task.resultSourceId, viewer, ...(readEpoch ? [readEpoch] : [])]
}

export interface OwnedTaskDetailRead {
  queryKey: readonly unknown[]
  projectId: string
  taskId: string | undefined
  identity: Identity
  enabled?: boolean
  refetchInterval?: number | false
  staleTime?: number
  retry?: number
}

export function useOwnedTaskDetail(read: OwnedTaskDetailRead) {
  const { projectId, taskId, identity } = read
  const id = taskId ?? ''
  const refused = useNativeTaskFence(projectId, id, identity)
  const query = useQuery({
    queryKey: read.queryKey,
    queryFn: nativeTaskRead(projectId, id, identity),
    enabled: (read.enabled ?? true) && taskId !== undefined,
    refetchInterval: read.refetchInterval ?? false,
    ...(read.staleTime === undefined ? {} : { staleTime: read.staleTime }),
    ...(read.retry === undefined ? {} : { retry: read.retry }),
    select: (detail: NativeTaskDetail) => (refused ? undefined : detail),
  })
  return { query, detail: query.data, refused: refused && taskId !== undefined }
}
