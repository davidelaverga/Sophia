// A cooperation session under way (VP-08 candidate). SIMULATED, and it says so: what Sophia says is a recording, the
// microphone is not this browser's, and the clock counts toward a budget that ends the session in words.
import { SIMULATED } from '../words.ts'
import type { Terms } from './session.ts'
import type { CoopState } from './use-coop.ts'
import { clockLine, MIC_NOTE, pausedLine } from './words.ts'

export function Live({ coop, terms }: { coop: CoopState; terms: Terms }) {
  const { session, caption } = coop
  const paused = session.phase === 'paused'
  return (
    <div className="vc-live" data-coop-live>
      <p className="vc-state">
        <span className="vc-dot" data-on={!paused} aria-hidden />
        {paused ? pausedLine(session, terms) : 'Live with Sophia'} <span className="vt-tag">{SIMULATED}</span>
      </p>
      <p className="vc-caption" aria-live="polite" data-caption>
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
