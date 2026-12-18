// Sophia on the Build stage (VP-08 candidate): her light, one line saying what she is doing for this design, and the
// one press that asks to work live with her. That press shows its terms before anything starts.
import { useId, type ReactNode } from 'react'
import { SophiaLight } from '../../../features/light/SophiaLight.tsx'
import type { LightMode } from '../../../features/light/engine.ts'
import { SIMULATED } from '../words.ts'
import { Live } from './Live.tsx'
import type { Terms } from './session.ts'
import type { CoopState } from './use-coop.ts'
import {
  COOP_NOT_SERVED,
  COOP_PILL,
  COOP_SIMULATED,
  COOP_UNREAD,
  COOP_WHAT,
  endedLine,
  IN_CALL,
  termRows,
} from './words.ts'

function TermsCard({ terms, onStart, onNotNow }: { terms: Terms; onStart: () => void; onNotNow: () => void }) {
  const title = useId()
  return (
    <div className="vc-terms" role="group" aria-labelledby={title} data-coop-terms>
      <h3 id={title} className="vc-terms-title">
        {COOP_PILL} <span className="vt-tag">{SIMULATED}</span>
      </h3>
      <p className="vt-note">{COOP_WHAT}</p>
      <dl className="vc-rows">
        {termRows(terms).map(([name, value]) => (
          <div key={name} className="vc-row">
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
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
function Entrance({ coop }: { coop: CoopState }) {
  const note = useId()
  if (coop.coop === undefined) return null
  if (!coop.coop) {
    return (
      <p className="vt-note" role="status" data-coop-none>
        {coop.unread ? COOP_UNREAD : COOP_NOT_SERVED}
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
      <button type="button" className="vn-pill vn-room vc-enter" aria-describedby={note} onClick={coop.ask}>
        {COOP_PILL}
      </button>
      <p id={note} className="vt-note">
        She sees this version and talks with you while she edits. You see the cost before anything starts.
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
        <TermsCard terms={terms} onStart={coop.start} onNotNow={coop.notNow} />
      ) : (session.phase === 'live' || session.phase === 'paused') && terms ? (
        <Live coop={coop} terms={terms} />
      ) : (
        <Entrance coop={coop} />
      )}
      {children}
    </section>
  )
}
