// Where a panel is on the page (docs/plans/panels-grow.md): it grows out of what was pressed, and stays by it as far as the window leaves; on a
// phone it comes up from the foot, as high as what it holds. Pure.
export interface Box {
  x: number
  y: number
  w: number
  h: number
  /** How round its corners are. */
  r: number
}
export interface Room {
  w: number
  h: number
}

/** The sheets' own line (theme.css): from here down a panel has all of the window's width. */
export const PHONE = 560
/** From the edges of the window, and from what it comes over. */
const EDGE = 14
const TOP = 8
const OVER = 12
const ROUND = 28
const HAND = { edge: 8, round: 32 } as const
/** What is lower than this in the window is at its foot: the panel stands on it instead of covering it. */
const LOW = 0.62

export const isPhone = ({ w }: Room): boolean => w <= PHONE
const within = (n: number, least: number, most: number) => Math.max(least, Math.min(most, n))

/** Where it goes for what it holds; `from`: what it grows out of, where that is on the page. */
export function placeOf({ w, h }: Pick<Box, 'w' | 'h'>, from: Omit<Box, 'r'> | null, room: Room): Box {
  if (isPhone(room)) return { x: HAND.edge, y: room.h - h - HAND.edge, w, h, r: HAND.round }
  const x = from ? (from.w > w ? from.x : from.x + from.w / 2 - w / 2) : (room.w - w) / 2
  const low = from !== null && from.y + from.h / 2 > room.h * LOW
  const y = from ? (low ? from.y - h - OVER : from.y - 2) : room.h * 0.12
  return {
    x: within(x, EDGE, Math.max(EDGE, room.w - w - EDGE)),
    y: within(y, TOP, Math.max(TOP, room.h - h - EDGE)),
    w,
    h,
    r: ROUND,
  }
}

/** What it is as it begins: what was pressed, wherever that is; with nothing pressed, a little of itself, or on a phone what is under the foot. */
export function beginsAt(to: Box, from: Box | null, room: Room): Box {
  if (from) return from
  if (isPhone(room)) return { ...to, y: room.h }
  return { x: to.x + to.w * 0.04, y: to.y - 10, w: to.w * 0.92, h: to.h * 0.86, r: to.r }
}
