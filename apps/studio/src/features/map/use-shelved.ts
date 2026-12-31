// Every one of a person's projects with its goals (docs/plans/project-map.md), read from where each one's own screens read
// them: for Projects, which has them on the canvas, and for Home, which has the person's own tasks out of all of them.
import { useMemo } from 'react'
import type { Snapshot } from '@sophia/contracts'
import { useQueries } from '@tanstack/react-query'
import { getSnapshot } from '../../api/client.ts'
import { readBoard } from '../../api/work.ts'
import { tokenSubject } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { snapshotKey } from '../studio/useProjectFeed.ts'
import type { GoalView } from '../work/planning/board-view.ts'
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
      projects.map(({ projectId: id, title }, i) => ({
        id,
        title,
        ...readOf(snapshots[i], goals[i], tokenSubject(token)),
      })),
    [projects, snapshots, goals, token],
  )
}
type Kept<T> = { data: T | undefined; at: number; settled: boolean } | undefined
/** What is known of one, and whether that is all there is to know. */
function readOf(
  snapshot: Kept<Snapshot>,
  board: Kept<{ goals: readonly GoalView[] }>,
  viewer: string | null,
): Omit<Shelved, 'id' | 'title'> {
  const read = snapshot?.settled === true && board?.settled === true
  if (!snapshot?.data || !board?.data) return { islands: [], read, failed: read, snapshot: snapshot?.data }
  return { islands: islandsOf(snapshot.data, board.data.goals, viewer, board.at), read, snapshot: snapshot.data }
}
const listed = <T>(all: readonly { data: T | undefined; dataUpdatedAt: number; failureCount: number }[]) =>
  all.map(({ data, dataUpdatedAt: at, failureCount }) => ({
    data,
    at,
    settled: data !== undefined || failureCount > 0,
  }))
