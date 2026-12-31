// Where the person left it with Sophia, as their Home says it: what she is making there, what wasn't sent, that she is thinking, or answered.
import type { SpaceRead } from '../../api/personal.ts'
import { readKept } from '../personal/draft.ts'
import { browserStore, seenOf, standsOf } from '../personal/face/answered.ts'
import type { Making } from '../personal/face/making.ts'

export interface Left {
  /** What of it isn't over, or is new; null where it was only left there. */
  says: string | null
  words: string
  is?: 'thinking' | 'answered' | 'failed' | 'unsent'
}
/**
 * Their own words, by which they know it again: what she answered says nothing out of its place, but where it is new. What was written
 * and never sent comes first: nobody else knows of it.
 */
function leftOf(space: SpaceRead | undefined, account: string): Left | null {
  const last = space?.turns.findLast((t) => t.author === 'person')
  if (!space || !last) return null
  const draft = readKept(account, space.epoch).draft?.text.trim()
  if (draft) return { is: 'unsent', says: 'You left this unsent', words: draft }
  const stands = standsOf(space, seenOf(browserStore(), account, space.epoch))
  if (stands?.is === 'answered') return { is: 'answered', says: 'Sophia answered you', words: stands.text }
  const words = last.text
  if (stands?.is === 'thinking') return { is: 'thinking', says: 'Sophia is thinking', words }
  return stands ? { is: 'failed', says: 'Sophia couldn’t answer this one', words } : { says: null, words }
}

/** What she is making there, or made while one was here. */
const MADE = { making: 'thinking', ready: 'answered', stuck: 'failed' } as const
const madeAs = ({ is, says, name }: Making): Left => ({ is: MADE[is], says, words: name })
/** `said`: what they said to her last, aloud, where nothing that is served is later. */
export function leftIn(
  space: SpaceRead | undefined,
  making: Making | null,
  account: string,
  said: string | null = null,
): Left | null {
  if (making) return madeAs(making)
  const left = leftOf(space, account)
  return said === null || left?.is ? left : { says: null, words: said }
}
