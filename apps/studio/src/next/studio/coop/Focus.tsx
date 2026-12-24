// Sophia while a session is live (VP-08 candidate; SIMULATED, and it says so): a light bar at the foot of the stage,
// in one of two modes. By voice her light is its centre and its focus, with what is being said under it and no box to
// type in. By text a box takes that place, her light waits small beside it as the way back, and the last turn stands
// above. Either way the stage shows one turn of the talk, and the whole is a press away. Her voice is a recording, the
// microphone is not this browser's, and the clock counts live time.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SophiaLight } from '../../../features/light/SophiaLight.tsx'
import { SIMULATED } from '../words.ts'
import { CollapseSign, ExpandSign, KeysSign } from './icons.tsx'
import type { Mode } from './mode.ts'
import { Heard, Said } from './Said.tsx'
import { clock, type Terms } from './session.ts'
import type { Voice } from './talk.ts'
import { Tipped, TypeBox } from './Type.tsx'
import type { CoopState } from './use-coop.ts'
import { LIVE_STATE, MIC_SHORT, pausedLine, TALK_HIDE, TALK_OPEN, TALK_SHOW, TYPE_INSTEAD } from './words.ts'

/** Her light with what her voice is doing drawn around it: large where it is the focus, small where it waits. */
function Orb({ voice, size }: { voice: Voice; size: 'large' | 'small' }) {
  return (
    <span className="vl-voice" data-voice={voice} data-size={size}>
      <span className="vc-orb">
        <SophiaLight mode={voice} target={null} attention={null} working={voice === 'work'} onPaper />
      </span>
    </span>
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

/** What the session is, said quietly: its state, that it is simulated, its time, the microphone. */
function Now({ coop, terms }: { coop: CoopState; terms: Terms }) {
  const { session } = coop
  const head = useRef<HTMLParagraphElement>(null)
  // The keyboard lands here as the session starts: the press that started it took its own button away.
  useEffect(() => head.current?.focus(), [])
  return (
    <div className="vl-now">
      <p className="vc-state" tabIndex={-1} ref={head}>
        {session.phase === 'paused' ? pausedLine(session, terms) : LIVE_STATE}
      </p>
      <p className="vl-meta">
        <span className="vt-tag">{SIMULATED}</span>
        <span className="vl-clock" data-clock>
          {clock(session.liveMs)}
        </span>
        <span data-mic>{MIC_SHORT}</span>
      </p>
    </div>
  )
}

/** The session's controls, quieter than her: the way to type, the whole talk, Pause and End. The way to type is first,
 * so that when it goes (by text) nothing else moves under the pointer that pressed it. */
function Controls({ coop, talkOpen, onTalk }: Props) {
  const paused = coop.session.phase === 'paused'
  return (
    <div className="vl-wing vl-ctl">
      {coop.mode === 'voice' && (
        <Tipped words={TYPE_INSTEAD} id="vl-tip-type" named>
          <button type="button" className="vl-icon" aria-label={TYPE_INSTEAD} data-to="text" onClick={coop.toText}>
            <KeysSign />
          </button>
        </Tipped>
      )}
      <Tipped words={talkOpen ? TALK_HIDE : TALK_SHOW} id="vl-tip-talk" named>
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
      </Tipped>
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

/** The one turn on the stage, and what she proposes under it. */
function Talk({ coop, talkOpen, onTalk, children }: Props) {
  const { turn, session, mode } = coop
  const sinceMs = turn ? session.liveMs - turn.atMs : 0
  return (
    <div className="vl-said">
      {talkOpen ? (
        <p className="vl-turn vl-turn-open">{TALK_OPEN}</p>
      ) : (
        <Said turn={turn} sinceMs={sinceMs} stream={mode === 'voice'} onTalk={onTalk} />
      )}
      {!talkOpen && children}
      {/* With the card open the card is the log that is read: the talk is never read out twice. */}
      {!talkOpen && <Heard turns={coop.turns} />}
    </div>
  )
}

/** The keyboard follows a change of mode: into the box by text, onto the way back to it by voice. */
function useModeFocus(mode: Mode) {
  const bar = useRef<HTMLElement>(null)
  const was = useRef(mode)
  useEffect(() => {
    if (was.current === mode) return
    was.current = mode
    bar.current?.querySelector<HTMLElement>(mode === 'text' ? '.vl-box' : '[data-to="text"]')?.focus()
  }, [mode])
  return bar
}

export function LiveBar(props: Props) {
  const { coop, terms, voice } = props
  const { mode } = coop
  const bar = useModeFocus(mode)
  // What is in the box is kept while the person is by voice: coming back, it is as they left it.
  const [draft, setDraft] = useState('')
  return (
    <section
      className="vl-bar"
      aria-label="Live with Sophia"
      data-coop-live
      data-phase={coop.session.phase}
      data-mode={mode}
      ref={bar}
    >
      <Now coop={coop} terms={terms} />
      <div className="vl-centre">
        {mode === 'voice' && <Orb voice={voice} size="large" />}
        <Talk {...props} />
        {mode === 'text' && (
          <TypeBox
            draft={draft}
            onDraft={setDraft}
            onSend={coop.type}
            onVoice={coop.toVoice}
            orb={<Orb voice={voice} size="small" />}
          />
        )}
      </div>
      <Controls {...props} />
    </section>
  )
}
