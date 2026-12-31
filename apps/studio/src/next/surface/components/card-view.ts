// The Card's words: the evidence label every card carries, and what its opener is called. Pure.
export type Evidence = 'live' | 'replayed' | 'simulated'

/** The evidence label (design 02 section 6): the build says how real a card is, on every card. */
export const EVIDENCE_WORDS: Readonly<Record<Evidence, string>> = {
  live: 'live',
  replayed: 'replayed',
  simulated: 'simulated',
}

/** What the label means, for a screen reader. */
export const EVIDENCE_MEANING: Readonly<Record<Evidence, string>> = {
  live: 'Live: this is the current record.',
  replayed: 'Replayed: this is a recorded case, not the current record.',
  simulated: 'Simulated: this is made-up content, not a real record.',
}

export const OPEN_WORDS = 'Open'
/** What a card that arrived since the last read says, in its corner. */
export const NEW_WORDS = 'new'
export const CLOSE_WORDS = 'Close'
