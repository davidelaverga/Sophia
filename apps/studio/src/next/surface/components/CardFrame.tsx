// The parts a Card and a FocusView share: the result of a press, said where it was pressed, and the evidence label.
import { EVIDENCE_MEANING, EVIDENCE_WORDS } from './card-view.ts'
import type { Evidence } from './card-view.ts'
import { SENDING_WORDS } from './pill-view.ts'
import type { PressState } from '../press-state.ts'

/** What the card says about its last press: sending, what happened, or the refusal, in words. */
export function resultWords(state: PressState): string {
  if (state.phase === 'sending') return SENDING_WORDS
  return state.phase === 'idle' ? '' : state.words
}

/** A live region that exists before anything is said, so a screen reader announces each result as it arrives. */
export function Result({ state }: { state: PressState }) {
  return (
    <p className="vs-result" role="status" aria-live="polite" data-phase={state.phase}>
      {resultWords(state)}
    </p>
  )
}

export function EvidenceLabel({ source }: { source: Evidence }) {
  return (
    <span className="vs-evidence-label" data-source={source} title={EVIDENCE_MEANING[source]}>
      {EVIDENCE_WORDS[source]}
    </span>
  )
}
