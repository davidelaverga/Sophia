// The words the signed-in mount adds around Home: the places beside it, the call that is still going, and the shut
// padlock. Without React so a node test holds them.
export const PLACES_NAME = 'Places'
export const PROJECTS_LABEL = 'Projects'
export const PERSONAL_LABEL = 'Personal'
export const TODAYS_HOME = 'Back to today’s Home'
export const LOCKED_TITLE = 'Personal is locked'
export const LOCKED_BODY = 'What needs you includes Sophia’s replies, so it is not read while Personal is locked.'
export const HIDDEN_TITLE = 'Hidden while you share your screen'
export const HIDDEN_BODY = 'What needs you includes Sophia’s replies. It is back as soon as the share stops.'
export const OPEN_PERSONAL_TO_UNLOCK = 'Open Personal to unlock it'

/** What hides the personal space: the person's padlock, or a screen shared from a call (today's `LockedBy`). */
export type HiddenBy = 'you' | 'screen'

/**
 * Why nothing personal is on Home: the person's own padlock, which they can open, or a screen shared from a call, which
 * hides it only while it lasts (hide-while-sharing.md) and leaves nothing to open. `null` is a tab just opened that is
 * still asking the others whether one shares: it says nothing, since most often none does.
 */
export function hiddenWords(by: HiddenBy | null): { title: string; body: string; unlock: string | null } | null {
  if (by === 'you') return { title: LOCKED_TITLE, body: LOCKED_BODY, unlock: OPEN_PERSONAL_TO_UNLOCK }
  if (by === 'screen') return { title: HIDDEN_TITLE, body: HIDDEN_BODY, unlock: null }
  return null
}

/** The call that is still going: where, and the way back to it. */
export const inCallWords = (title: string): string => `In a call · ${title}`
export const BACK_TO_ROOM = 'Back to the room'

/** The padlock, shut from the pilot's top row (the same words the places' chip uses). */
export const LOCK_NOW = 'Lock now'
export const ACCOUNT_NAME = 'Account'

/** While a call is live, going back to today's Home would end it (the page reloads): so it is not offered, and says why. */
export const LEAVE_CALL_FIRST = 'Leave the call to go back to today’s Home'

export type TodaysHome = { kind: 'button'; label: string } | { kind: 'words'; text: string }

/** "Back to today's Home" as a press, or, while a call is live, as plain words (it would end the call). */
export const todaysHomeChoice = (inCall: boolean): TodaysHome =>
  inCall ? { kind: 'words', text: LEAVE_CALL_FIRST } : { kind: 'button', label: TODAYS_HOME }

/** Whether the pilot reads needs: where today's Home would not (the needs are not served), Home is quiet and empty. */
export const readsNeeds = (served: boolean, locked: boolean): boolean => served && !locked
