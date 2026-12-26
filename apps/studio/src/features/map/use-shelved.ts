// Every one of a person's projects with its goals (docs/plans/project-map.md), read from where each one's own screens read
// them: for Projects, which has them on the canvas, and for Home, which has the person's own tasks out of all of them.
import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import { getSnapshot } from '../../api/client.ts'
import { readBoard } from '../../api/work.ts'
import { tokenSubject } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { snapshotKey } from '../studio/useProjectFeed.ts'
import { boardKey, projectBoard } from '../work/planning/project-board.ts'
import { islandsOf } from './map-model.ts'
import type { Shelved } from './shelf.ts'

/** As fresh as they were when the person came: each is read from where its own screen reads it, and that one follows it. */
const FRESH = 60_000

/** Every project's goals, by its place in the list; none for one that isn't read yet. */
export function useShelved(
  projects: readonly { projectId: string; title: string }[],
  { name, token }: Identity,
): readonly Shelved[] {
  const goals = useQueries({
    queries: projects.map(({ projectId: id }) => ({
      queryKey: boardKey(id, name),
      queryFn: ({ signal }: { signal: AbortSignal }) => readBoard(token, id, projectBoard(id), signal),
      staleTime: FRESH,
    })),
    combine: listed,
  })
  const snapshots = useQueries({
    queries: projects.map(({ projectId: id }) => ({
      queryKey: snapshotKey(id, name),
      queryFn: ({ signal }: { signal: AbortSignal }) => getSnapshot(token, id, signal),
      staleTime: FRESH,
    })),
    combine: listed,
  })
  return useMemo(
    () =>
      projects.map(({ projectId, title }, i) => {
        const [snapshot, board] = [snapshots[i]?.data, goals[i]]
        const islands =
          snapshot && board?.data ? islandsOf(snapshot, board.data.goals, tokenSubject(token), board.at) : []
        const read = (snapshots[i]?.settled ?? false) && (board?.settled ?? false)
        return { id: projectId, title, islands, read, snapshot }
      }),
    [projects, snapshots, goals, token],
  )
}
const listed = <T>(all: readonly { data: T | undefined; dataUpdatedAt: number; failureCount: number }[]) =>
  all.map(({ data, dataUpdatedAt: at, failureCount }) => ({
    data,
    at,
    settled: data !== undefined || failureCount > 0,
  }))
