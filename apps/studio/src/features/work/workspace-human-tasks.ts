import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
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
  const enabled = TASKS && named !== null && !refused
  const detail = useQuery({
    queryKey: workspaceTaskKey(projectId, named, identity.name),
    queryFn: taskRead(projectId, 'project', (signal) => getProjectTask(identity.token, projectId, named ?? '', signal)),
    enabled,
    retry: false,
  })
  useFeedRefetch(enabled ? cursor : undefined, detail)
  return {
    direct: enabled && !detail.isError && detail.data && detail.data.readFrom > refusedAt ? detail.data : undefined,
    namedMissing: enabled && detail.isError,
    refetch: () => {
      if (enabled) void detail.refetch()
    },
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
  const detail = useSingleTask(projectId, identity, cursor, named, { refused, refusedAt })
  return {
    read,
    tasks: onePerTask(pages?.flatMap((p) => p.tasks) ?? []),
    ...detail,
    loading: TASKS && pages === undefined && !read.isError,
    failed: TASKS && read.isError && !read.isFetchNextPageError,
    more: TASKS && pages !== undefined && read.hasNextPage,
    onStale: () => {
      void read.refetch()
      detail.refetch()
    },
  }
}
