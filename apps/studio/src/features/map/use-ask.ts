// Asking Sophia from the map (docs/plans/project-map.md): the question goes with one key, so asking again after a lost
// answer never asks twice, and the map goes to her research as soon as the project's records carry it.
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { askOnMap, type MapAsk } from '../../api/map-ask.ts'
import { useAdmission } from '../../api/useAdmission.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { snapshotKey } from '../studio/useProjectFeed.ts'
import type { Spot } from './map-layout.ts'

export function useAsk(projectId: string, identity: Identity, spots: ReadonlyMap<string, Spot>) {
  const client = useQueryClient()
  const [awaited, setAwaited] = useState<string | null>(null)
  const admission = useAdmission((key: string, ask: MapAsk) => askOnMap(identity.token, projectId, key, ask))
  const ask = async (question: string, goalId: string | null) => {
    // The same question after no answer is sent again under its key; other words are another question.
    const { state } = admission
    const same = state.status === 'unknown' && state.args.question === question
    const asked = await (same ? admission.retry() : admission.submit({ question, goalId }))
    if (!asked) return
    setAwaited(asked.taskId)
    void client.invalidateQueries({ queryKey: snapshotKey(projectId, identity.name) })
  }
  // Under way, or already out if it was quick.
  const isIt = ({ piece }: Spot) => (piece.kind === 'report' ? piece.taskId : piece.id) === awaited
  const arrived = awaited ? [...spots.values()].find(isIt) : undefined
  // It is still being asked until the map has her research to go to.
  const asking = awaited ? { status: 'sending' as const } : admission.state
  return { asking, ask, arrived, taken: () => setAwaited(null) }
}
