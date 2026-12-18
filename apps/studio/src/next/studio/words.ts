// What the Studio loop says (VP-08). Every simulated step is called simulated, in the same word, where it happens.
export const SIMULATED = 'Simulated'
export const ELEMENTS_NOTE =
  'Simulated: where a comment is pinned comes from a recorded map, because versions do not carry element ids yet.'
export const NO_ELEMENTS_NOTE =
  'A comment cannot be pinned to an element of this version: no element map is served for it yet.'
export const ELEMENTS_UNREAD = 'The element map of this version could not be read, so nothing can be pinned to it now.'
export const REGENERATE_UNAVAILABLE =
  'A new version cannot be asked for from pinned comments yet: the request was made and turned away, because that route is not served. No version was made, and your comments are kept.'
export const REPLAYED = (label: string, from: string): string =>
  `${label} is a recorded version, replayed in answer to the comments on ${from}. Nothing was generated.`
export const NO_PINS_TO_ASK = 'Pin a comment to this version first: a new version is asked for from its comments.'
export const NOT_KEPT = 'This browser is not keeping your pins: they last for this page only.'
export const NO_VERSIONS = 'No version to show yet. A version made in Explore opens here.'
export const NO_SESSION = 'This project has no design open here yet.'
export const NOT_SHOWN = 'This version cannot be shown here.'
export const FEEDBACK_LOCAL =
  'The comment is pinned on this device. It was not sent to the project: feedback is not served for this version.'
export const FEEDBACK_FAILED = 'The comment was not saved. Your words are still here: try again.'
export const FEEDBACK_UNKNOWN = (words: string, label: string): string =>
  `No reply yet, so «${words}» on ${label} may have been saved. Pin again: that same comment is sent first, never a second one.`
export const EARLIER_PINNED =
  'The comment that had no reply is pinned now. This one is still here: pin it when you are ready.'
export const NOT_READY =
  'Your place in this project is still being read, so the comment was not sent. Your words are still here: try again in a moment.'
export const PINS_FULL =
  'This device holds as many pins as it can for this design, so the comment was not sent. Your words are still here.'
export const VIEW_EXPIRED = (label: string): string => `The pass to show ${label} has run out.`
