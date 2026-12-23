// Mark as seen (docs/plans/room-updates.md), for Updates' page and for its canvas (map/map-top.tsx) alike.
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ApiError } from '../../api/client.ts'
import { markSeen } from '../../api/vision.ts'
import type { Identity } from '../../app/dev-identity.ts'

/**
 * What Mark as seen clears: Updates' window, and Home's «since you last looked», which reads the same window
 * (useSinceNews). No tab counts updates, so none is named.
 */
export const SEEN_HELP = 'Clears these from Updates and from Home’s news.'

/** What a Mark as seen that didn't go through says: the API's own words, else (no reply, or none it wrote) ours. */
export const seenWords = (error: Error) =>
  (error instanceof ApiError && error.status > 0 && !error.code.startsWith('http_') && error.message) ||
  'Not marked. Try again.'

/** Writes what was seen (never lowered, so a second press is harmless), then reads the digest again. */
export function useMarkSeen(projectId: string, identity: Identity) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (sequence: string) => markSeen(identity.token, projectId, sequence),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['vision', 'since', projectId] }),
  })
}
