// Where the person was on Home, kept while the tab lives: how far down, whether "Everything waiting" stood open, and
// which card was in front on a phone. A press on a card leaves Home for its record; coming back, Home is where it was
// left, not at its top with the list shut. In memory only, by account: nothing is written to the device, and a reload
// starts at the top as a fresh page does.

export interface Place {
  readonly scrollY: number
  readonly waitingOpen: boolean
  /** The candidate whose card stood in front of the phone's row; null for the first. */
  readonly front: string | null
}

export const TOP: Place = { scrollY: 0, waitingOpen: false, front: null }

const kept = new Map<string, Place>()

export const placeOf = (account: string): Place => kept.get(account) ?? TOP

/** Keeps what changed of this account's place; the rest stays as it was. */
export function keepPlace(account: string, change: Partial<Place>): void {
  kept.set(account, { ...placeOf(account), ...change })
}

/** Lets every place go (a test's own start). */
export const forgetPlaces = (): void => kept.clear()

/**
 * Where a row must be scrolled for a card to stand in its middle: the card's own middle less half the row, never
 * before the row's start.
 */
export const middleOf = (card: { left: number; width: number }, row: { width: number }): number =>
  Math.max(0, Math.round(card.left - (row.width - card.width) / 2))
