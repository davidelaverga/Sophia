// The invitations waiting for the signed-in person (A16, docs/plans/pending-invitations-studio.md), at the head of Home
// and Work: who invited them to what, as what, and Accept, which does what accepting by the link does (the welcome
// remembered, the project opened). Nothing shows when nothing waits.
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { PendingInvitation } from '@sophia/contracts'
import { acceptPendingInvitation } from '../../api/access.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { invitedLine, inviterName } from './pending-invitations.ts'
import { pendingKey, usePendingInvitations } from './pending-read.ts'
import { rememberWelcome } from './welcome.ts'

interface RowProps {
  invitation: PendingInvitation
  identity: Identity
  onOpen: (projectId: string) => void
}

/** Accepts it, and says how that goes. */
function useAccepts({ invitation, identity, onOpen }: RowProps) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const accept = async () => {
    setBusy(true)
    setError(null)
    try {
      const { projectId } = await acceptPendingInvitation(identity.token, invitation.id)
      // As accepting by the link does (JoinFlow): the project says who brought them and as what, once.
      rememberWelcome({
        projectId,
        inviter: invitation.inviter ? inviterName(invitation.inviter) : null,
        role: invitation.role,
        at: Date.now(),
      })
      void queryClient.invalidateQueries({ queryKey: ['projects', identity.name] })
      onOpen(projectId)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not accept the invitation.')
      setBusy(false)
    } finally {
      // Accepted, or closed meanwhile: either way the list is read again, and the invitation leaves it.
      void queryClient.invalidateQueries({ queryKey: pendingKey(identity.name) })
    }
  }
  return { busy, error, accept }
}

function Row(props: RowProps) {
  const { invitation } = props
  const { busy, error, accept } = useAccepts(props)
  return (
    <li className="invited-row">
      <span className="invited-line">{invitedLine(invitation)}</span>
      <button
        type="button"
        className="pill primary"
        aria-disabled={busy || undefined}
        onClick={() => !busy && void accept()}
      >
        {busy ? 'Accepting…' : 'Accept'}
      </button>
      {error && (
        <p className="invited-error" role="alert">
          {error}
        </p>
      )}
    </li>
  )
}

export function InvitedBand({ identity, onOpen }: { identity: Identity; onOpen: (projectId: string) => void }) {
  const invitations = usePendingInvitations(identity).data?.invitations ?? []
  if (invitations.length === 0) return null
  return (
    <section className="invited" aria-label="Invitations">
      <ul>
        {invitations.map((invitation) => (
          <Row key={invitation.id} invitation={invitation} identity={identity} onOpen={onOpen} />
        ))}
      </ul>
    </section>
  )
}

/** Where one stands among the projects on the floor, by the id it has there (map/PlaceStage.tsx). */
export const invitedAt = (id: string) => `invited:${id}`

/**
 * In the pilot a project one is invited to stands with the others, in the place it will have (docs/plans/nothing-over-the-page.md): its name, who asks, and
 * the one thing there is to do with it.
 */
function InvitedProject(props: RowProps) {
  const { id, projectTitle, inviter, role } = props.invitation
  const { busy, error, accept } = useAccepts(props)
  const as = role === 'viewer' ? 'a viewer' : 'an editor'
  return (
    <article className="c3-proj" data-project={invitedAt(id)} data-invited>
      <h3>{projectTitle}</h3>
      <button
        type="button"
        className="pill primary"
        aria-disabled={busy || undefined}
        onClick={() => !busy && void accept()}
      >
        {busy ? 'Accepting…' : 'Accept'}
      </button>
      <span className="meta" role={error ? 'alert' : undefined}>
        {error ?? `${inviter ? `${inviterName(inviter)} invited you` : 'You’re invited'} as ${as}`}
      </span>
    </article>
  )
}

export function InvitedProjects({ identity, onOpen }: Omit<RowProps, 'invitation'>) {
  const invitations = usePendingInvitations(identity).data?.invitations ?? []
  return invitations.map((invitation) => <InvitedProject key={invitation.id} {...{ invitation, identity, onOpen }} />)
}
