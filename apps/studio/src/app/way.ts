// The way in as one moment (docs/plans/one-moment.md): the sign-in, what loads and Home are one ground, one light and one
// piece that changes, where the pilot is on and Home is a board. Read once, as the page loads, as the pilot's own flag is.
import type { AuthState } from './auth.ts'
import { NEXT } from './next.ts'

const env = (import.meta as { env?: Partial<ImportMetaEnv> }).env

export const WAY = NEXT && env?.VITE_SOPHIA_MAP === '1'

/** What the way in is given (next/way-in), and whatever stands in for it where it can't be had. */
export interface WayInProps {
  auth: AuthState
  /** It ends on Home, and not in a place of its own ground. */
  home: boolean
  /** Why this tab was signed out when it didn't do it itself: null while that is decided. */
  ended: string | null | undefined
  onAccept: () => Promise<void>
  onDecline: () => void
  /** It is up: what it leads to may open under it. */
  onHere: () => void
  /** There is none to be had. */
  onNone: () => void
}
