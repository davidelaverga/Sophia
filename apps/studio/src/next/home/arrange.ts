// The arrangement of Home's cards on a desk (design 02 section 1.4: arranged by someone, not laid out by a grid). The
// stylesheet places the lead in the middle and two cards on each side; a grid's rows are shared, so the lower card of a
// side would start under the taller card of the OTHER side and leave a hole. This works out, from where the cards stand,
// how far each lower card rises to sit under its own neighbour. Pure: boxes in, distances out.

export interface Stood {
  /** The card's top and bottom on the page as the grid placed it, before any rise. */
  readonly top: number
  readonly bottom: number
}

/** The cards by their place: the lead, then the upper left, the upper right, the lower left, the lower right. */
export const UPPER_OF: Readonly<Record<number, number>> = { 3: 1, 4: 2 }

export interface Arrangement {
  /** How far each card moves, by its place; 0 or less (a card only ever rises). */
  readonly rises: readonly number[]
  /** The room left empty under the cards once they have risen: the field gives it back. */
  readonly slack: number
}

/**
 * Each lower card rises until it stands `gap` under the card above it on its own side; `lift` is what the stylesheet
 * already gives a lower card as its own top margin, kept as it is. `floor` is the bottom of the grid.
 */
export function arrange(cards: readonly (Stood | null)[], gap: number, floor: number): Arrangement {
  const rises = cards.map((card, place) => {
    const upper = cards[UPPER_OF[place] ?? -1]
    if (!card || !upper) return 0
    return Math.min(0, Math.round(upper.bottom + gap - card.top))
  })
  const lowest = cards.reduce((max, card, place) => (card ? Math.max(max, card.bottom + (rises[place] ?? 0)) : max), 0)
  return { rises, slack: cards.some(Boolean) ? Math.max(0, Math.round(floor - lowest)) : 0 }
}
