// An admitted guest in the room: the same stage as the members' (the light, the people, video), with only
// what a guest can do: microphone, camera, screen and leave. No lens, no floor, no project records.
import { NEXT } from '../../app/next.ts'
import { RoomBehind } from '../../app/RoomBehind.tsx'
import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react'
import type { LobbyEntry } from '@sophia/contracts'
import { getLobbyEntry, issueGuestRoomToken } from '../../api/access.ts'
import { currentToken, endGuestSession } from '../../app/auth.ts'
import { useDocumentTitle } from '../../app/document-title.ts'
import { Centered, HomeLink } from '../../app/SignIn.tsx'
import { VOICE_NOTE } from '../voice/room-view.ts'
import { readJoinToken } from './access-view.ts'
import { RoomStage } from '../voice/RoomStage.tsx'
import { HandSaidLine } from '../voice/HandSaidLine.tsx'
import { useRoomConnection } from '../voice/useProjectRoom.ts'
import { Mark } from '../../app/Mark.tsx'

// Its table, where the build has the room: its own chunk, and one that can't be fetched is none.
const GuestStage =
  import.meta.env.VITE_SOPHIA_MAP === '1' && NEXT
    ? lazy<ComponentType<{ inCall: boolean }>>(async () => {
        try {
          return { default: (await import('../map/GuestStage.tsx')).GuestStage }
        } catch {
          return { default: () => null }
        }
      })
    : null

interface Props {
  accessToken: string
  entry: LobbyEntry
  projectTitle: string
  /** No account: the visit is an anonymous session, which ends with it. */
  anonymous: boolean
}

type Removal = 'denied' | 'blocked'

/**
 * A call that ends without the guest leaving may mean the room took them out: ask the lobby, and say which
 * (out for now, or blocked) instead of offering a door that will not open.
 */
function useRemoved(live: boolean, accessToken: string, entryId: string, leaving: boolean): Removal | null {
  const [removed, setRemoved] = useState<Removal | null>(null)
  const wasLive = useRef(false)
  useEffect(() => {
    if (live) wasLive.current = true
    if (live || !wasLive.current || leaving) return
    wasLive.current = false
    void currentToken(accessToken)
      .then((token) => getLobbyEntry(token, entryId))
      .then((e) => setRemoved(e.status === 'denied' || e.status === 'blocked' ? e.status : null))
      .catch(() => undefined) // unknown: the Join button stays, and the API explains a refusal
  }, [live, accessToken, entryId, leaving])
  return removed
}

/** Out of the call for now, not shut out: the page starts over from the invitation, and the lobby decides. */
function TakenOut({ projectTitle }: { projectTitle: string }) {
  return (
    <Centered title="You were taken out of the call">
      <p>Someone in “{projectTitle}” ended your place in the call. You can ask to come back in a minute.</p>
      <button type="button" className="pill" onClick={() => window.location.reload()}>
        Ask to come back
      </button>
    </Centered>
  )
}

interface VisitEndProps {
  title: string
  body: string
  anonymous: boolean
  /** The way back, in words, for a visit that may start again: offered while the link is still in the address. */
  again?: string
}

/**
 * The end of a visit. A guest without an account has nowhere else in Sophia to go (the member home would
 * refuse them), so their anonymous session ends and the page says the tab can close. Where the visit may start
 * again, the page offers it in place: the invitation is still in the address bar, and reloading starts over
 * from it.
 */
export function VisitEnd({ title, body, anonymous, again }: VisitEndProps) {
  useEffect(() => {
    if (anonymous) void endGuestSession()
  }, [anonymous])
  const back = again && readJoinToken(window.location.hash) !== null
  return (
    <Centered title={title}>
      <p>{body}</p>
      {back && (
        <button type="button" className="pill" onClick={() => window.location.reload()}>
          {again}
        </button>
      )}
      {anonymous ? <p className="muted">You can close this tab.</p> : <HomeLink />}
    </Centered>
  )
}

/** The tab changes the moment a guest is let in, names the project once they are in, and lets go at the end. */
function guestTitle(projectTitle: string, live: boolean, ended: boolean): string | null {
  if (ended) return null
  return live ? `${projectTitle} · Sophia` : 'You’re let in · Sophia'
}

/** The guest's bar: the mark, the project's title, and who they are here. */
function GuestBar({ live, projectTitle, displayName }: { live: boolean; projectTitle: string; displayName: string }) {
  return (
    <header className="topbar">
      <span className="mark">
        <Mark live={live} />
        <span className="mark-word">Sophia</span>
      </span>
      <span className="crumb-sep" aria-hidden>
        /
      </span>
      <h1 className="project-name">{projectTitle}</h1>
      <span className="topbar-end guest-tag">Guest · {displayName}</span>
    </header>
  )
}

export function GuestRoom({ accessToken, entry, projectTitle, anonymous }: Props) {
  // Each join asks with the session's current token: an admitted guest may join long after knocking.
  const room = useRoomConnection(async () => issueGuestRoomToken(await currentToken(accessToken), entry.id))
  const live = room.status === 'live' || room.status === 'reconnecting'
  const [leaving, setLeaving] = useState(false)
  const [left, setLeft] = useState(false)
  const removed = useRemoved(live, accessToken, entry.id, leaving)
  useDocumentTitle(guestTitle(projectTitle, live, left || removed !== null))
  const leave = async () => {
    setLeaving(true)
    await room.leave()
    setLeft(true)
  }
  if (removed === 'denied') return <TakenOut projectTitle={projectTitle} />
  if (removed === 'blocked') {
    return (
      <VisitEnd
        title="You can’t join this room"
        body={`Someone in “${projectTitle}” took you out of the call and blocked this device from asking again. If that seems wrong, ask whoever invited you.`}
        anonymous={anonymous}
      />
    )
  }
  if (left) {
    return (
      <VisitEnd
        title="You left the room"
        body="To come back, ask again with the invitation link."
        anonymous={anonymous}
        again="Ask to come back"
      />
    )
  }
  return (
    <div className="shell" data-view="studio" data-guest>
      {/* The room everyone else in the call is in. */}
      <RoomBehind />
      {GuestStage && (
        <Suspense fallback={null}>
          <GuestStage inCall={live} />
        </Suspense>
      )}
      <GuestBar live={live} projectTitle={projectTitle} displayName={entry.displayName} />
      {/* Others' raised hands, said to the guest too: every participant hears them (hand-and-sync-announced.md). */}
      <HandSaidLine said={room.handSaid} />
      <RoomStage
        room={{ ...room, leave }}
        snapshot={undefined}
        projectId=""
        identity={{ name: entry.displayName, role: 'guest', token: accessToken }}
        lensBar={null}
        lensBody={null}
        line={{
          text: live ? 'You’re in the room' : 'You’ve been let in',
          note: live ? VOICE_NOTE : 'Your microphone turns on when you join.',
        }}
      />
    </div>
  )
}
