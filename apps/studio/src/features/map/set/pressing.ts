// What is written on the board is pressed there (docs/plans/room-knows.md): the board says what of it can be, and whoever follows
// the pointer over the room (RoomPlaces.tsx) asks which of that is under it. One board at a time.
import type { Row, Size } from './ink.ts'
import { BOARD } from './place.ts'
import type { Ray } from './places-in.ts'

export interface Pressable {
  rows: readonly Row[]
  size: Size
  onPress: (key: string) => void
  onOver: (key: string | null) => void
  /** Told where on it the hand is, in its own pixels. */
  onAt?: ((at: { x: number; y: number }) => void) | undefined
}

let now: Pressable | null = null
export function offer(next: Pressable | null): void {
  now = next
}
interface InRoom {
  x: number
  y: number
  z: number
}
/** So far along the row that is meant, 0…1, in metres of the room. */
function rowOn(is: (key: string) => boolean, along: number): InRoom | null {
  const row = now?.rows.find((r) => is(r.key))
  if (!now || !row) return null
  const { w, h } = now.size
  const [across, down] = [(row.x + row.w * along) / w, (row.y + row.h / 2) / h]
  return { x: (across - 0.5) * BOARD.w, y: BOARD.y, z: BOARD.z + (0.5 - down) * BOARD.h }
}
/** The middle of what has that key on the board: for whoever shows how it is pressed. */
export const whereIs = (key: RegExp): InRoom | null => rowOn((one) => key.test(one), 0.5)
/** Where the line of just that key begins and ends. */
export function endsOf(key: string): readonly [InRoom, InRoom] | null {
  const is = (one: string) => one === key
  const [from, to] = [rowOn(is, 0), rowOn(is, 1)]
  return from && to && [from, to]
}

/** Where a way from the eye comes to the board, in its own pixels. Pure. */
export function onPage({ from: [x, y, z], way: [a, b, c] }: Ray, { w, h }: Size): { x: number; y: number } | null {
  const t = Math.abs(b) < 1e-6 ? -1 : (BOARD.y - y) / b
  if (t <= 0) return null
  return { x: ((x + a * t) / BOARD.w + 0.5) * w, y: (0.5 - (z + c * t - BOARD.z) / BOARD.h) * h }
}

export const rowAt = (rows: readonly Row[], { x, y }: { x: number; y: number }): Row | undefined =>
  rows.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)

/** What of the board is there; null with nothing to press, and nothing is under the pointer any more with no way. */
export function pressedBy(ray: Ray | null): { press: () => void } | null {
  if (!now) return null
  const { rows, size, onPress, onOver, onAt } = now
  const at = ray && onPage(ray, size)
  if (at) onAt?.(at)
  const row = at ? rowAt(rows, at) : undefined
  onOver(row?.key ?? null)
  return row ? { press: () => onPress(row.key) } : null
}
