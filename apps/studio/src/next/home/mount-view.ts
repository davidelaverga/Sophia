// The words the signed-in mount adds around Home: the places beside it, the call that is still going, and the shut
// padlock. Without React so a node test holds them.
export const PLACES_NAME = 'Places'
export const PROJECTS_LABEL = 'Projects'
export const PERSONAL_LABEL = 'Personal'
export const TODAYS_HOME = 'Back to today’s Home'
export const LOCKED_TITLE = 'Personal is locked'
export const LOCKED_BODY = 'What needs you includes Sophia’s replies, so it is not read while Personal is locked.'
export const OPEN_PERSONAL_TO_UNLOCK = 'Open Personal to unlock it'

/** The call that is still going: where, and the way back to it. */
export const inCallWords = (title: string): string => `In a call · ${title}`
export const BACK_TO_ROOM = 'Back to the room'
