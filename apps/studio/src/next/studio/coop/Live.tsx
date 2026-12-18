// A cooperation session under way (VP-08 candidate). SIMULATED, and it says so: what Sophia says is a recording, the
// microphone is not this browser's, and the clock counts toward a budget that ends the session in words.
import type { RefObject } from 'react'
import { SIMULATED } from '../words.ts'
import type { Terms } from './session.ts'
import type { CoopState } from './use-coop.ts'
import { clockLine, MIC_NOTE, pausedLine } from './words.ts'

interface Props {
  coop: CoopState
  terms: Terms
  /** Where the keyboard lands as the session starts. */
  head: RefObject<HTMLParagraphElement | null>
}

export function Live({ coop, terms, head }: Props) {
  const { session, caption } = coop
  const paused = session.phase === 'paused'
  return (
    <div className="vc-live" data-coop-live>
      <p className="vc-state" tabIndex={-1} ref={head}>
        <span className="vc-dot" data-on={!paused} aria-hidden />
        {paused ? pausedLine(session, terms) : 'Live with Sophia'} <span className="vt-tag">{SIMULATED}</span>
      </p>
      {/* Read out once each time she says something new: the clock beside it changes every second and is not. */}
      <p className="vc-caption" aria-live="polite" aria-atomic data-caption>
        {caption ?? 'Sophia is listening.'}
      </p>
      <p className="vc-clock" data-clock>
        {clockLine(session, terms)}
      </p>
      <p className="vt-note" data-mic>
        {MIC_NOTE}
      </p>
      <div className="vt-row">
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
    </div>
  )
}
