// The words the signed-in mount adds around Home: the places beside it, the call that is still going, and the shut
// padlock. Without React so a node test holds them.
import { HIDDEN, type LockedBy } from '../../features/personal/places-view.ts'

export const PLACES_NAME = 'Places'
export const PROJECTS_LABEL = 'Projects'
export const PERSONAL_LABEL = 'Personal'
/** Home by its name in the bar, said as where one is (with the map on, where every bar is the same one). */
export const HOME_LABEL = 'Home'
export const TODAYS_HOME = 'Back to today’s Home'
export const LOCKED_TITLE = 'Personal is locked'
export const LOCKED_BODY = 'What waits on you includes Sophia’s replies, so it is not read while Personal is locked.'
export const OPEN_PERSONAL_TO_UNLOCK = 'Open Personal to unlock it'
export const HIDDEN_BODY = 'What waits on you includes Sophia’s replies, so it is not read until you stop sharing.'

export interface HiddenWords {
  title: string
  body: string
  /** The way back, where it is the person's to open. A shared screen has none here: it shows again by itself. */
  press: string | null
}
/** Why Home isn't there; null while it is only being asked whether a screen is shared (features/personal/lock.ts), which is said nowhere. */
export function hiddenWords(by: LockedBy | null): HiddenWords | null {
  if (by === null) return null
  if (by === 'screen') return { title: HIDDEN, body: HIDDEN_BODY, press: null }
  return { title: LOCKED_TITLE, body: LOCKED_BODY, press: OPEN_PERSONAL_TO_UNLOCK }
}

/** The call that is still going: where, and the way back to it. */
export const inCallWords = (title: string): string => `In a call · ${title}`
export const BACK_TO_ROOM = 'Back to the room'

/** The padlock, shut from the pilot's top row (the same words the places' chip uses). */
export const LOCK_NOW = 'Lock Personal'
export const ACCOUNT_NAME = 'Account'

/** While a call is live, going back to today's Home would end it (the page reloads): so it is not offered, and says why. */
export const LEAVE_CALL_FIRST = 'Leave the call to go back to today’s Home'

export type TodaysHome = { kind: 'button'; label: string } | { kind: 'words'; text: string }

/** "Back to today's Home" as a press, or, while a call is live, as plain words (it would end the call). */
export const todaysHomeChoice = (inCall: boolean): TodaysHome =>
  inCall ? { kind: 'words', text: LEAVE_CALL_FIRST } : { kind: 'button', label: TODAYS_HOME }

/** Whether the pilot reads needs: where today's Home would not (the needs are not served), Home is quiet and empty. */
export const readsNeeds = (served: boolean, locked: boolean): boolean => served && !locked
