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
import { Done } from '../../features/home/Marks.tsx'
import { missionKey } from '../../features/mission/mission-view.ts'
import { ASKED, invitationOf, meansOf, proposedIn, type Proposed } from './asked.ts'
import { BEGIN } from './begin.ts'

type Settle = (done: string, then: () => void) => void

export interface Asked {
  waits: Waits
  /** What there is to press for it; told what was done, it leaves its receipt, and then reads again what that changed. */
  acts: (settle: Settle) => ReactNode
}

const Said = ({ words }: { words: string }) => (
  <p className="hb-said-of" role="status">
    {words}
  </p>
)

/** What came of it, where it was pressed. */
const Came = ({ words }: { words: string }) => (
  <p className="hb-came" role="status">
    <Done />
    {words}
  </p>
)

interface JoinProps {
  invitation: PendingInvitation
  identity: Identity
  settle: Settle
}
function Join({ invitation, identity, settle }: JoinProps) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState('')
  const [done, setDone] = useState(false)
  const join = async () => {
    if (busy) return
    setBusy(true)
    setWrong('')
    try {
      const { projectId } = await acceptPendingInvitation(identity.token, invitation.id)
      const { inviter, role } = invitation
      // As the link does (JoinFlow): the project says who brought them, once.
      rememberWelcome({ projectId, inviter: inviter ? inviterName(inviter) : null, role, at: Date.now() })
      setDone(true)
      settle(ASKED.joined, () => {
        void client.invalidateQueries({ queryKey: ['projects', identity.name] })
        void client.invalidateQueries({ queryKey: pendingKey(identity.name) })
      })
    } catch (error: unknown) {
      setWrong(error instanceof Error ? error.message : ASKED.unsure)
      setBusy(false)
      void client.invalidateQueries({ queryKey: pendingKey(identity.name) })
    }
  }
  if (done) return <Came words={ASKED.joinedSays} />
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
  settle: Settle
  onRead: () => void
}
type Answer = 'accept' | 'reject'
const ANSWERS = {
  accept: { going: ASKED.accepting, done: ASKED.accepted, came: ASKED.acceptedSays, unsure: ASKED.unsure },
  reject: { going: ASKED.refusing, done: ASKED.refused, came: ASKED.refusedSays, unsure: ASKED.unsureOf },
} as const

/** Sent once, whatever comes of it: with no reply only the same answer is asked for again. */
function useAnswer({ is: { projectId, proposal }, token, settle }: DecidesProps) {
  const client = useQueryClient()
  const { state, send } = useAdmission<Answer, MissionReceipt>((key, decision) =>
    decideMissionChange(token, projectId, proposal.id, key, { decision, expectedRevision: proposal.revision }),
  )
  const answer = async (is: Answer) => {
    if (state.status === 'sending') return
    const again = () => void client.invalidateQueries({ queryKey: missionKey(projectId) })
    if (await send(is)) settle(ANSWERS[is].done, again)
    else again()
  }
  return { state, answer }
}

function Decides(props: DecidesProps) {
  const { proposal, may, facts, refuse } = props.is
  const { state, answer } = useAnswer(props)
  const { status } = state
  const out = status === 'sending' || status === 'unknown' ? state.args : null
  const said = status === 'unknown' ? ANSWERS[state.args].unsure : status === 'rejected' ? state.error.message : ''
  if (status === 'done') return <Came words={ANSWERS[state.args].came} />
  const all: readonly Answer[] = may === 'accept' ? ['accept', 'reject'] : may === 'stale' ? ['reject'] : []
  return (
    <>
      <p className="hb-teach">
        {may === 'accept' ? meansOf(proposal.kind) : may === 'stale' ? ASKED.stale : ASKED.reads}
      </p>
      {facts.map((fact) => (
        <p key={fact} className="hb-fact">
          {fact}
        </p>
      ))}
      <div className="hb-answers">
        {all
          .filter((is) => status !== 'unknown' || is === out)
          .map((is) => (
            <button
              key={is}
              type="button"
              className="hb-act"
              data-primary={is === 'accept' || undefined}
              aria-busy={(status === 'sending' && is === out) || undefined}
              onClick={() => void answer(is)}
            >
              {is !== out
                ? is === 'accept'
                  ? ASKED.accept
                  : refuse
                : status === 'sending'
                  ? ANSWERS[is].going
                  : BEGIN.again}
            </button>
          ))}
      </div>
      <Said words={said} />
      <button type="button" className={all.length > 0 ? 'hb-later' : 'hb-act'} onClick={props.onRead}>
        {ASKED.read}
      </button>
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
          {done[id] === undefined ? (
            acts((is, then) => {
              setDone((was) => ({ ...was, [id]: is }))
              then()
            })
          ) : (
            <p>{done[id]}</p>
          )}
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
