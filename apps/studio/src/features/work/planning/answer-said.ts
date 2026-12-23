// What a decision's answer came to, in words: the same on its card (Decision.tsx) and on the board of the room
// (features/map/set/deciding.ts).
import type { Disposition } from './answers.ts'

/** `decider`: whose it is to answer. */
export const ANSWER_SAID: Record<Disposition | 'sending', (decider: string) => string> = {
  sending: () => 'Sending your choice…',
  recorded: () => 'Your choice is recorded. The plan is updating.',
  conflict: () => 'This decision changed. Nothing was chosen; review the current choices.',
  denied: (decider) => `Only ${decider} can decide this.`,
  expired: () => 'This decision expired. Nothing was chosen.',
  unknown: () => 'Checking whether your choice was recorded. Do not choose again yet.',
}
