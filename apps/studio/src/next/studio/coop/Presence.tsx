// Sophia on the Build stage (VP-08 candidate): her light, one line saying what she is doing for this design, and the
// one press that asks to work live with her. That press shows its terms before anything starts.
import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react'
import { SophiaLight } from '../../../features/light/SophiaLight.tsx'
import type { LightMode } from '../../../features/light/engine.ts'
import { SIMULATED } from '../words.ts'
import { Live } from './Live.tsx'
import type { Phase } from './session.ts'
import type { CoopState } from './use-coop.ts'
import {
  COOP_CREDIT,
  COOP_GONE,
  COOP_MORE,
  COOP_MORE_COMING,
  COOP_MORE_HREF,
  COOP_NOT_SERVED,
  COOP_PILL,
  COOP_SIMULATED,
  COOP_UNREAD,
  COOP_WHAT,
  endedLine,
  IN_CALL,
} from './words.ts'

/**
 * Where the keyboard is as the panel changes under it: on the terms as they open, on the session as it starts, and back
 * on the way in when the terms close or the session ends. Each press here takes its own button away, and a focus left
 * on nothing would put a keyboard or a screen reader back at the top of the page.
 */
function useFocusFollows(phase: Phase) {
  const pill = useRef<HTMLButtonElement>(null)
  const terms = useRef<HTMLHeadingElement>(null)
  const live = useRef<HTMLParagraphElement>(null)
  const was = useRef(phase)
  useEffect(() => {
    const before = was.current
    was.current = phase
    if (before === phase) return
    if (phase === 'asking') terms.current?.focus()
    else if (phase === 'live' && before === 'asking') live.current?.focus()
    else if (phase === 'off' || phase === 'ended') pill.current?.focus()
  }, [phase])
  return { pill, terms, live }
}

interface TermsProps {
  head: RefObject<HTMLHeadingElement | null>
  onStart: () => void
  onNotNow: () => void
}

/** What is said about cost before a session starts: one line, and where to read more. */
function CreditNote() {
  return (
    <p className="vt-note" data-coop-credit>
      {COOP_CREDIT} {COOP_MORE_HREF ? <a href={COOP_MORE_HREF}>{COOP_MORE}</a> : COOP_MORE_COMING}
    </p>
  )
}

function TermsCard({ head, onStart, onNotNow }: TermsProps) {
  const title = useId()
  return (
    <div className="vc-terms" role="group" aria-labelledby={title} data-coop-terms>
      <h3 id={title} className="vc-terms-title" tabIndex={-1} ref={head}>
        {COOP_PILL} <span className="vt-tag">{SIMULATED}</span>
      </h3>
      <p className="vt-note">{COOP_WHAT}</p>
      <CreditNote />
      <p className="vt-note">{COOP_SIMULATED}</p>
      <div className="vt-row">
        <button type="button" className="vn-pill" data-kind="primary" onClick={onStart}>
          Start
        </button>
        <button type="button" className="vn-pill" onClick={onNotNow}>
          Not now
        </button>
      </div>
    </div>
  )
}

/** The way in, or why there is none here. */
function Entrance({ coop, pill }: { coop: CoopState; pill: RefObject<HTMLButtonElement | null> }) {
  const note = useId()
  if (coop.coop === undefined) return null
  if (!coop.coop) {
    return (
      <p className="vt-note" role="status" data-coop-none>
        {coop.session.why === 'gone' ? COOP_GONE : coop.unread ? COOP_UNREAD : COOP_NOT_SERVED}
      </p>
    )
  }
  return (
    <>
      {coop.session.phase === 'ended' && (
        <p className="vt-note" role="status" data-coop-ended>
          {endedLine(coop.session, coop.coop.terms)}
        </p>
      )}
      <button type="button" className="vn-pill vn-room vc-enter" aria-describedby={note} onClick={coop.ask} ref={pill}>
        {COOP_PILL}
      </button>
      <p id={note} className="vt-note">
        She sees this version and talks with you while she edits. {COOP_CREDIT}
      </p>
    </>
  )
}

interface Props {
  coop: CoopState
  line: string
  mode: LightMode
  /** The person is in the room's call now. */
  inCall: boolean
  onRoom: () => void
  /** What she proposes, while she proposes it: it stands with her, where the talk is. */
  children?: ReactNode
}

export function Presence({ coop, line, mode, inCall, onRoom, children }: Props) {
  const { session } = coop
  const terms = coop.coop?.terms
  const focus = useFocusFollows(session.phase)
  return (
    <section className="vt-card vc-card" aria-label="Sophia" data-coop={session.phase}>
      <div className="vc-top">
        <div className="vc-orb">
          <SophiaLight mode={mode} target={null} attention={null} working={mode === 'work'} onPaper />
        </div>
        <div className="vc-who">
          <h2 className="vt-head">Sophia</h2>
          <p className="vc-line" role="status" data-sophia-line>
            {line}
          </p>
        </div>
      </div>
      {inCall && (
        <p className="vt-note vc-call" data-in-call>
          {IN_CALL}{' '}
          <button type="button" className="vn-pill" onClick={onRoom}>
            Back to the room
          </button>
        </p>
      )}
      {session.phase === 'asking' && terms ? (
        <TermsCard head={focus.terms} onStart={coop.start} onNotNow={coop.notNow} />
      ) : (session.phase === 'live' || session.phase === 'paused') && terms ? (
        <Live coop={coop} terms={terms} head={focus.live} />
      ) : (
        <Entrance coop={coop} pill={focus.pill} />
      )}
      {children}
    </section>
  )
}
