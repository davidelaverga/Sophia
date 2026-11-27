// Server state for room access: this person's role in the project, the invitations they can manage, and
// their answers at the lobby. TanStack Query caches per person and project; mutations refresh them.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import type { LobbyDecision, LobbyEntry, Membership, RoomSession } from '@sophia/contracts'
import { decideLobbyEntry, getMembership, listInvitations } from '../../api/access.ts'
import { audienceMoved } from './access-view.ts'
import { ApiError } from '../../api/client.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { snapshotKey } from '../studio/useProjectFeed.ts'

/** What the Invite sheet works with: the project, who is inviting, their role, and the room's calendar. */
export interface SheetContext {
  projectId: string
  identity: Identity
  membership: Membership | undefined
  sessions: readonly RoomSession[]
  /** The lobby from the snapshot: who waits and which guests are in the call. */
  lobby: readonly LobbyEntry[]
  /** Whether the viewer is in the room's call: Invite then opens on its guests (invite-members.md). */
  inCall?: boolean
  /** Role feedback for a change that closes Invite. */
  showRoleNotice?: ((message: string) => void) | undefined
}

export const membershipKey = (projectId: string, viewer: string) => ['membership', projectId, viewer] as const
export const invitationsKey = (projectId: string, viewer: string) => ['invitations', projectId, viewer] as const

/** The role decides what the Studio offers: only editors and admins invite and admit; only admins add members. */
export function useMembership(projectId: string, viewer: string, token: string) {
  return useQuery({
    queryKey: membershipKey(projectId, viewer),
    queryFn: () => getMembership(token, projectId),
    staleTime: 60_000,
  })
}

/**
 * This person's membership as the project's shell reads it: one that failed to read (the API out of reach) is read
 * again once each time the project is read anew (`readAt`, its snapshot's time: Try again, or the view or the feed
 * reading it again), so the controls it decides come back with the project (CON-01-CX-0010). Only a new project read
 * asks again: the membership's own failures never do, so a membership that keeps failing is asked a bounded number of
 * times, not without end. Until it is read, none is offered: an unread membership decides nothing.
 */
export function useProjectMembership(
  projectId: string,
  viewer: string,
  token: string,
  readAt: number,
  audience?: number,
) {
  const read = useMembership(projectId, viewer, token)
  const { isError: failed, refetch } = read
  // The project read the last asking-again answered to: a failure since is never a reason to ask again.
  const askedAt = useRef(0)
  useEffect(() => {
    if (!failed || readAt <= 0 || askedAt.current === readAt) return
    askedAt.current = readAt
    void refetch()
  }, [failed, readAt, refetch])
  useAudienceFollowed(projectId, audience, refetch)
  return read
}

/**
 * A change to the project's audience, seen in its snapshot (`audienceRevision`), reads this person's role and the
 * members again (role-follows-audience.md): an admin's change reaches an open tab without a reload, and what the role
 * no longer allows stops being offered.
 */
function useAudienceFollowed(projectId: string, audience: number | undefined, refetch: () => unknown) {
  const client = useQueryClient()
  const seen = useRef<number | null>(null)
  useEffect(() => {
    if (audience === undefined) return
    const moved = audienceMoved(seen.current, audience)
    seen.current = audience
    if (!moved) return
    void refetch()
    void client.invalidateQueries({ queryKey: ['members', projectId] })
  }, [audience, client, projectId, refetch])
}

export const canInvite = (m: Membership | undefined) => m?.role === 'admin' || m?.role === 'editor'

export function useInvitations(projectId: string, viewer: string, token: string, enabled: boolean) {
  return useQuery({
    queryKey: invitationsKey(projectId, viewer),
    queryFn: () => listInvitations(token, projectId),
    enabled,
  })
}

/** After any invitation change, re-read the list. */
export function useRefreshInvitations(projectId: string, viewer: string) {
  const queryClient = useQueryClient()
  return () => void queryClient.invalidateQueries({ queryKey: invitationsKey(projectId, viewer) })
}

/**
 * Answers at the lobby, for one person or several at once (Let in all): one decision at a time, since each
 * locks the project, then everyone's lobby refreshes. A refusal is said in the API's words. Says whether every answer
 * went through (a Decline that didn't is not held as declined: call-way-back.md).
 */
export function useLobbyDecision(projectId: string, identity: Identity) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Answers each in turn; says which went through, all of them or those before one that didn't. */
  const decide = async (
    entries: readonly LobbyEntry[],
    decision: LobbyDecision['decision'],
  ): Promise<readonly string[]> => {
    setBusy(true)
    setError(null)
    const went: string[] = []
    try {
      await entries.reduce<Promise<unknown>>(
        (previous, e) =>
          previous.then(() => decideLobbyEntry(identity.token, e.id, decision)).then(() => went.push(e.id)),
        Promise.resolve(),
      )
    } catch (err: unknown) {
      const refused = err instanceof ApiError && err.status > 0 && err.status < 500
      setError(refused ? err.message : 'Couldn’t answer the door. Try again.')
    } finally {
      setBusy(false)
      void queryClient.invalidateQueries({ queryKey: snapshotKey(projectId, identity.name) })
    }
    return went
  }
  return { busy, error, decide }
}
