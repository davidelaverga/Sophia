// Asking Sophia from the map (docs/plans/project-map.md): the question goes with one key, so asking again after a lost
// answer never asks twice, and the map goes to her research as soon as the project's records carry it. When her answer is
// lost but the records come to carry that question, she took it: that is said by going to it, not by a failure.
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { ApiError } from '../../api/client.ts'
import { askOnMap, type MapAsk } from '../../api/map-ask.ts'
import { useAdmission } from '../../api/useAdmission.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { nativeTaskDetailKey, useOwnedTaskDetail } from '../artifacts/task-detail.ts'
import { snapshotKey } from '../studio/useProjectFeed.ts'
import type { Spot } from './map-layout.ts'

const making = (spots: Iterable<Spot>) =>
  [...spots].flatMap((spot) => (spot.piece.kind === 'making' ? [{ spot, task: spot.piece.task }] : []))

/** The newest research that wasn't under way when the question went: the one it may have started. */
export const newest = (before: ReadonlySet<string>, spots: Iterable<Spot>) =>
  making(spots)
    .filter(({ task }) => !before.has(task.id))
    .toSorted((a, b) => b.task.createdAt.localeCompare(a.task.createdAt))[0]

/** After a lost answer, her research on that same question if it has begun since: its own record says what it answers. */
function useTookAnyway(lost: string | null, before: ReadonlySet<string>, given: Given): Spot | undefined {
  const { projectId, identity, spots } = given
  const begun = lost === null ? undefined : newest(before, spots.values())
  const { detail } = useOwnedTaskDetail({
    queryKey: begun ? nativeTaskDetailKey(projectId, begun.task, identity.name) : ['native-task', projectId, null],
    projectId,
    taskId: begun?.task.id,
    identity,
  })
  return begun && detail?.research?.question === lost ? begun.spot : undefined
}

interface Given {
  projectId: string
  identity: Identity
  spots: ReadonlyMap<string, Spot>
}

export type AskState =
  | { status: 'idle' | 'sending' | 'done' }
  | { status: 'unknown'; args: { question: string } }
  | { status: 'rejected'; args: { question: string }; error: ApiError }

/** Why the question in the field didn't go; null while it goes, and once its words are other ones. */
export function failureOf(asking: AskState, words: string): string | null {
  if (asking.status !== 'unknown' && asking.status !== 'rejected') return null
  if (asking.args.question !== words.trim()) return null
  return asking.status === 'rejected'
    ? `Nothing was asked. ${asking.error.message}`
    : 'Sophia didn’t answer, so it isn’t known whether she took it.'
}

export function useAsk(given: Given) {
  const { projectId, identity, spots } = given
  const client = useQueryClient()
  const [awaited, setAwaited] = useState<string | null>(null)
  const [before, setBefore] = useState<ReadonlySet<string>>(new Set())
  const admission = useAdmission((key: string, ask: MapAsk) => askOnMap(identity.token, projectId, key, ask))
  const ask = async (question: string, goalId: string | null) => {
    // The same question after no answer is sent again under its key; other words are another question.
    const { state } = admission
    const same = state.status === 'unknown' && state.args.question === question
    if (!same) setBefore(new Set(making(spots.values()).map((m) => m.task.id)))
    const asked = await (same ? admission.retry() : admission.submit({ question, goalId }))
    if (asked) setAwaited(asked.taskId)
    // Read again without an answer too: the records say whether she took it.
    void client.invalidateQueries({ queryKey: snapshotKey(projectId, identity.name) })
  }
  // Under way, or already out if it was quick.
  const isIt = ({ piece }: Spot) => (piece.kind === 'report' ? piece.taskId : piece.id) === awaited
  const lost = admission.state.status === 'unknown' ? admission.state.args.question : null
  const took = useTookAnyway(lost, before, given)
  const arrived = awaited ? [...spots.values()].find(isIt) : took
  // It is still being asked until the map has her research to go to.
  const asking: AskState = awaited ? { status: 'sending' } : admission.state
  const taken = () => {
    setAwaited(null)
    admission.reset()
  }
  return { asking, ask, arrived, taken }
}
