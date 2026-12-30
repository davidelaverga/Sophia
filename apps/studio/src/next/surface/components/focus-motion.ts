// How a focus view comes forward (design 02 section 1.5: pressing a card brings it to the centre, larger, with no page
// change). Pure: the move from where the card stood to where the view stands, as a transform the view starts from.

export interface Box {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

/** The transform that puts `view` over `card`: the view starts there and settles to itself. Null when there is no move to make. */
export function startFrom(card: Box | null, view: Box): string | null {
  if (!card || view.width <= 0 || view.height <= 0 || card.width <= 0) return null
  const dx = card.left + card.width / 2 - (view.left + view.width / 2)
  const dy = card.top + card.height / 2 - (view.top + view.height / 2)
  const scale = Math.min(1, card.width / view.width)
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && scale > 0.99) return null
  return `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(3)})`
}

/** A CSS time ("320ms", "0.3s") in milliseconds; 0 for anything else, so a missing token means no motion. */
export function msOf(value: string): number {
  const match = /^\s*([\d.]+)(ms|s)\s*$/.exec(value)
  if (!match) return 0
  const amount = Number(match[1])
  return Number.isFinite(amount) ? amount * (match[2] === 's' ? 1000 : 1) : 0
}

/** The next element to hold the focus when Tab would leave the view: it goes round inside it. Null leaves Tab alone. */
export function tabTarget<T>(items: readonly T[], active: T | null, back: boolean): T | null {
  if (items.length === 0) return null
  const first = items[0] ?? null
  const last = items.at(-1) ?? null
  if (back && (active === first || active === null || !items.includes(active))) return last
  if (!back && (active === last || (active !== null && !items.includes(active)))) return first
  return null
}
