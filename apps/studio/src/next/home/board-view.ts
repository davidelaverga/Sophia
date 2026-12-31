// A candidate as Home's board has it (features/home/given.ts), pure: what it asks in its own words, where it is, and how long
// there is; and, once it is settled, its receipt.
import type { Receipt, Waits } from '../../features/home/HomeBoard.tsx'
import type { Candidate } from './candidates.ts'

export const PRIVATE = 'Only you see this'
/** New words, to be approved. */
export const ANSWERED = 'Everyone in the project will see your answer, and it can’t be changed afterwards.'
export const ITS_TASK = 'See the task it’s about'

/** What is asked, without who asks for it: a decision's question, what a tool would run. */
export function askedOf({ sentence }: Pick<Candidate, 'sentence'>): string {
  const all = sentence.map((part) => part.text).join('')
  const quoted = /“(.+)”/su.exec(all)?.[1]
  return (quoted ?? all).trim()
}

/** Of what Sophia wrote, that it is hers is said too. */
const wordsOf = (candidate: Candidate): string =>
  candidate.kind === 'reply' ? candidate.sentence.map(({ text }) => text).join('') : askedOf(candidate)

export const waitsOf = (candidate: Candidate, isNew: boolean): Waits => {
  const { id, scope, state, kind, ref, signals } = candidate
  return {
    id,
    hers: kind === 'reply',
    words: wordsOf(candidate),
    where: scope.kind === 'private' ? PRIVATE : scope.title,
    about: ref.projectId,
    until: signals.expiresAt,
    state: state && { tone: state.tone, words: state.words },
    isNew,
  }
}

export const receiptOf = (candidate: Candidate, done: string): Receipt => ({
  id: candidate.id,
  words: wordsOf(candidate),
  done: done.replace(/\.$/u, ''),
})
