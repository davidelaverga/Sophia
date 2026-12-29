// The tasks people give each other in a project (A39), which are no part of a plan's work: read whole while they are open, for Home,
// that has this person's own, and for the board of Tasks, that has everyone's. One read for both, kept as its writes answer.
import { useQueries, useQuery } from '@tanstack/react-query'
import { listProjectTasks, SERVED_TASKS } from '../../api/tasks.ts'
import type { ProjectTask } from '../../api/vision.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { onePerTask } from '../artifacts/task-cache.ts'

const FRESH = 60_000
/** Open ones come first, fifty at a time: it stops at the first page that has one done. */
const MOST_PAGES = 6

async function openOf(token: string, projectId: string, signal: AbortSignal) {
  const read: ProjectTask[] = []
  let cursor: string | null = null
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const { tasks, next } = await listProjectTasks(token, projectId, cursor, signal)
    read.push(...tasks)
    cursor = next
    if (next === null || tasks.some((t) => t.doneAt !== null)) break
  }
  return { tasks: onePerTask(read), whole: cursor === null }
}

/** Under the reports' own lists (artifacts/task-cache.ts), so what is done to a task anywhere is so here. */
const asked = (projectId: string, { name, token }: Identity) => ({
  queryKey: ['vision', 'tasks', 'given', projectId, name] as const,
  queryFn: ({ signal }: { signal: AbortSignal }) => openOf(token, projectId, signal),
  staleTime: FRESH,
  enabled: SERVED_TASKS,
})

const NONE: readonly ProjectTask[] = []

export function useTasksOf(projectId: string, identity: Identity, on: boolean): readonly ProjectTask[] {
  const { data } = useQuery({ ...asked(projectId, identity), enabled: on && SERVED_TASKS })
  return data?.tasks ?? NONE
}

export interface Given {
  tasks: readonly ProjectTask[]
  /** They were read, or couldn't be; so they are where they aren't served. */
  read: boolean
  failed?: boolean
  /** These are all there are, the done ones too: how many of them are done can be said. */
  whole: boolean
}
const given = (
  all: readonly { data: { tasks: readonly ProjectTask[]; whole?: boolean } | undefined; failureCount: number }[],
): Given[] =>
  all.map(({ data, failureCount }) => ({
    tasks: data?.tasks ?? NONE,
    read: !SERVED_TASKS || data !== undefined || failureCount > 0,
    failed: SERVED_TASKS && data === undefined && failureCount > 0,
    whole: data?.whole === true,
  }))

/** Every project's, by its place in the list. */
export const useTasksIn = (projects: readonly { projectId: string }[], identity: Identity): readonly Given[] =>
  useQueries({ queries: projects.map(({ projectId }) => asked(projectId, identity)), combine: given })
