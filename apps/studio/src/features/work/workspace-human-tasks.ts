import {
  skipToken,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type QueryClient,
  type RefetchOptions,
} from '@tanstack/react-query'
import { useCallback, useSyncExternalStore } from 'react'
import { ApiError } from '../../api/client.ts'
import { getProjectTask, listProjectTasks } from '../../api/tasks.ts'
import type { ProjectTask } from '../../api/vision.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { TASKS } from '../../app/tasks.ts'
import {
  shownTaskReads,
  taskOrder,
  taskPages,
  taskRead,
  useTasksRefused,
  type TaskRead,
} from '../artifacts/task-read.ts'
import { useFeedRefetch } from '../artifacts/useFeedRefetch.ts'
import { onePerTask, workspaceTaskKey } from '../artifacts/task-cache.ts'
import { closedDoor } from '../studio/project-door.ts'

type ItemRefusals = ReadonlyMap<string, number>
const NO_ITEM_REFUSALS: ItemRefusals = new Map()
const itemRefusalsKey = (projectId: string) => ['tasks', 'workspace-refused-items', projectId] as const

function useItemRefusals(projectId: string) {
  const client = useQueryClient()
  const { queryHash } = client.defaultQueryOptions({ queryKey: itemRefusalsKey(projectId) })
  return useSyncExternalStore(
    useCallback(
      (changed: () => void) =>
        client.getQueryCache().subscribe((event) => {
          if (event.type === 'updated' && event.query.queryHash === queryHash) changed()
        }),
      [client, queryHash],
    ),
    () => client.getQueryData<ItemRefusals>(itemRefusalsKey(projectId)) ?? NO_ITEM_REFUSALS,
  )
}

function keepItemRefusal(client: QueryClient, projectId: string, taskId: string) {
  const key = itemRefusalsKey(projectId)
  const refusedAt = taskOrder()
  client.setQueryDefaults(key, { gcTime: Infinity, staleTime: Infinity })
  client.setQueryData<ItemRefusals>(key, (was) => new Map(was).set(taskId, refusedAt))
}

function directTaskRead(projectId: string, token: string, taskId: string) {
  const read = taskRead(projectId, 'project', (signal) => getProjectTask(token, projectId, taskId, signal))
  return async (context: Parameters<typeof read>[0]) => {
    try {
      return await read(context)
    } catch (error) {
      // The exact task's A39 not_found only withholds that item. Project 401/403 is handled by taskRead.
      if (error instanceof ApiError && error.status === 422 && error.code === 'not_found') {
        keepItemRefusal(context.client, projectId, taskId)
      }
      throw error
    }
  }
}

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

function readableTask(
  enabled: boolean,
  detail: TaskRead<ProjectTask> | undefined,
  { refusedAt, itemRefusedAt }: { refusedAt: number; itemRefusedAt: number },
) {
  const fence = Math.max(refusedAt, itemRefusedAt)
  return enabled && detail && detail.readFrom > fence ? detail : undefined
}

function selectedTaskProblem(error: Error | null, itemRefusedAt: number, refused: boolean) {
  if (refused || closedDoor(error)) return 'unavailable'
  if (itemRefusedAt > 0) return 'missing'
  if (error instanceof ApiError && error.retry === 'safe_read') return 'retryable'
  return error ? 'unavailable' : undefined
}

function useSingleTask(
  projectId: string,
  identity: Identity,
  cursor: string | undefined,
  named: string | null,
  { refused, refusedAt, itemRefusedAt }: { refused: boolean; refusedAt: number; itemRefusedAt: number },
) {
  const client = useQueryClient()
  const enabled = TASKS && named !== null && !refused
  const detail = useQuery({
    queryKey: workspaceTaskKey(projectId, named, identity.name),
    queryFn: named === null ? skipToken : directTaskRead(projectId, identity.token, named),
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
    direct: readableTask(enabled, detail.data, { refusedAt, itemRefusedAt }),
    selectedProblem: TASKS && named !== null ? selectedTaskProblem(detail.error, itemRefusedAt, refused) : undefined,
    refetch,
  }
}

function itemReadablePages(
  pages: readonly TaskRead<{ tasks: readonly ProjectTask[] }>[] | undefined,
  refusals: ItemRefusals,
) {
  return pages?.map((page) => ({
    ...page,
    tasks: page.tasks.filter((task) => page.readFrom > (refusals.get(task.taskId) ?? 0)),
  }))
}

function selectedTask(
  named: string | null,
  pages: readonly TaskRead<{ tasks: readonly ProjectTask[] }>[] | undefined,
  direct: TaskRead<ProjectTask> | undefined,
) {
  if (named === null) return undefined
  const copies = (pages ?? []).flatMap(({ tasks, readFrom }) =>
    tasks.filter((task) => task.taskId === named).map((task) => ({ ...task, readFrom })),
  )
  if (direct?.taskId === named) copies.push(direct)
  // Both sources have passed the same refusal fence. Prefer the highest revision for state and the latest read for origin.
  return onePerTask(copies.toSorted((a, b) => a.readFrom - b.readFrom))[0]
}

/** A39 pages share the existing project read, mutation cache and refusal fence with the room brief. */
export function useWorkspaceHumanTasks(
  projectId: string,
  identity: Identity,
  cursor: string | undefined,
  named: string | null,
) {
  const { read, pages, refused, refusedAt } = useProjectPages(projectId, identity, cursor)
  const itemRefusals = useItemRefusals(projectId)
  const itemRefusedAt = itemRefusals.get(named ?? '') ?? 0
  const { direct, selectedProblem, refetch } = useSingleTask(projectId, identity, cursor, named, {
    refused,
    refusedAt,
    itemRefusedAt,
  })
  const visiblePages = itemReadablePages(pages, itemRefusals)
  const loading = TASKS && pages === undefined && read.isFetching
  // A direct denial can fence a successful list. Only a newer allowed list read can make those rows visible again.
  const failed = TASKS && (pages === undefined ? !loading : read.isError && !read.isFetchNextPageError)
  const retryList = () => void read.refetch()
  return {
    read,
    tasks: onePerTask(visiblePages?.flatMap((p) => p.tasks) ?? []),
    selected: selectedTask(named, visiblePages, direct),
    selectedProblem,
    retrySelected: refetch,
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
