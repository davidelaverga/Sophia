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

/** Up to where a project was read. */
export interface UpTo {
  projectId: string
  sequence: string
}

/**
 * Writes what was seen of each (never lowered, so a second press is harmless), then reads the digests again: those of the ones that were marked too
 * where another couldn't be. With one alone that got no answer nothing is read: its updates stay, and that they weren't marked is said by them.
 */
export function useMarkSeen(identity: Identity) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (upTo: readonly UpTo[]) =>
      Promise.all(upTo.map(({ projectId, sequence }) => markSeen(identity.token, projectId, sequence))),
    onSettled: (_is, why, upTo) =>
      why && upTo.length === 1
        ? undefined
        : Promise.all(
            upTo.map(({ projectId }) => queryClient.invalidateQueries({ queryKey: ['vision', 'since', projectId] })),
          ),
  })
}
