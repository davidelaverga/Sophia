// The phone's row of cards (the person's words, 17 December: on a phone the cards scroll sideways, a little smaller, so
// the ones beside the card in front stay slightly in view). Pure: which card stands in front, from where they are.

export interface Span {
  readonly left: number
  readonly right: number
}

/** The place of the card whose middle is nearest the middle of the row; the first of two equally near. -1 for none. */
export function frontOf(cards: readonly Span[], row: Span): number {
  const middle = (row.left + row.right) / 2
  let front = -1
  let nearest = Infinity
  cards.forEach((card, place) => {
    const away = Math.abs((card.left + card.right) / 2 - middle)
    if (away < nearest - 0.5) {
      nearest = away
      front = place
    }
  })
  return front
}
