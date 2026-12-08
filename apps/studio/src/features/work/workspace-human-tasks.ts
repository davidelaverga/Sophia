import { skipToken, useInfiniteQuery, useQuery, useQueryClient, type RefetchOptions } from '@tanstack/react-query'
import { useCallback } from 'react'
import { getProjectTask, listProjectTasks } from '../../api/tasks.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { TASKS } from '../../app/tasks.ts'
import { shownTaskReads, taskPages, taskRead, useTasksRefused } from '../artifacts/task-read.ts'
import { useFeedRefetch } from '../artifacts/useFeedRefetch.ts'
import { onePerTask, workspaceTaskKey } from '../artifacts/task-cache.ts'
import { closedDoor } from '../studio/project-door.ts'

function useProjectPages(projectId: string, identity: Identity, cursor: string | undefined) {
  const read = useInfiniteQuery({
    queryKey: ['tasks', 'project', projectId, identity.name],
    queryFn: taskPages<Awaited<ReturnType<typeof listProjectTasks>>>(projectId, 'project', (after, signal) =>
      listProjectTasks(identity.token, projectId, after, signal),
    ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
    enabled: TASKS,
    retry: 1,
  })
  useFeedRefetch(TASKS ? cursor : undefined, read)
  const refusedAt = useTasksRefused(projectId, 'project')
  const refused = read.isError && closedDoor(read.error)
  const pages = shownTaskReads(read.data?.pages, refused, refusedAt)
  return { read, pages, refused, refusedAt }
}

function useSingleTask(
  projectId: string,
  identity: Identity,
  cursor: string | undefined,
  named: string | null,
  { refused, refusedAt }: { refused: boolean; refusedAt: number },
) {
  const client = useQueryClient()
  const enabled = TASKS && named !== null && !refused
  const detail = useQuery({
    queryKey: workspaceTaskKey(projectId, named, identity.name),
    queryFn:
      named === null
        ? skipToken
        : taskRead(projectId, 'project', (signal) => getProjectTask(identity.token, projectId, named, signal)),
    enabled,
    retry: false,
  })
  // Closing a selection changes the feed cursor to undefined. Follow it only while this exact query is active.
  const refetch = useCallback(
    (options?: RefetchOptions) => {
      if (!enabled) return undefined
      return client.refetchQueries(
        { queryKey: workspaceTaskKey(projectId, named, identity.name), exact: true, type: 'active' },
        options,
      )
    },
    [client, enabled, identity.name, named, projectId],
  )
  useFeedRefetch(enabled ? cursor : undefined, { isFetching: detail.isFetching, refetch })
  return {
    direct: enabled && !detail.isError && detail.data && detail.data.readFrom > refusedAt ? detail.data : undefined,
    namedMissing: TASKS && named !== null && (refused || detail.isError),
    refetch,
  }
}

/** A39 pages share the existing project read, mutation cache and refusal fence with the room brief. */
export function useWorkspaceHumanTasks(
  projectId: string,
  identity: Identity,
  cursor: string | undefined,
  named: string | null,
) {
  const { read, pages, refused, refusedAt } = useProjectPages(projectId, identity, cursor)
  const { direct, namedMissing, refetch } = useSingleTask(projectId, identity, cursor, named, { refused, refusedAt })
  const loading = TASKS && pages === undefined && read.isFetching
  // A direct denial can fence a successful list. Only a newer allowed list read can make those rows visible again.
  const failed = TASKS && (pages === undefined ? !loading : read.isError && !read.isFetchNextPageError)
  const retryList = () => void read.refetch()
  return {
    read,
    tasks: onePerTask(pages?.flatMap((p) => p.tasks) ?? []),
    direct,
    namedMissing,
    loading,
    failed,
    retryList,
    more: TASKS && pages !== undefined && read.hasNextPage,
    onStale: () => {
      retryList()
      void refetch()
    },
  }
}
