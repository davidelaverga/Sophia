// What Home's board is given by the page it stands on (next/home): what waits on the person, already in words, and what there is
// to press for each. The board never knows how any of it is answered.
import type { ReactNode } from 'react'

export interface Waits {
  id: string
  /** Whose light it has: Sophia's own, or the person's. */
  hers: boolean
  words: string
  /** Where it is: its project and who can see it, or that only they do. */
  where: string
  /** Its project; null for what is only the person's. */
  about: string | null
  /** How long there is, or how it stands. */
  state: { tone: 'ok' | 'wait' | 'stop'; words: string } | null
  /** When it is over, or begins. */
  until: string | null
  isNew: boolean
  /** A meeting about to begin: one goes in, and nothing is answered. */
  meets?: true
}

/** Something that was settled here, for as long as one stays. */
export interface Receipt {
  id: string
  /** What was done, and to what. */
  done: string
  words: string
}

export interface Given {
  /** What is said in the place of what waits, while that isn't here or can't be read. */
  notice: ReactNode
  /** That what is here is from before, and the way to read it again. */
  stale: ReactNode
  /** What is said once nothing waits, and to whoever may not know it what would. */
  clear: string
  teach: string | null
  waits: readonly Waits[]
  receipts: readonly Receipt[]
  /** What there is to press for one of them. */
  acts: (id: string) => ReactNode
  /** All of it, as a list. */
  onList: () => void
}
