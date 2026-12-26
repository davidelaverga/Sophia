// The invitations waiting for the signed-in person (A16), read once for every place that shows them: today's band
// (InvitedBand.tsx) and the pilot's Home (next/home/Asked.tsx).
import { useQuery } from '@tanstack/react-query'
import { listPendingInvitations } from '../../api/access.ts'
import type { Identity } from '../../app/dev-identity.ts'

/** Read as Work's project list is: now and then, so an invitation sent while the person is in the app appears. */
const EVERY_MS = 20_000

export const pendingKey = (name: string) => ['invitations', 'pending', name] as const

export function usePendingInvitations(identity: Identity) {
  return useQuery({
    queryKey: pendingKey(identity.name),
    queryFn: ({ signal }) => listPendingInvitations(identity.token, signal),
    refetchInterval: EVERY_MS,
  })
}
