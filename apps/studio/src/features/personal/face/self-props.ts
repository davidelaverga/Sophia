// What the personal space gives to be seen face to face (docs/plans/personal-face-to-face.md): what is served, its words and its writes are its
// own (PersonalSpace.tsx); how it is seen is the pilot's (src/next/self/SelfSpace.tsx).
import type { ReactNode, RefObject } from 'react'
import type { PersonalNote } from '@sophia/contracts'
import type { ShownTurn } from '../../../api/personal.ts'
import type { ConversationActions } from '../Conversation.tsx'
import type { Row } from '../conversation-view.ts'
import type { Lens } from '../Find.tsx'

export interface SelfSpaceProps {
  /** The person and their space, as it is now: emptied, or another's, it is another. Null until it is known. */
  whose: string | null
  rows: readonly Row[]
  turns: readonly ShownTurn[]
  actions: ConversationActions
  composer: ReactNode
  /** What a slow or failed read says. */
  notice: ReactNode
  lens: Lens | null
  list: RefObject<HTMLDivElement | null>
  /** Out of reach: a talk of another kind is over it. */
  covered: boolean
  hidden: boolean
  evening: boolean
  /** Find is open: it is of everything. */
  needsAll: boolean
  kept: readonly PersonalNote[] | undefined
  notes: { open: boolean; set: (open: boolean) => void }
  /** The notes themselves, while they are open. */
  notesPanel: ReactNode
  earlier: { more: boolean; reading: boolean; read: () => void }
  sending: boolean
  listening: boolean
  /** She can answer here, as far as is known. */
  can: boolean
  /** Keeps that in the notes; whether it is kept. */
  write: (text: string) => Promise<boolean>
}
