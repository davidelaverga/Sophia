// The person's own arrangement of Home's cards (design 02 section 1.4: arranged by someone, not laid out by a grid).
// Sophia places the cards by what presses most. A person can move one in that order (by the keyboard), and can leave one
// anywhere in the air by hand (scatter.ts); both hold. The cards they moved keep the order they gave them, in the places
// those cards hold among the rest; a card that arrives later takes the place its urgency gives it, so a pressing thing is
// never hidden behind an old arrangement. Pure, with a small store by account: only the cards' ids and where each was
// left are kept, never their words.
import type { Spot } from './scatter.ts'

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

export type Spots = Readonly<Record<string, Spot>>

const SPOTS_KEY = 'sophia.next.desk.spots.v1.'

const isPart = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1
const isSpot = (at: unknown): at is Spot =>
  typeof at === 'object' && at !== null && 'x' in at && 'y' in at && isPart(at.x) && isPart(at.y)

/** Where this account left each card; none when nothing readable is kept. */
export function readSpots(storage: DeskStorage, account: string): Spots {
  try {
    const kept: unknown = JSON.parse(storage.getItem(SPOTS_KEY + account) ?? '{}')
    if (typeof kept !== 'object' || kept === null) return {}
    return Object.fromEntries(Object.entries(kept).filter((entry): entry is [string, Spot] => isSpot(entry[1])))
  } catch {
    return {}
  }
}

/** Keeps where each card was left, of those that are still in front (`front`): a card that left is forgotten. */
export function keepSpots(storage: DeskStorage, account: string, spots: Spots, front: readonly string[]): Spots {
  const held = Object.fromEntries(Object.entries(spots).filter(([id]) => front.includes(id)))
  try {
    if (Object.keys(held).length === 0) storage.removeItem(SPOTS_KEY + account)
    else storage.setItem(SPOTS_KEY + account, JSON.stringify(held))
  } catch {
    // Kept in the page's own state by the caller.
  }
  return held
}
