import { useQuery } from '@tanstack/react-query'
import type { LiveResourceScope } from '../../api/creative-flow-live.ts'
import { readLiveResources } from '../../api/creative-flow-live.ts'
import { LIVE_WORK_ASK } from '../../app/native-resources.ts'

export const liveSelectionKey = ({ subject, projectId }: LiveResourceScope) =>
  ['creative-flow-live-resources', subject, projectId] as const

export function useLiveWorkSelection(scope: LiveResourceScope, enabled = LIVE_WORK_ASK) {
  return useQuery({
    queryKey: liveSelectionKey(scope),
    queryFn: ({ signal }) => readLiveResources(scope, signal),
    enabled,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
}
