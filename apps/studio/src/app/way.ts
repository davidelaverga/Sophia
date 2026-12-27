// The way in as one moment (docs/plans/one-moment.md): the sign-in, what loads and Home are one ground, one light and one
// piece that changes, where the pilot is on and Home is a board. Read once, as the page loads, as the pilot's own flag is.
import type { AuthState } from './auth.ts'
import { MAP } from './map.ts'

export const WAY = MAP

/**
 * The ground the page painted for the way in before any of this was here (public/entry.js) goes: it is over all else, the room
 * included, so whoever has no way in to go on from it has to take it away.
 */
export const leaveFirstGround = (): void => document.documentElement.removeAttribute('data-way')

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
