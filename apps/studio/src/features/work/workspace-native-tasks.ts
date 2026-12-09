import type { NativeTask } from '@sophia/contracts'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useSyncExternalStore } from 'react'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import {
  projectTaskFenceKey,
  subscribeTaskFences,
  taskAuthority,
  taskFenced,
  type TaskFence,
} from '../artifacts/task-detail-read.ts'
import { nativeRow, type WorkspaceRow } from './planning/workspace-rows.ts'

export function useWorkspaceNativeTasks(
  projectId: string,
  identity: Identity,
  viewerKnown: boolean,
  work: readonly NativeTask[] = [],
) {
  const client = useQueryClient()
  const account = accountOf(identity)
  useSyncExternalStore(
    useCallback(
      (changed: () => void) => subscribeTaskFences(client, account, projectId, changed),
      [client, account, projectId],
    ),
    () =>
      JSON.stringify(
        client
          .getQueriesData<TaskFence>({ queryKey: projectTaskFenceKey(account, projectId) })
          .flatMap(([key, fence]) => (fence?.refusedAt ? [[key[3], fence.refusedAt, taskFenced(fence)]] : [])),
      ),
  )
  const fence = (taskId: string) => taskAuthority({ client, account, projectId, taskId })
  const native = {
    refused: (taskId: string) => taskFenced(fence(taskId)),
    epoch: (taskId: string) => fence(taskId).refusedAt,
  }
  const unavailable: string[] = []
  const nativeRows: WorkspaceRow[] = []
  for (const task of viewerKnown ? work : []) {
    if (native.refused(task.id)) unavailable.push(task.id)
    else nativeRows.push(nativeRow(task))
  }
  return { native, unavailable, nativeRows }
}
