// A saved Work Ask uses the exact observed selection. Retries keep that selection with the original idempotency key.
import { useQuery } from '@tanstack/react-query'
import { readCreativeFlowResources } from '../../api/creative-flow-resources.ts'
import { SIMULATED_WORK_ASK } from '../../app/native-resources.ts'

export function useSimulatedAskBinding(scope: { projectId: string; token: string; me: string }) {
  const enabled = SIMULATED_WORK_ASK
  const read = useQuery({
    queryKey: ['creative-flow-resources', scope.me, scope.projectId],
    queryFn: ({ signal }) => readCreativeFlowResources(scope, signal),
    enabled,
    gcTime: 0,
    retry: false,
  })
  const view = read.isSuccess ? read.data : null
  const selected = view?.resources.find((item) => item.resourceId === view.connectedResourceId)
  const observed =
    enabled && view && selected?.status === 'eligible'
      ? `${view.projectId}/${selected.resourceId}/${view.selectionRevision}`
      : undefined
  return { available: !enabled || observed !== undefined, observed, refresh: enabled ? read.refetch : null }
}
