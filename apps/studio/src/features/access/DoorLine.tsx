// Who is at the door, on the foot of the place one is in, beside the call they want to be in (docs/plans/nothing-over-the-page.md): one line with the
// answers on it, and nothing over the page. With several, or with more to say of one, all of it comes out of the foot once it is asked for.
import { useEffect, useId, useRef, useState } from 'react'
import type { LobbyEntry } from '@sophia/contracts'
import { ConfirmButton, Icon, Tip } from '@sophia/ui'
import { initialOf } from '../../app/profile.ts'
import { useMedia } from '../../app/useMedia.ts'
import { knockNote } from './access-view.ts'
import { DoorInLine } from './DoorInLine.tsx'
import { useNotifyOffer } from './notify-offer.ts'
import { waitedFor } from './waited.ts'
import './door-line.css'

interface Answers {
  busy: boolean
  letIn: (who: readonly LobbyEntry[]) => void
  /** Those declined just now. */
  letInAfterAll: () => void
  decline: (who: readonly LobbyEntry[]) => void
  block: (who: LobbyEntry) => void
}

export interface DoorLineProps {
  waiting: readonly LobbyEntry[]
  /** Those declined here just now, who can still be let in. */
  declined: readonly LobbyEntry[]
  now: number
  canDecide: boolean
  answers: Answers
  /** Why the last answer didn't go. */
  error: string | null
}

const FACES = 3
const Faces = ({ who }: { who: readonly LobbyEntry[] }) => (
  <span className="door-faces" aria-hidden>
    {who.slice(0, FACES).map((e) => (
      <span key={e.id} className="door-face">
        {initialOf(e.displayName, '')}
      </span>
    ))}
  </span>
)

/** How long, once it is some time, and that they asked before. */
function moreOf(entry: LobbyEntry, now: number): string | null {
  const waited = waitedFor(entry.requestedAt, now)
  return [knockNote(entry.knocks), waited === 'just now' ? null : waited].filter(Boolean).join(' · ') || null
}

const declinedOf = (declined: readonly LobbyEntry[]): string =>
  `Declined ${declined.length === 1 && declined[0] ? declined[0].displayName : `${String(declined.length)} people`}.`

/** What the line says: the last thing that happened at the door. */
function saysOf({ waiting, declined, canDecide, error }: DoorLineProps): { who: string | null; says: string } {
  const [first] = waiting
  if (error) return { who: null, says: error }
  if (!first) return { who: null, says: `${declinedOf(declined)} They can ask again in a minute.` }
  const [who, says] =
    waiting.length === 1 ? [first.displayName, 'wants to join'] : [`${String(waiting.length)} people`, 'want to join']
  return { who, says: canDecide ? says : `${says}. An editor can let them in.` }
}

function Presses({
  who,
  busy,
  letIn,
  decline,
}: Pick<Answers, 'busy' | 'letIn' | 'decline'> & { who: readonly LobbyEntry[] }) {
  const several = who.length > 1
  return (
    <span className="door-acts">
      {/* Of several it is with each of them: the line has the answer most give. */}
      {!several && (
        <button type="button" className="ghost" disabled={busy} onClick={() => decline(who)}>
          Decline
        </button>
      )}
      <button type="button" className="pill warm" disabled={busy} onClick={() => letIn(who)}>
        {several ? 'Let in all' : 'Let in'}
      </button>
    </span>
  )
}

/** Each of them with their own answers; whoever keeps asking can be blocked, which asks first. */
function Each({ entry, now, answers }: { entry: LobbyEntry; now: number; answers: Answers }) {
  const more = moreOf(entry, now)
  return (
    <li>
      <Faces who={[entry]} />
      <span className="door-one">
        <b>{entry.displayName}</b>
        {more && <span className="door-more">{more}</span>}
      </span>
      {entry.knocks > 1 && (
        <ConfirmButton
          label="Block"
          warning="They can’t ask again from this device."
          confirm="Block"
          disabled={answers.busy}
          onConfirm={() => answers.block(entry)}
        />
      )}
      <Presses who={[entry]} {...answers} />
    </li>
  )
}

/** The offer to be told of the next one in another tab, once: a bell, beside what it is about. */
function Bell({ offer }: { offer: ReturnType<typeof useNotifyOffer> }) {
  const said = 'Notify me when someone knocks'
  if (!offer.offered) return null
  return (
    <button type="button" className="round has-tip" aria-label={said} onClick={offer.ask}>
      <Icon name="bell" />
      <Tip label={said} />
    </button>
  )
}

/** What the line does: answers whoever waits, or takes back what was just answered. */
const Acts = ({ waiting, canDecide, answers }: DoorLineProps) =>
  waiting.length === 0 ? <After {...answers} /> : canDecide && <Presses who={waiting} {...answers} />

const After = ({ letInAfterAll }: Pick<Answers, 'letInAfterAll'>) => (
  <span className="door-acts">
    <button type="button" className="ghost" onClick={letInAfterAll}>
      Let in instead
    </button>
  </span>
)

/** All of them, each with their own answers, and the ones that were declined just now; it comes out of the foot. */
function All({ id, waiting, declined, now, answers }: DoorLineProps & { id: string }) {
  return (
    <ul id={id} className="door-list">
      {waiting.map((e) => (
        <Each key={e.id} entry={e} {...{ now, answers }} />
      ))}
      {waiting.length > 1 && (
        <li className="door-none">
          <button type="button" className="ghost" disabled={answers.busy} onClick={() => answers.decline(waiting)}>
            Decline all
          </button>
        </li>
      )}
      {declined.length > 0 && (
        <li>
          <span className="door-one">{declinedOf(declined)}</span>
          <After {...answers} />
        </li>
      )}
    </ul>
  )
}

/** Whether there is more of them than the line has. */
const hasMore = ({ waiting, declined, canDecide }: DoorLineProps): boolean =>
  canDecide && waiting.length > 0 && (waiting.length + declined.length > 1 || waiting.some((e) => e.knocks > 1))

function Says({ blocked, ...props }: DoorLineProps & { blocked: boolean }) {
  const { waiting, now } = props
  const [first] = waiting
  const { who, says } = saysOf(props)
  const more = first && waiting.length === 1 ? moreOf(first, now) : null
  return (
    <>
      <Faces who={waiting} />
      <p className="door-says" role="status">
        {blocked ? (
          'Notifications are blocked in this browser, so knocks show only here.'
        ) : (
          <>
            {who && <b>{who}</b>} {says}
          </>
        )}
        {waiting.length > 1 && <span className="sr-only">: {waiting.map((e) => e.displayName).join(', ')}</span>}
      </p>
      {more && <span className="door-more">{more}</span>}
    </>
  )
}

/** Escape is the list's while it is out, wherever the focus went as one of them was answered. */
function usePutAway(on: boolean, away: () => void) {
  const latest = useRef(away)
  useEffect(() => {
    latest.current = away
  })
  useEffect(() => {
    if (!on) return undefined
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      e.stopPropagation()
      latest.current()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [on])
}

const PHONE = '(max-width: 600px)'
export function DoorLine(props: DoorLineProps) {
  return useMedia(PHONE) ? <DoorInLine {...props} /> : <DoorOnFoot {...props} />
}

function DoorOnFoot(props: DoorLineProps) {
  const offer = useNotifyOffer()
  const list = useId()
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const has = hasMore(props)
  const shows = has && open
  usePutAway(shows, () => {
    setOpen(false)
    opener.current?.focus()
  })
  return (
    <div className="door" role="group" aria-label="Waiting to come in">
      <Says {...props} blocked={offer.blocked} />
      {has && (
        <button
          ref={opener}
          type="button"
          className="round"
          aria-label="See who"
          aria-expanded={shows}
          aria-controls={list}
          onClick={() => setOpen(!open)}
        >
          <Icon name="chevron" />
        </button>
      )}
      {props.canDecide && <Bell offer={offer} />}
      <Acts {...props} />
      {shows && <All id={list} {...props} />}
    </div>
  )
}
