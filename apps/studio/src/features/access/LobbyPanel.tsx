// The lobby, seen from the room: who is waiting to come in and, for editors and admins, the answer.
// Declining is for now: the guest may ask again in a minute, and "Let in instead" takes back a slip at once.
// Blocking is for good, asks first, and is offered to those who keep asking (the Invite sheet can block or
// unblock anyone). With several waiting, one click answers them all. The list is the snapshot's, so every
// member sees it change. A new knock chimes for those who can answer, and notifies while the tab is hidden
// (knock-alert.md).
import { useEffect, useRef, useState } from 'react'
import type { LobbyEntry } from '@sophia/contracts'
import { Button, ConfirmButton } from '@sophia/ui'
import type { Identity } from '../../app/dev-identity.ts'
import { knockNote } from './access-view.ts'
import { keptAfter, nextExpiry, undoable, type Declined } from './lobby-undo.ts'
import { useLobbyDecision } from './useAccess.ts'
import { lasted } from '../../app/time-words.ts'
import { useNow } from '../../app/use-now.ts'
import { WAY } from '../../app/way.ts'
import { initialOf } from '../../app/profile.ts'
import { useKnockAlert } from './useKnockAlert.ts'

interface Props {
  projectId: string
  identity: Identity
  /** Who is at the door; undefined until the snapshot is read (those waiting before it are not news). */
  lobby: readonly LobbyEntry[] | undefined
  canDecide: boolean
  /** The project's title, for a knock's notification. */
  projectTitle: string | undefined
}

/** How long they have waited: "just now", then "5 min" (app/time-words.ts). */
function waitedFor(requestedAt: string, now: number): string {
  const waited = now - Date.parse(requestedAt)
  return waited < 60_000 ? 'just now' : lasted(waited)
}

/**
 * The people declined here whose decline still holds (lobby-undo.ts): a slip is one click from undone until they could
 * ask again on their own, a minute on, or until they ask again, leave, or are let in. The clock wakes the panel when
 * the next one's minute is up.
 */
function useJustDeclined(
  lobby: readonly LobbyEntry[] | undefined,
  decide: (entries: readonly LobbyEntry[], decision: 'deny') => Promise<readonly string[]>,
) {
  const [declined, setDeclined] = useState<readonly Declined[]>([])
  const [now, setNow] = useState(() => Date.now())
  const clock = Math.max(now, Date.now())
  // Past the last minute, nothing is left to wake for: no timer runs while the panel stays mounted.
  const at = nextExpiry(declined, clock)
  // Woken when the next one's minute is up; woken early (a timer a little ahead), it waits again.
  useEffect(() => {
    if (at === null) return undefined
    const t = setTimeout(() => setNow(Date.now()), Math.max(0, at - Date.now()) + 1)
    return () => clearTimeout(t)
  }, [at, now])
  const shown = undoable(declined, lobby, clock).map((d) => d.entry)
  return {
    declined: shown,
    /**
     * Declined at once; those a Decline doesn't get through give them back their row and its answers, the ones it did
     * keep their undo (keptAfter).
     */
    decline: (entries: readonly LobbyEntry[]) => {
      setDeclined(entries.map((entry) => ({ entry, at: Date.now() })))
      void decide(entries, 'deny').then((went) => setDeclined((was) => keptAfter(was, entries, went)))
    },
    clear: () => setDeclined([]),
  }
}

export function LobbyPanel({ projectId, identity, lobby, canDecide, projectTitle = '' }: Props) {
  const now = useNow(30_000)
  const { busy, error, decide } = useLobbyDecision(projectId, identity)
  const just = useJustDeclined(lobby, decide)
  const declined = just.declined
  const waiting = (lobby ?? []).filter((e) => e.status === 'waiting' && !declined.some((d) => d.id === e.id))
  useKnockAlert(waiting, { projectId, projectTitle, canDecide, loaded: lobby !== undefined })
  if (waiting.length === 0 && declined.length === 0) return null
  const decline = just.decline
  return (
    <aside className="lobby arrive" aria-label="Waiting to come in">
      <LobbyHead
        names={waiting.map((e) => e.displayName).join(', ') || null}
        count={waiting.length}
        canDecide={canDecide}
        busy={busy}
        onDeclineAll={() => decline(waiting)}
        onAdmitAll={() => void decide(waiting, 'admit')}
      />
      {waiting.length > 0 && (
        <ul>
          {waiting.map((e) => (
            <LobbyRow
              key={e.id}
              entry={e}
              now={now}
              answer={
                canDecide
                  ? {
                      busy,
                      onAdmit: () => void decide([e], 'admit'),
                      onDecline: () => decline([e]),
                      onBlock: () => void decide([e], 'block'),
                    }
                  : null
              }
            />
          ))}
        </ul>
      )}
      {declined.length > 0 && (
        <Undo
          declined={declined}
          onLetIn={() => {
            just.clear()
            void decide(declined, 'admit')
          }}
        />
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </aside>
  )
}

interface HeadProps {
  /** Who waits, by name, for the status a screen reader hears. */
  names: string | null
  count: number
  canDecide: boolean
  busy: boolean
  onDeclineAll: () => void
  onAdmitAll: () => void
}

/** On the pilot what they want is said: «at the door» of what was asked by everyone. */
const atTheDoor = (count: number): string =>
  WAY
    ? count === 1
      ? 'Wants to join the call'
      : `${String(count)} want to join the call`
    : count === 1
      ? 'At the door'
      : `${String(count)} at the door`

function LobbyHead({ names, count, canDecide, busy, onDeclineAll, onAdmitAll }: HeadProps) {
  // Where the focus goes when a press it held goes (the notify offer).
  const title = useRef<HTMLParagraphElement>(null)
  if (count === 0) return null
  return (
    <>
      <div className="lobby-head">
        <p ref={title} className="lobby-title" role="status" tabIndex={-1}>
          {atTheDoor(count)}
          {/* The rows name them to the eye; the status, heard alone, names who waits too. */}
          {names && <span className="sr-only">: {names}</span>}
        </p>
        {canDecide && count > 1 && (
          <span className="lobby-all">
            <button type="button" className="ghost" disabled={busy} onClick={onDeclineAll}>
              Decline all
            </button>
            <button type="button" className="ghost" disabled={busy} onClick={onAdmitAll}>
              Let in all
            </button>
          </span>
        )}
      </div>
      {!canDecide && <p className="lobby-note">An editor or admin can let them in.</p>}
      {canDecide && <NotifyOffer onAsked={() => title.current?.focus()} />}
    </>
  )
}

/** While notifications have never been asked for, one offer to hear of the next knock in another tab. */
/** Where a dismissed prompt is remembered on this device: the browser's choice stays «default», and the offer away. */
const NOTIFY_ASKED = 'sophia.knock.notify.asked'

const askedBefore = () => {
  try {
    return localStorage.getItem(NOTIFY_ASKED) === '1'
  } catch {
    return false
  }
}

const rememberAsked = () => {
  try {
    localStorage.setItem(NOTIFY_ASKED, '1')
  } catch {
    // Storage refused: the offer may come back after a reload, nothing worse.
  }
}

/**
 * The offer to be notified of knocks, asked once; pressed, it goes and hands the focus back (`onAsked`). Blocked (the
 * answer, or the site's setting since the door opened), it says where knocks show instead, in a polite live region
 * that is there before it has anything to say, so it is heard (docs/plans/dictation-and-notify-said.md); granted or
 * left unmade, nothing. Not `role="status"`: the door's title is its one status.
 */
function NotifyOffer({ onAsked }: { onAsked: () => void }) {
  const [asked, setAsked] = useState(
    () => typeof Notification === 'undefined' || Notification.permission !== 'default' || askedBefore(),
  )
  const [blocked, setBlocked] = useState(false)
  return (
    <>
      {!asked && (
        <button
          type="button"
          className="text-button lobby-notify"
          onClick={() => {
            setAsked(true)
            onAsked()
            // Asked once, the browser's answer is final here, even a prompt closed with no choice (Codex P2 on #362).
            rememberAsked()
            // An old browser's callback form answers nothing here, and one that fails says nothing either.
            void Promise.resolve(Notification.requestPermission())
              .then((answer) => setBlocked(answer === 'denied'))
              .catch(() => undefined)
          }}
        >
          Notify me when someone knocks
        </button>
      )}
      <p className="lobby-note lobby-said" aria-live="polite" aria-atomic="true">
        {blocked && 'Notifications are blocked in this browser, so knocks show only here.'}
      </p>
    </>
  )
}

interface Answer {
  busy: boolean
  onAdmit: () => void
  onDecline: () => void
  onBlock: () => void
}

/** One person at the door. Block appears once they have asked more than once, and asks before it acts. */
function LobbyRow({ entry, now, answer }: { entry: LobbyEntry; now: number; answer: Answer | null }) {
  const asked = knockNote(entry.knocks)
  return (
    <li>
      <span className="lobby-face" aria-hidden>
        {initialOf(entry.displayName, '')}
      </span>
      <span className="lobby-who">
        <span className="lobby-name">{entry.displayName}</span>
        <span className="lobby-wait">
          {asked && `${asked} · `}
          {waitedFor(entry.requestedAt, now)}
        </span>
      </span>
      {answer && (
        <span className="lobby-actions">
          {entry.knocks > 1 && (
            <ConfirmButton
              label="Block"
              warning="They can’t ask again from this device."
              confirm="Block"
              disabled={answer.busy}
              onConfirm={answer.onBlock}
            />
          )}
          {/* The kit's quiet press at its 28 px, as tall as Let in beside it (docs/plans/room-phone-floor.md). */}
          <Button kind="ghost" className="lobby-decline" disabled={answer.busy} onClick={answer.onDecline}>
            Decline
          </Button>
          <button type="button" className="pill warm" disabled={answer.busy} onClick={answer.onAdmit}>
            Let in
          </button>
        </span>
      )}
    </li>
  )
}

function Undo({ declined, onLetIn }: { declined: readonly LobbyEntry[]; onLetIn: () => void }) {
  const [only] = declined
  const who = declined.length === 1 && only ? only.displayName : `${declined.length} people`
  return (
    <p className="lobby-undo" role="status">
      Declined {who}. They can ask again in a minute.{' '}
      <button type="button" className="text-button" onClick={onLetIn}>
        Let in instead
      </button>
    </p>
  )
}
