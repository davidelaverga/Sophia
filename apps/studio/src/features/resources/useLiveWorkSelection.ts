import { useQuery } from '@tanstack/react-query'
import type { LiveResourceScope } from '../../api/creative-flow-live.ts'
import { readLiveResources } from '../../api/creative-flow-live.ts'

export const liveSelectionKey = ({ subject, projectId }: LiveResourceScope) =>
  ['creative-flow-live-resources', subject, projectId] as const

export function useLiveWorkSelection(scope: LiveResourceScope, enabled: boolean, mayRead: () => boolean) {
  return useQuery({
    queryKey: liveSelectionKey(scope),
    queryFn: ({ signal }) => {
      // Refocus can start a scope check before the observer has removed this control.
      if (!mayRead()) throw new Error('Live Work scope is unavailable.')
      return readLiveResources(scope, signal)
    },
    enabled,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
}
