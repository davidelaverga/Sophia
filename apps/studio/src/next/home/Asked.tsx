// What waits on the person and is none of the service's needs (asked.ts), with what there is to press for each: an invitation is
// accepted where it stands, and what is proposed for a brief too, unless the Brief itself would have it read first. Each is sent by
// the Studio's own action.
import { useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { MissionReceipt, PendingInvitation, ProjectSummary } from '@sophia/contracts'
import { acceptPendingInvitation } from '../../api/access.ts'
import { decideMissionChange } from '../../api/mission.ts'
import { useAdmission } from '../../api/useAdmission.ts'
import { tokenSubject } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { useNow } from '../../app/use-now.ts'
import { inviterName } from '../../features/access/pending-invitations.ts'
import { pendingKey, usePendingInvitations } from '../../features/access/pending-read.ts'
import { rememberWelcome } from '../../features/access/welcome.ts'
import { useBriefs } from '../../features/home/briefs.ts'
import type { Waits } from '../../features/home/given.ts'
import { missionKey } from '../../features/mission/mission-view.ts'
import { ASKED, invitationOf, meansOf, proposedIn, type Proposed } from './asked.ts'
import { BEGIN } from './begin.ts'

export interface Asked {
  waits: Waits
  /** What there is to press for it; told what was done, it leaves its receipt. */
  acts: (settle: (done: string) => void) => ReactNode
}

const Said = ({ words }: { words: string }) => (
  <p className="hb-said-of" role="status">
    {words}
  </p>
)

interface JoinProps {
  invitation: PendingInvitation
  identity: Identity
  settle: (done: string) => void
}
function Join({ invitation, identity, settle }: JoinProps) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState('')
  const join = async () => {
    if (busy) return
    setBusy(true)
    setWrong('')
    try {
      const { projectId } = await acceptPendingInvitation(identity.token, invitation.id)
      const { inviter, role } = invitation
      // As the link does (JoinFlow): the project says who brought them, once.
      rememberWelcome({ projectId, inviter: inviter ? inviterName(inviter) : null, role, at: Date.now() })
      settle(ASKED.joined)
      void client.invalidateQueries({ queryKey: ['projects', identity.name] })
    } catch (error: unknown) {
      setWrong(error instanceof Error ? error.message : ASKED.unsure)
      setBusy(false)
    } finally {
      void client.invalidateQueries({ queryKey: pendingKey(identity.name) })
    }
  }
  return (
    <>
      <p className="hb-teach">{ASKED[invitation.role]}</p>
      <button type="button" className="hb-act" data-primary aria-busy={busy || undefined} onClick={() => void join()}>
        {busy ? ASKED.joining : ASKED.join}
      </button>
      <Said words={wrong} />
    </>
  )
}

interface DecidesProps {
  is: Proposed
  token: string
  settle: (done: string) => void
  onRead: () => void
}
function Decides({ is: { projectId, proposal, may }, token, settle, onRead }: DecidesProps) {
  const client = useQueryClient()
  const { state, send } = useAdmission<number, MissionReceipt>((key, expectedRevision) =>
    decideMissionChange(token, projectId, proposal.id, key, { decision: 'accept', expectedRevision }),
  )
  const { status } = state
  const accept = async () => {
    if (status === 'sending') return
    if (await send(proposal.revision)) settle(ASKED.accepted)
    void client.invalidateQueries({ queryKey: missionKey(projectId) })
  }
  const said = status === 'unknown' ? ASKED.unsure : status === 'rejected' ? state.error.message : ''
  return (
    <>
      <p className="hb-teach">
        {may === 'accept' ? meansOf(proposal.kind) : may === 'stale' ? ASKED.stale : ASKED.reads}
      </p>
      {may === 'accept' && (
        <button
          type="button"
          className="hb-act"
          data-primary
          aria-busy={status === 'sending' || undefined}
          onClick={() => void accept()}
        >
          {status === 'sending' ? ASKED.accepting : status === 'unknown' ? BEGIN.again : ASKED.accept}
        </button>
      )}
      <button type="button" className="hb-act" data-primary={may !== 'accept' || undefined} onClick={onRead}>
        {ASKED.read}
      </button>
      <Said words={said} />
    </>
  )
}

/** Beside the plain list of what else waits (NextHome.tsx): each with what there is to press for it. */
export function AskedList({ asked }: { asked: readonly Asked[] }) {
  const [done, setDone] = useState<Readonly<Partial<Record<string, string>>>>({})
  if (asked.length === 0) return null
  return (
    <ul className="vh-asked">
      {asked.map(({ waits: { id, words, where }, acts }) => (
        <li key={id}>
          <p>{`${words}. ${where}.`}</p>
          {done[id] === undefined ? acts((is) => setDone((was) => ({ ...was, [id]: is }))) : <p>{done[id]}</p>}
        </li>
      ))}
    </ul>
  )
}

/** `onBrief`: to a project's brief. `read`: all of it was, so with none there is none. */
export function useAsked(
  identity: Identity,
  projects: readonly ProjectSummary[],
  onBrief: (projectId: string) => void,
): { asked: readonly Asked[]; read: boolean } {
  const now = useNow(60_000)
  const { data, failureCount } = usePendingInvitations(identity)
  const invitations = data?.invitations
  const briefs = useBriefs(projects, identity)
  const { token } = identity
  const asked = useMemo(() => {
    const me = tokenSubject(token)
    const joins = (invitations ?? []).map((invitation): Asked => ({
      waits: invitationOf(invitation, now),
      acts: (settle) => <Join key={invitation.id} {...{ invitation, identity, settle }} />,
    }))
    const proposals = projects.flatMap((project, i): Asked[] => {
      const is = proposedIn(project, briefs[i]?.is, me)
      const onRead = () => onBrief(project.projectId)
      return is
        ? [{ waits: is.waits, acts: (settle) => <Decides key={is.waits.id} {...{ is, token, settle, onRead }} /> }]
        : []
    })
    return [...joins, ...proposals]
  }, [invitations, briefs, projects, identity, token, now, onBrief])
  return { asked, read: (data !== undefined || failureCount > 0) && briefs.every(({ read }) => read) }
}
