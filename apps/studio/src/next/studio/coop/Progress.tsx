// What Sophia is doing in the background, small (VP-08 candidate; SIMULATED): one element near the top of the design
// that shows only her state now, in plain words with its sign in front. Each next step takes the place of the last, and
// then what the edit came to. The element is the button that opens the whole of it as a card beside the design; what
// can be done with a version she made stands next to it, never inside it.
import type { ReactNode } from 'react'
import { SIMULATED } from '../words.ts'
import { MoreSign, StepSign } from './icons.tsx'
import type { Now } from './talk.ts'
import { activityName, type Edit } from './words.ts'

interface Props {
  edit: Edit
  /** Her latest step, or what the edit came to. */
  now: Now
  /** Rides on the frame's top edge: only while a session is live and one version is on screen. */
  float: boolean
  onExpand: () => void
  /** What the person can do with what she made. */
  children?: ReactNode
}

export function Progress({ edit, now, float, onExpand, children }: Props) {
  return (
    <div className="vl-chip" data-edit={edit.kind} data-float={float}>
      {/* What is read out as her state changes: its words alone, not the button's name, the tag or the presses. */}
      <span className="vl-sr" role="status" data-state-read>
        {now.words}
      </span>
      <button
        type="button"
        className="vl-state"
        aria-label={activityName(now.words)}
        aria-expanded={false}
        data-opens="activity"
        onClick={onExpand}
      >
        <span className="vl-mark" data-kind={now.kind} data-state={edit.kind === 'editing' ? 'now' : 'end'}>
          <StepSign kind={now.kind} />
        </span>
        {/* Keyed by its words: a new step is a new line, drawn in over the one it replaces. */}
        <span className="vl-step" key={now.words} data-step>
          {now.words}
        </span>
        <span className="vl-more">
          <MoreSign />
        </span>
      </button>
      <span className="vl-sim">{SIMULATED}</span>
      {children}
    </div>
  )
}
