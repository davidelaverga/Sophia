// The pilot's Home inside the signed-in Studio (VP-06): the real needs read through today's own client with the
// person's token, the real projects list, the composer on the private send path and the room entrance. SignedIn mounts
// this, lazily, in place of Places' home when the flag and the person's preference are on (app/next.ts). It adapts
// SignedIn's own functions to NextHome; it decides nothing about a press itself.
import { useQuery } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import type { NeedAt } from '../../api/needs.ts'
import { listNeeds, markNeedSeen } from '../../api/needs.ts'
import { listProjects } from '../../api/personal.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { accountOf } from '../../app/auth-callback.ts'
import { leaveNext } from '../../app/next.ts'
import type { Place, View } from '../../app/route.ts'
import { Composer, ComposerHeld } from './Composer.tsx'
import type { Destination } from './handlers.ts'
import {
  LOCKED_BODY,
  LOCKED_TITLE,
  OPEN_PERSONAL_TO_UNLOCK,
  BACK_TO_ROOM,
  inCallWords,
  PERSONAL_LABEL,
  PLACES_NAME,
  PROJECTS_LABEL,
  TODAYS_HOME,
} from './mount-view.ts'
import { moveFor } from './navigation.ts'
import { NextHome } from './NextHome.tsx'
import { RoomEntrance } from './RoomEntrance.tsx'
import { entranceFor, leadProjectId } from './room-entrance-view.ts'
import { useNeedsRead } from './use-needs-read.ts'
import './dock.css'

export interface NextHomeMountProps {
  identity: Identity
  /** `useProjectRoute().openAt`: a project at one of its views, at the record a need names. */
  openAt: (projectId: string, view: View, at: NeedAt) => void
  /** SignedIn's opening of a project (`join` asks the room to join as it opens: this mount never asks it). */
  onOpenProject: (projectId: string, join: boolean) => void
  onGo: (place: Place) => void
  /** The same sign-out the project's expired notice offers: signing in again starts from the sign-in. */
  onSignIn: () => void
  /** The call that is still going, wherever the person is. */
  call: { title: string; onReturn: () => void } | null
  /** The personal padlock is shut: nothing personal is read while it is. */
  locked: boolean
}

function Places({ onGo }: { onGo: (place: Place) => void }) {
  return (
    <nav className="vp-places" aria-label={PLACES_NAME}>
      <button type="button" className="vp-link" onClick={() => onGo('work')}>
        {PROJECTS_LABEL}
      </button>
      <button type="button" className="vp-link" onClick={() => onGo('personal')}>
        {PERSONAL_LABEL}
      </button>
      <button type="button" className="vp-link" onClick={leaveNext}>
        {TODAYS_HOME}
      </button>
    </nav>
  )
}

function Locked({ onGo }: { onGo: (place: Place) => void }) {
  return (
    <main data-next className="vh-home" aria-label="Home">
      <div className="vh-page">
        <section className="vh-notice" data-notice="locked" role="status">
          <h1 className="vh-notice-title">{LOCKED_TITLE}</h1>
          <p>{LOCKED_BODY}</p>
          <button type="button" className="vn-pill vh-button" onClick={() => onGo('personal')}>
            {OPEN_PERSONAL_TO_UNLOCK}
          </button>
        </section>
        <div className="vh-footer">
          <Places onGo={onGo} />
        </div>
      </div>
    </main>
  )
}

export function NextHomeMount(props: NextHomeMountProps) {
  return props.locked ? <Locked onGo={props.onGo} /> : <Open {...props} />
}

/** What Home reads: the needs through today's own client, and the person's projects (whose list carries the space's epoch). */
function useReads(identity: Identity) {
  const { token } = identity
  const read = useCallback((signal: AbortSignal) => listNeeds(token, signal), [token])
  const reading = useNeedsRead(read)
  // The projects list is Work's and Places' own read (one key, one pace): its epoch is the personal space's too.
  const projects = useQuery({
    queryKey: ['projects', identity.name],
    queryFn: ({ signal }) => listProjects(token, signal),
    refetchInterval: 20_000,
  })
  const list = useMemo(() => projects.data?.projects ?? [], [projects.data])
  // The leading card's project, by the view Home draws (leadProjectId): the entrance names its room.
  const lead = useMemo(
    () => (reading.state.kind === 'ready' ? leadProjectId(reading.state.needs, list, reading.state.now) : null),
    [reading.state, list],
  )
  const entrance = useMemo(() => entranceFor(list, lead), [list, lead])
  return { reading, list, entrance, epoch: projects.data?.personalEpoch }
}

function CallRow({ call }: { call: { title: string; onReturn: () => void } }) {
  return (
    <p className="vp-call" role="status">
      <span>{inCallWords(call.title)}</span>
      <button type="button" className="vn-pill vp-back" onClick={call.onReturn}>
        {BACK_TO_ROOM}
      </button>
    </p>
  )
}

function Open({ identity, openAt, onOpenProject, onGo, onSignIn, call }: NextHomeMountProps) {
  const { reading, list, entrance, epoch } = useReads(identity)
  const { token } = identity
  const navigate = useCallback(
    (destination: Destination) => {
      const move = moveFor(destination)
      if (move.kind === 'place') onGo(move.place)
      else openAt(move.projectId, move.view, move.at)
    },
    [onGo, openAt],
  )
  const markSeen = useCallback((id: string) => markNeedSeen(token, id), [token])
  const top = (
    <>
      <Places onGo={onGo} />
      {call && <CallRow call={call} />}
    </>
  )
  const footer = (
    <div className="vn-dock vc-dock">
      {entrance && <RoomEntrance entrance={entrance} onEnter={(id) => onOpenProject(id, false)} />}
      {epoch === undefined ? (
        <ComposerHeld />
      ) : (
        <Composer
          key={accountOf(identity)}
          account={accountOf(identity)}
          name={identity.name}
          token={token}
          epoch={epoch}
          onOpenPersonal={() => onGo('personal')}
        />
      )}
    </div>
  )
  return (
    <NextHome
      state={reading.state}
      projects={list}
      source="live"
      navigate={navigate}
      markSeen={markSeen}
      onRetry={reading.retry}
      onStopWaiting={reading.stop}
      onSignIn={onSignIn}
      top={top}
      footer={footer}
    />
  )
}
