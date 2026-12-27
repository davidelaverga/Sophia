// What the personal space gives to be seen face to face (docs/plans/personal-face-to-face.md): what is served, its words and its writes are its
// own (PersonalSpace.tsx); how it is seen is the pilot's (src/next/self/SelfSpace.tsx).
import type { ReactNode, RefObject } from 'react'
import type { PersonalNote } from '@sophia/contracts'
import type { ShownTurn } from '../../../api/personal.ts'
import type { ConversationActions } from '../Conversation.tsx'
import type { Row } from '../conversation-view.ts'
import type { Lens } from '../Find.tsx'
import type { ReadState } from '../places-view.ts'
import type { Unsent } from './told.ts'

export interface SelfSpaceProps {
  /** The person and their space, as it is now: emptied, or another's, it is another. Null until it is known. */
  whose: string | null
  rows: readonly Row[]
  turns: readonly ShownTurn[]
  actions: ConversationActions
  composer: ReactNode
  /** How the talk itself is read, and how to read it again. */
  read: { state: ReadState; retry: () => void }
  /** How a reply that is waited for goes: whether the server says nothing of it, and to ask it again now. */
  waits: { unreached: boolean; ask: () => void }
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
  /** A message is on its way, since then. */
  sending: Date | null
  /** The last one isn't with her: why, and whether the field has its very words. */
  unsent: { why: Unsent; same: boolean } | null
  /** She answered while one was away: when. */
  away: string | null
  /** Something is written in the field; and it goes by itself once there is a connection, as was asked. */
  written: boolean
  later: boolean
  onLater: (on: boolean) => void
  /** The field's own Send; and the message on its way isn't waited for any longer. */
  onSend: () => void
  onStop: () => void
  /** What is written in the field, copied; it fails where the browser doesn't allow it. */
  onCopy: () => Promise<void>
  listening: boolean
  /** She can answer here, as far as is known. */
  can: boolean
  /** Keeps that in the notes; whether it is kept. */
  write: (text: string) => Promise<boolean>
}
