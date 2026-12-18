// Sophia while a session is live (VP-08 candidate; SIMULATED, and it says so): a light bar at the foot of the stage, her
// light at its centre, the last thing said on one side and the session on the other. Of the talk it shows one turn: the
// whole is a press away. Her voice is a recording, the microphone is not this browser's, and the clock counts live time.
import { useEffect, useRef, type ReactNode } from 'react'
import { SophiaLight } from '../../../features/light/SophiaLight.tsx'
import { SIMULATED } from '../words.ts'
import { CollapseSign, ExpandSign } from './icons.tsx'
import { clock, type Terms } from './session.ts'
import { WHO, type Turn, type Voice } from './talk.ts'
import type { CoopState } from './use-coop.ts'
import { LISTENING, LIVE_STATE, MIC_SHORT, pausedLine, TALK_HIDE, TALK_OPEN, TALK_SHOW } from './words.ts'

/** Her light with what her voice is doing drawn around it. */
function Orb({ voice }: { voice: Voice }) {
  return (
    <div className="vl-voice" data-voice={voice}>
      <div className="vc-orb">
        <SophiaLight mode={voice} target={null} attention={null} working={voice === 'work'} onPaper />
      </div>
    </div>
  )
}

/** The one turn the stage shows. Read out once each time it changes: the clock beside it changes every second and is not. */
function LastTurn({ turn }: { turn: Turn | null }) {
  return (
    <p className="vl-turn" aria-live="polite" aria-atomic data-turn data-who={turn?.who ?? 'sophia'} data-caption>
      {turn && (
        <span className="vl-who">
          {WHO[turn.who]}
          {turn.who === 'you' && ` · ${SIMULATED.toLowerCase()}`}
        </span>
      )}{' '}
      <span className="vl-words" key={turn ? `${String(turn.atMs)} ${turn.who}` : 'none'}>
        {turn ? turn.words : LISTENING}
      </span>
    </p>
  )
}

interface Props {
  coop: CoopState
  terms: Terms
  voice: Voice
  /** The whole conversation is open beside the design. */
  talkOpen: boolean
  onTalk: () => void
  /** What she proposes, while she proposes it: it stands with her turn. */
  children?: ReactNode
}

function Session({ coop, terms }: { coop: CoopState; terms: Terms }) {
  const { session } = coop
  const paused = session.phase === 'paused'
  const head = useRef<HTMLParagraphElement>(null)
  // The keyboard lands here as the session starts: the press that started it took its own button away.
  useEffect(() => head.current?.focus(), [])
  return (
    <div className="vl-wing vl-ctl">
      <div className="vl-now">
        <p className="vc-state" tabIndex={-1} ref={head}>
          {paused ? pausedLine(session, terms) : LIVE_STATE}
        </p>
        <p className="vl-meta">
          <span className="vt-tag">{SIMULATED}</span>
          <span className="vl-clock" data-clock>
            {clock(session.liveMs)}
          </span>
          <span data-mic>{MIC_SHORT}</span>
        </p>
      </div>
      <button
        type="button"
        className="vn-pill"
        data-kind={paused ? 'primary' : undefined}
        onClick={paused ? coop.resume : coop.pause}
      >
        {paused ? 'Resume' : 'Pause'}
      </button>
      <button type="button" className="vn-pill" onClick={coop.end}>
        End
      </button>
    </div>
  )
}

export function LiveBar({ coop, terms, voice, talkOpen, onTalk, children }: Props) {
  return (
    <section className="vl-bar" aria-label="Live with Sophia" data-coop-live data-phase={coop.session.phase}>
      <div className="vl-wing vl-said">
        {talkOpen ? <p className="vl-turn vl-turn-open">{TALK_OPEN}</p> : <LastTurn turn={coop.turn} />}
        <button
          type="button"
          className="vl-icon"
          aria-label={talkOpen ? TALK_HIDE : TALK_SHOW}
          aria-expanded={talkOpen}
          data-opens="talk"
          onClick={onTalk}
        >
          {talkOpen ? <CollapseSign /> : <ExpandSign />}
        </button>
        {!talkOpen && children}
      </div>
      <Orb voice={voice} />
      <Session coop={coop} terms={terms} />
    </section>
  )
}
