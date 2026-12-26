// The words the signed-in mount adds around Home: the places beside it, the call that is still going, and the shut
// padlock. Without React so a node test holds them.
export const PLACES_NAME = 'Places'
export const PROJECTS_LABEL = 'Projects'
export const PERSONAL_LABEL = 'Personal'
/** Home by its name in the bar, said as where one is (with the map on, where every bar is the same one). */
export const HOME_LABEL = 'Home'
export const TODAYS_HOME = 'Back to today’s Home'
export const LOCKED_TITLE = 'Personal is locked'
export const LOCKED_BODY = 'What needs you includes Sophia’s replies, so it is not read while Personal is locked.'
export const OPEN_PERSONAL_TO_UNLOCK = 'Open Personal to unlock it'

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
