// After a meeting that is over (after.ts), in Home's first piece with nothing waiting: what it left, where that is read, and when
// one meets next, called with a press as the first one was (Begin.tsx).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ProjectSummary, RoomSession } from '@sophia/contracts'
import { getSnapshot } from '../../api/client.ts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { useNow } from '../../app/use-now.ts'
import { useBriefs } from '../../features/home/briefs.ts'
import { snapshotKey } from '../../features/studio/useProjectFeed.ts'
import {
  AFTER,
  keepMet,
  leftBy,
  leftWords,
  groupsOf,
  meetsKept,
  metLast,
  readMet,
  readWords,
  type Left,
} from './after.ts'
import { Meets } from './Begin.tsx'

const NONE: readonly ProjectSummary[] = []

/** This device keeps when each project meets, for once it has. */
function useMet(account: string, projects: readonly ProjectSummary[], listed: boolean, now: number) {
  const [met, setMet] = useState(() => readMet(account))
  const kept = listed ? meetsKept(met, projects, now) : met
  if (JSON.stringify(kept) !== JSON.stringify(met)) setMet(kept)
  useEffect(() => keepMet(account, met), [account, met])
  const forget = (id: string) => setMet((was) => was.filter((m) => m.id !== id))
  return { met, forget }
}

/** The records of the project one met in, and whether they were read: with no such project there is nothing to read. */
function useLeft(identity: Identity, last: ReturnType<typeof metLast>): { left: Left | null; read: boolean } {
  const id = last?.project.projectId ?? ''
  const { data: snapshot, failureCount } = useQuery({
    queryKey: snapshotKey(id, identity.name),
    queryFn: ({ signal }) => getSnapshot(identity.token, id, signal),
    staleTime: 60_000,
    enabled: last !== null,
  })
  const [brief] = useBriefs(last ? [last.project] : NONE, identity)
  if (!last) return { left: null, read: true }
  const read = brief?.read === true && (snapshot !== undefined || failureCount > 0)
  return { left: read ? leftBy(last.met, brief.is, snapshot) : null, read }
}

/** What the meeting left, read where one is. It was asked for with a press that is gone: whoever reads by ear goes on from it. */
function Reads({ left, onBrief }: { left: Left; onBrief: () => void }) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => list.current?.focus({ preventScroll: true }), [])
  const { groups, more } = groupsOf(left)
  return (
    <>
      <div ref={list} className="hb-left" tabIndex={-1} role="group" aria-label="What the meeting left">
        {groups.map(({ says, lines }) => (
          <section key={says} aria-label={says}>
            <h3>{says}</h3>
            {lines.map((text, i) => (
              <p key={i}>{text}</p>
            ))}
          </section>
        ))}
      </div>
      {more > 0 && (
        <button type="button" className="hb-later" onClick={onBrief}>
          {`Read ${String(more)} more in the brief`}
        </button>
      )}
    </>
  )
}

interface AfterProps {
  token: string
  last: NonNullable<ReturnType<typeof metLast>>
  left: Left
  onBrief: (projectId: string) => void
  onMade: (session: RoomSession) => void
  /** It is gone on from, or not now. */
  onOver: () => void
}
function After({ token, last: { met, project }, left, onBrief, onMade, onOver }: AfterProps) {
  const { projectId, title } = project
  const kept = left.notes.length + left.decisions.length > 0
  return (
    <Meets
      {...{ token, projectId }}
      where={title}
      words={{ ...AFTER, title: `${leftWords(met.title, left)} ${AFTER.title}` }}
      onMade={(session) => {
        onOver()
        onMade(session)
      }}
      onLater={onOver}
      {...(kept && { read: { words: readWords(left), is: <Reads left={left} onBrief={() => onBrief(projectId)} /> } })}
    />
  )
}

/** What there is after the last meeting; null where there is nothing to say of one, once that is known (`read`). */
export function useAfter(
  identity: Identity,
  projects: readonly ProjectSummary[],
  listed: boolean,
  goes: Pick<AfterProps, 'onBrief' | 'onMade'>,
): { after: ReactNode; read: boolean } {
  const now = useNow(60_000)
  const { met, forget } = useMet(accountOf(identity), projects, listed, now)
  const last = listed ? metLast(met, projects, now) : null
  const { left, read } = useLeft(identity, last)
  if (!last || !left) return { after: null, read }
  const { id } = last.met
  return {
    after: <After key={id} token={identity.token} {...{ last, left }} {...goes} onOver={() => forget(id)} />,
    read,
  }
}
