// The person's own arrangement of Home's cards (design 02 section 1.4: arranged by someone, not laid out by a grid).
// Sophia places the cards by what presses most; a person who drags one card onto another swaps the two, and that holds.
// The cards they arranged keep the order they gave them, in the places those cards hold among the rest; a card that
// arrives later takes the place its urgency gives it, so a pressing thing is never hidden behind an old arrangement.
// Pure, with a small store by account: only the cards' ids are kept, never their words.

const DESK_KEY = 'sophia.next.desk.v1.'

/** `front` in Sophia's order, with the cards the person arranged standing in the order they gave them. */
export function deskOrder<T extends { readonly id: string }>(front: readonly T[], kept: readonly string[]): T[] {
  const byId = new Map(front.map((card) => [card.id, card]))
  const theirs = kept.flatMap((id) => {
    const card = byId.get(id)
    return card ? [card] : []
  })
  const named = new Set(theirs.map((card) => card.id))
  const places = front.flatMap((card, place) => (named.has(card.id) ? [place] : []))
  const out = [...front]
  places.forEach((place, turn) => {
    const card = theirs[turn]
    if (card) out[place] = card
  })
  return out
}

/** The order once the cards `a` and `b` changed places; as it was when either is not there. */
export function swapped(ids: readonly string[], a: string, b: string): string[] {
  const [i, j] = [ids.indexOf(a), ids.indexOf(b)]
  if (i < 0 || j < 0 || i === j) return [...ids]
  return ids.map((id, at) => {
    if (at === i) return b
    return at === j ? a : id
  })
}

/** Whether the person's arrangement changes anything on this front: only then is there an order to give back. */
export const isArranged = (front: readonly { readonly id: string }[], kept: readonly string[]): boolean =>
  deskOrder(front, kept).some((card, place) => card.id !== front[place]?.id)

/** Where the arrangement is kept: a browser's localStorage, or anything shaped like it. */
export type DeskStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** The kept arrangement of this account; none when nothing readable is kept. */
export function readDesk(storage: DeskStorage, account: string): string[] {
  try {
    const kept: unknown = JSON.parse(storage.getItem(DESK_KEY + account) ?? '[]')
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** Keeps the arrangement (none takes it away). A browser that will not keep it: it holds for this page only. */
export function keepDesk(storage: DeskStorage, account: string, ids: readonly string[]): void {
  try {
    if (ids.length === 0) storage.removeItem(DESK_KEY + account)
    else storage.setItem(DESK_KEY + account, JSON.stringify(ids))
  } catch {
    // Kept in the page's own state by the caller.
  }
}

/** How far a pointer travels before a press on a card is a drag and no longer a press. */
export const DRAG_STARTS_PX = 8

export interface Box {
  readonly id: string
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/** The card a dragged one is over: the one whose box holds the pointer, never the dragged card itself. */
export function dropOn(boxes: readonly Box[], dragged: string, x: number, y: number): string | null {
  const over = boxes.find((b) => b.id !== dragged && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom)
  return over?.id ?? null
}
