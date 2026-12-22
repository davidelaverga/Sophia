// A project as the map lays it, read from where its own screen reads it, so opening it afterwards is instant: for the
// places that show a project's model before a person is in it (HomeTable.tsx, PlaceStage.tsx).
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Snapshot } from '@sophia/contracts'
import { getSnapshot } from '../../api/client.ts'
import { readBoard } from '../../api/work.ts'
import { tokenSubject } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { snapshotKey } from '../studio/useProjectFeed.ts'
import { boardKey, projectBoard } from '../work/planning/project-board.ts'
import type { BoardView } from '../work/planning/board-view.ts'
import { chartOf, LONG, type Chart } from './map-layout.ts'
import { islandsOf } from './map-model.ts'

const PACE = 60_000

export interface ReadProject {
  snapshot: Snapshot
  board: BoardView
  boardAt: number
}

/** The two reads the model is made of; `again` reads the board once more. */
export function useProjectReads(projectId: string | undefined, { name, token }: Identity) {
  const id = projectId ?? ''
  const enabled = projectId !== undefined
  const snapshot = useQuery({
    queryKey: snapshotKey(id, name),
    queryFn: ({ signal }) => getSnapshot(token, id, signal),
    refetchInterval: PACE,
    enabled,
  })
  const board = useQuery({
    queryKey: boardKey(id, name),
    queryFn: ({ signal }) => readBoard(token, id, projectBoard(id), signal),
    refetchInterval: PACE,
    enabled,
  })
  return { snapshot: snapshot.data, board: board.data, boardAt: board.dataUpdatedAt, again: board.refetch }
}

export const chartFrom = ({ snapshot, board, boardAt }: ReadProject, token: string, setting = LONG): Chart =>
  chartOf(islandsOf(snapshot, board.goals, tokenSubject(token), boardAt), setting)

/** The model of a project, once it is read. */
export function useProjectModel(projectId: string | undefined, identity: Identity, setting = LONG): Chart | null {
  const { snapshot, board, boardAt } = useProjectReads(projectId, identity)
  const { token } = identity
  return useMemo(
    () => (snapshot && board ? chartFrom({ snapshot, board, boardAt }, token, setting) : null),
    [snapshot, board, boardAt, token, setting],
  )
}
