// What Sophia is doing in the background, small (VP-08 candidate; SIMULATED): one element near the top of the design
// that shows only her latest step, each next one in the place of the last, and then what the edit came to. The whole of
// it is one press away, as a card beside the design.
import type { ReactNode } from 'react'
import { SIMULATED } from '../words.ts'
import { ExpandSign } from './icons.tsx'
import { ACTIVITY_SHOW, type Edit } from './words.ts'

interface Props {
  edit: Edit
  /** Her latest step, or what the edit came to. */
  line: string
  /** Rides on the frame's top edge: only while a session is live and one version is on screen. */
  float: boolean
  onExpand: () => void
  /** What the person can do with what she made. */
  children?: ReactNode
}

export function Progress({ edit, line, float, onExpand, children }: Props) {
  return (
    <div className="vl-chip" role="status" data-edit={edit.kind} data-float={float}>
      <span className="vl-busy" data-on={edit.kind === 'editing'} aria-hidden="true" />
      <span className="vt-tag">{SIMULATED}</span>
      {/* Keyed by its words: a new step is a new line, drawn in over the one it replaces. */}
      <span className="vl-step" key={line} data-step>
        {line}
      </span>
      {children}
      <button
        type="button"
        className="vl-icon"
        aria-label={ACTIVITY_SHOW}
        aria-expanded={false}
        data-opens="activity"
        onClick={onExpand}
      >
        <ExpandSign />
      </button>
    </div>
  )
}
