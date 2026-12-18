// What a cooperation session offers the loop (VP-08 candidate; SIMULATED): the strip over the stage while Sophia edits
// in the background and when her version is there, and the pin she proposes. Both wait for the person: a version is
// never shown by arriving, and nothing is pinned without a confirm.
import { PinNote } from '../../surface/components/PinNote.tsx'
import { SIMULATED } from '../words.ts'
import type { Proposal } from './proposal.ts'
import { EDIT_FAILED, EDIT_UNAVAILABLE, PROPOSAL_NOTE, type Edit } from './words.ts'

interface StripProps {
  edit: Edit
  /** The version on screen, «B2». */
  label: string
  /** The version she is making, «B3», and its name once it is there. */
  next: string
  made: string | null
  onView: () => void
  onCompare: () => void
  onSettle: () => void
}

export function EditStrip({ edit, label, next, made, onView, onCompare, onSettle }: StripProps) {
  if (edit.kind === 'none') return null
  const ready = edit.kind === 'ready' && made !== null
  return (
    <div className="vc-strip" role="status" data-edit={edit.kind}>
      <span className="vt-tag">{SIMULATED}</span>
      {edit.kind === 'editing' && (
        <span>
          Sophia is editing · {next} on the way. {label} stays on screen.
        </span>
      )}
      {ready && (
        <>
          <span>
            {made} is ready. {label} is still the one on screen.
          </span>
          <button type="button" className="vn-pill" data-kind="primary" onClick={onCompare}>
            Compare
          </button>
          <button type="button" className="vn-pill" onClick={onView}>
            View {made}
          </button>
        </>
      )}
      {(edit.kind === 'unavailable' || edit.kind === 'failed') && (
        <>
          <span>{edit.kind === 'failed' ? EDIT_FAILED : EDIT_UNAVAILABLE}</span>
          <button type="button" className="vn-pill" onClick={onSettle}>
            Dismiss
          </button>
        </>
      )}
    </div>
  )
}

interface ProposedProps {
  proposal: Proposal
  /** The number the pin would have. */
  index: number
  /** «Note field», and «B2»: what she proposes it on. */
  element: string
  label: string
  /** Whether it can be confirmed now: only on the render it was made about. */
  can: boolean
  sending: boolean
  onConfirm: () => void
  onDismiss: () => void
}

export function Proposed({ proposal, index, element, label, can, sending, onConfirm, onDismiss }: ProposedProps) {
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
        {!can && ` Go back to ${label} to pin it.`}
      </p>
      <div className="vt-row">
        <button
          type="button"
          className="vn-pill"
          data-kind="primary"
          aria-disabled={!can || sending}
          onClick={() => can && !sending && onConfirm()}
        >
          {sending ? 'Pinning…' : 'Pin it'}
        </button>
        <button type="button" className="vn-pill" onClick={onDismiss}>
          Dismiss
        </button>
      </div>
    </div>
  )
}
