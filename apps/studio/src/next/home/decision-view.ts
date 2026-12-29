// A decision answered on Home (04 section 3: a press answers where it was made). Pure. The card says a decision waits;
// its larger view now carries the decision's own choices, read from the project's board, for the person who decides
// it, while it can still be answered. Everything about an answer is the Studio's own rule (features/work/planning):
// one operation per answer, the same choice and operation again when a reply was lost, no other choice until that is
// known, and a choice recorded once, with no way back. The words are the Work view's own, so the same thing reads the
// same in both places.
import type { WorkReceipt } from '@sophia/contracts'
import { UNCONFIRMED } from '../../features/work/planning/answer-said.ts'
import type { Disposition } from '../../features/work/planning/answers.ts'
import type { BoardDecision, BoardView } from '../../features/work/planning/board-view.ts'
import { actionable, latestDecisions } from '../../features/work/planning/plan.ts'
import type { Candidate } from './candidates.ts'

/** The decision a candidate's card is about: the anchor its need gives, else its record id without its kind. */
export const decisionIdOf = (candidate: Candidate): string =>
  candidate.ref.at?.decisionId ?? candidate.ref.recordId.replace(/^decision:/, '')

/** The decision as it stands on the board: its latest revision, in whichever goal holds it. Null when it is not there. */
export function decisionOn(board: BoardView, decisionId: string): BoardDecision | null {
  const all = latestDecisions(board.goals.flatMap((goal) => goal.decisions))
  return all.find((d) => d.decision_id === decisionId) ?? null
}

/** Whether the viewer answers it here: they are its decider, and it can still be answered. */
export const answersHere = (decision: BoardDecision | null, viewerId: string | null, now: number): boolean =>
  decision !== null && viewerId !== null && decision.decider_id === viewerId && actionable(decision, new Date(now))

/** How an answer's receipt reads (the Work view's own reading, planning/served.ts). */
export function dispositionOf(receipt: WorkReceipt): Disposition {
  if (receipt.admission === 'recorded') return 'recorded'
  if (receipt.admission === 'unknown') return 'unknown'
  if (receipt.rejection === 'denied') return 'denied'
  return receipt.rejection === 'expired' ? 'expired' : 'conflict'
}

/** The card's sentence as one text: what the person has read before the choices. */
const saidBy = (candidate: Candidate): string => candidate.sentence.map((part) => part.text).join('')

/**
 * The decision's question as the board has it now, when the card's sentence does not carry it whole: the sentence is cut
 * at its limit, and it is the need's, which may be of an earlier revision than the one an answer goes to. A choice is
 * recorded once, so the whole question stands beside the choices then. Null when the sentence already says it.
 */
export function questionBeside(decision: BoardDecision, candidate: Candidate): string | null {
  const question = decision.question.trim()
  return question === '' || saidBy(candidate).includes(question) ? null : question
}

export const CHOICE_LABEL = 'Your choice'
/** While they are read, for a screen reader: they are seen as the places they will have. */
export const CHOICES_COMING = 'Getting your choices'

/** What is said under the choices, in the Work view's words. A denial names no one here: Home has no names to give. */
export const DECISION_SAID: Record<Disposition | 'sending', string> = {
  sending: 'Sending your choice…',
  recorded: 'Your choice is recorded. The plan is updating.',
  conflict: 'This decision changed. Nothing was chosen; review the current choices.',
  denied: 'That was refused, so nothing changed.',
  expired: 'This decision expired. Nothing was chosen.',
  unknown: UNCONFIRMED,
}

/**
 * Whether the choice that was pressed still reads as chosen: while its answer is out, once it is recorded, and while it
 * is not known (it may have been taken). A refusal says nothing was chosen, so no choice may look pressed under it.
 */
export const standsChosen = (state: Disposition | 'sending'): boolean =>
  state === 'sending' || state === 'recorded' || state === 'unknown'

/** The mark the line wears (the card's own result marks): going, done, or not done. */
export const phaseOf = (state: Disposition | 'sending'): 'sending' | 'done' | 'refused' => {
  if (state === 'sending') return 'sending'
  return state === 'recorded' ? 'done' : 'refused'
}
