// What waits on the person has one name in all of the pilot, wherever it is said: over a column, by a question, on a task (docs/plans/one-sophia.md).
// Today's app keeps the words it has.
import { NEXT } from './next.ts'

export const WAITS_ON_YOU = 'Waits on you'
/** «1 waits on you», «3 wait on you». */
export const waitOnYou = (count: number): string => `${String(count)} ${count === 1 ? 'waits' : 'wait'} on you`
/** The pilot's word in the pilot, and today's in today's app. */
export const inPilot = (words: string, today: string): string => (NEXT ? words : today)
