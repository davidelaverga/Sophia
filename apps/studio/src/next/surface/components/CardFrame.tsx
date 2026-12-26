// The parts a Card and a FocusView share: the result of a press, said where it was pressed, and the evidence label.
import { EVIDENCE_MEANING, EVIDENCE_WORDS } from './card-view.ts'
import type { Evidence } from './card-view.ts'
import { SENDING_WORDS } from './pill-view.ts'
import { Tick } from './Tick.tsx'
import { isLeaving } from '../press-state.ts'
import type { PressState } from '../press-state.ts'

/** The presses that are answered on the card itself; any other leaves for the record. */
const HERE: readonly string[] = ['letIn', 'markSeen']
const actOf = (state: PressState) => (state.phase !== 'idle' && HERE.includes(state.action) ? state.action : undefined)

/** What the card says about its last press: sending, what happened, or the refusal, in words. */
export function resultWords(state: PressState): string {
  if (state.phase === 'sending') return SENDING_WORDS
  return state.phase === 'idle' ? '' : state.words
}

/**
 * A live region that exists before anything is said, so a screen reader announces each result as it arrives. Its phase
 * draws the mark before the words (a tick, a stop), and `data-leaves` is what the card goes by once it has said so.
 */
export function Result({ state }: { state: PressState }) {
  return (
    <p
      className="vs-result"
      role="status"
      aria-live="polite"
      data-phase={state.phase}
      data-act={actOf(state)}
      data-leaves={isLeaving(state) || undefined}
    >
      {state.phase === 'done' && <Tick />}
      {resultWords(state)}
    </p>
  )
}

/**
 * How real the card is, said on the card whenever it is not the current record (design 02 section 6). A live card says
 * nothing: that is what a card is unless it says otherwise.
 */
export function EvidenceLabel({ source }: { source: Evidence }) {
  if (source === 'live') return null
  return (
    <span className="vs-evidence-label" data-source={source} title={EVIDENCE_MEANING[source]}>
      {EVIDENCE_WORDS[source]}
    </span>
  )
}
