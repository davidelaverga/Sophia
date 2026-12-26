// What Home's board is given by the page it stands on (next/home): what waits on the person, already in words, and what there is
// to press for each. The board never knows how any of it is answered.
import type { ReactNode } from 'react'
import type { ProjectSummary } from '@sophia/contracts'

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
  /** It is being read: the rest of the board comes as it is known, and once it is late, without it. */
  coming: 'first' | 'late' | null
  /** What came while the person was away, in words; null when nothing did, or they weren't. */
  since: string | null
  /** That what is here is from before, and the way to read it again. */
  stale: ReactNode
  /** What there is to do for whoever is beginning, whole; null for whoever isn't. */
  start: ReactNode
  /** What there is to do after a meeting that is over, whole; null with none. */
  after?: ReactNode
  /** The way back from the meeting that was just called here, by its record. */
  undo?: { id: string; act: ReactNode } | null | undefined
  /** They began just now: each piece that comes says what it is for. */
  begun: boolean
  /** To say what a project is for, whole: nobody has yet. */
  writes: (project: ProjectSummary) => ReactNode
  /** To where one writes to Sophia. */
  onAsk: () => void
  waits: readonly Waits[]
  receipts: readonly Receipt[]
  /** What there is to press for one of them. */
  acts: (id: string) => ReactNode
}
