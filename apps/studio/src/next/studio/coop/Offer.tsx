// What a cooperation session offers the loop (VP-08 candidate; SIMULATED): what the person can do with a version Sophia
// made in the background, and the pin she proposes. Both wait for the person: a version is never shown by arriving, and
// nothing is pinned without a confirm.
import { PinNote } from '../../surface/components/PinNote.tsx'
import { SIMULATED } from '../words.ts'
import type { Held, Proposal } from './proposal.ts'
import { HELD_WORDS, PROPOSAL_NOTE, type Edit } from './words.ts'

interface ActionsProps {
  edit: Edit
  /** The name of the version she made, «B3», once it is there. */
  made: string | null
  onView: () => void
  onCompare: () => void
  onSettle: () => void
}

/** Her version, offered: to compare or to view by a press. What came to nothing can only be put away. */
export function EditActions({ edit, made, onView, onCompare, onSettle }: ActionsProps) {
  if (edit.kind === 'none' || edit.kind === 'editing') return null
  if (edit.kind === 'ready' && made !== null) {
    return (
      <>
        <button type="button" className="vn-pill vl-small" data-kind="primary" onClick={onCompare}>
          Compare
        </button>
        <button type="button" className="vn-pill vl-small" onClick={onView}>
          View {made}
        </button>
      </>
    )
  }
  return (
    <button type="button" className="vn-pill vl-small" onClick={onSettle}>
      Dismiss
    </button>
  )
}

export interface ProposedProps {
  proposal: Proposal
  /** The number the pin would have. */
  index: number
  /** «Note field», and «B2»: what she proposes it on. */
  element: string
  label: string
  /** Why it cannot be confirmed now, or null: only on the render it was made about, to an element that render has. */
  held: Held | null
  sending: boolean
  onConfirm: () => void
  onDismiss: () => void
}

function Answer({ held, sending, onConfirm, onDismiss, small }: ProposedProps & { small?: boolean }) {
  const can = held === null
  const size = small ? 'vn-pill vl-small' : 'vn-pill'
  return (
    <div className="vt-row">
      <button
        type="button"
        className={size}
        data-kind="primary"
        aria-disabled={!can || sending}
        onClick={() => can && !sending && onConfirm()}
      >
        {sending ? 'Pinning…' : 'Pin it'}
      </button>
      <button type="button" className={size} onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  )
}

/** Her proposal in the column, as the comment it would be. */
export function Proposed(props: ProposedProps) {
  const { proposal, index, element, label, held } = props
  return (
    <div className="vc-proposal" data-proposal>
      <PinNote
        index={index}
        text={proposal.words}
        author="Sophia"
        versionLabel={`proposed on ${label}`}
        resolved={false}
      />
      <p className="vt-where">
        <span className="vt-tag">{SIMULATED}</span> {PROPOSAL_NOTE} It would be pinned to {element}.
        {held && ` ${HELD_WORDS[held](label)}`}
      </p>
      <Answer {...props} />
    </div>
  )
}

/** Her proposal while a session is live: one line under her turn, with its yes and its no. */
export function ProposedLive(props: ProposedProps) {
  const { proposal, index, element, label, held } = props
  return (
    <div className="vl-propose" data-proposal>
      <p className="vl-propose-what">
        <span className="vl-pend" data-still aria-hidden="true">
          {index}
        </span>
        <span>
          Pin {index} on {element}: “{proposal.words}”. Not pinned yet.
          {held && ` ${HELD_WORDS[held](label)}`}
        </span>
      </p>
      <Answer {...props} small />
    </div>
  )
}
