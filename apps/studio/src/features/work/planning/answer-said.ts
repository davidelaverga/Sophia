// What a decision's answer came to, in words: the same on its card (Decision.tsx) and on the board of the room
// (features/map/set/deciding.ts).
import { grows } from '../../../app/panel/worn.ts'
import type { Disposition } from './answers.ts'

/** The same choice goes again as the same answer (operationFor), so one can just press it. */
export const UNCONFIRMED = 'We couldn’t confirm your answer was saved. Press it again: it’s safe.'
/** It is an answer, wherever it is given: on Home, on the board and on its task (docs/plans/one-sophia.md). */
export const SENDING = 'Sending your answer…'
export const SAVED = 'Your answer is saved.'

/** `decider`: whose it is to answer. */
export const ANSWER_SAID: Record<Disposition | 'sending', (decider: string) => string> = {
  sending: () => (grows() ? SENDING : 'Sending your choice…'),
  recorded: () => (grows() ? `${SAVED} The plan is updating.` : 'Your choice is recorded. The plan is updating.'),
  conflict: () => 'This decision changed. Nothing was chosen; review the current choices.',
  denied: (decider) => `Only ${decider} can decide this.`,
  expired: () => 'This decision expired. Nothing was chosen.',
  unknown: () => (grows() ? UNCONFIRMED : 'Checking whether your choice was recorded. Do not choose again yet.'),
}
