// Where something Sophia makes is on the board (docs/plans/made-on-the-board.md): the sheet at its right, and each leaf of the thing on that. A
// page is the sheet. A report's pages are side by side while they are written, and then a book, two of them open. A prototype's screens
// stand in a row. Used, one has the middle of the board, as large as the window has room for. In the board's own pixels. Pure.
import type { Size } from '../set/ink.ts'
import { spreadOf, type Doing } from './doing.ts'
import type { Leaf, Making, Place } from './making.ts'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
/** The board it was laid out for; it is drawn as much larger or smaller. */
export const OWN = { w: 674, h: 279 }
export const LEFT = { x: 26, w: 232 }
const SHEET = { x: 290, y: 18, w: 358, h: 224 }

/** On a phone the board has the thing alone, as large as it can be: what is said of it is on the page (OnPage.tsx). */
const NARROW = 340
export const isNarrow = ({ w }: Size) => w < NARROW
export const scaled = ({ w, h }: Size) => (w < NARROW ? (h * 0.92) / SHEET.h : Math.min(w / OWN.w, h / OWN.h))

/** So much of the board's height it has once it is used. */
export const USED = 0.94
/** The sheet itself; used, it has the middle of the board. */
export function sheetOn(size: Size, used = false): Rect {
  const s = scaled(size)
  if (isNarrow(size)) return middle(size, SHEET.w * s, SHEET.h * s)
  if (used) return middle(size, (size.h * USED * SHEET.w) / SHEET.h, size.h * USED)
  return { x: size.w - (OWN.w - SHEET.x) * s, y: SHEET.y * s, w: SHEET.w * s, h: SHEET.h * s }
}
const middle = ({ w, h }: Size, wide: number, tall: number): Rect => ({
  x: (w - wide) / 2,
  y: (h - tall) / 2,
  w: wide,
  h: tall,
})
/** As parts of the board. */
export const partOf = ({ x, y, w, h }: Rect, size: Size): Rect => ({
  x: x / size.w,
  y: y / size.h,
  w: w / size.w,
  h: h / size.h,
})
export const partOn = (on: Rect, { x, y, w, h }: Pick<Place, 'x' | 'y' | 'w' | 'h'>): Rect => ({
  x: on.x + x * on.w,
  y: on.y + y * on.h,
  w: w * on.w,
  h: h * on.h,
})
/** What has all of these in it. */
export function round(all: readonly Rect[]): Rect | null {
  if (all.length === 0) return null
  const [x, y] = [Math.min(...all.map((r) => r.x)), Math.min(...all.map((r) => r.y))]
  const [to, foot] = [Math.max(...all.map((r) => r.x + r.w)), Math.max(...all.map((r) => r.y + r.h))]
  return { x, y, w: to - x, h: foot - y }
}

export interface Laid {
  leaf: Leaf
  nth: number
  at: Rect
  /** It is before the rest; a closed page of a book is under the open ones. */
  open: boolean
}

/** A report that was never whole yet has its pages side by side; whole, it is a book. */
export const isBook = (m: Making) => m.kind === 'report' && (m.version !== null || m.standing === 'ready')
/** What she read is beside its pages while it is made: so much of the sheet is theirs. */
export const PAGES = 0.7

function sideBySide(all: readonly Leaf[], ratio: number, sheet: Rect, s: number): Laid[] {
  const across = Math.max(3, Math.ceil(all.length / 2))
  const [gap, wide] = [9 * s, sheet.w * PAGES]
  const w = Math.min((wide - gap * (across - 1)) / across, ((sheet.h - gap) / 2) * ratio)
  const h = w / ratio
  return all.map((leaf, nth) => ({
    leaf,
    nth,
    open: true,
    at: { x: sheet.x + (nth % across) * (w + gap), y: sheet.y + Math.floor(nth / across) * (h + gap), w, h },
  }))
}

/** How much of the sheet's height a book has at rest: which pages they are is said under it. */
const BOOK = 0.9
/** Each page under the open ones is seen by so much of its edge, and no more than so many of them. */
const EDGE = { each: 1.1, most: 6 }
function book(all: readonly Leaf[], ratio: number, sheet: Rect, by: { at: number; used: boolean; s: number }): Laid[] {
  const h = Math.min(sheet.h * (by.used ? 1 : BOOK), sheet.w / 2 / ratio)
  const w = h * ratio
  const [spine, y] = [sheet.x + sheet.w / 2, sheet.y]
  const open = spreadOf(by.at)
  return all.map((leaf, nth) => {
    const left = nth % 2 === 0
    // Under the left page is what was read before it, and under the right one all that is still to come.
    const under = nth < open ? open - nth : Math.max(0, nth - open - 1)
    const off = Math.min(EDGE.most, under) * EDGE.each * by.s
    const x = nth < open || (nth === open && left) ? spine - w - off : spine + off
    return { leaf, nth, open: under === 0, at: { x, y, w, h } }
  })
}

/** A prototype's screens: from each to the next there is room for the way between them, and under them for their names. */
const ROW = { gap: 27, name: 26 }
function inRow(all: readonly Leaf[], ratio: number, sheet: Rect, s: number): Laid[] {
  const [n, gap] = [all.length, ROW.gap * s]
  const h = Math.min(sheet.h - ROW.name * s, (sheet.w - gap * (n - 1)) / n / ratio)
  const w = h * ratio
  const from = sheet.x + (sheet.w - w * n - gap * (n - 1)) / 2
  return all.map((leaf, nth) => ({
    leaf,
    nth,
    open: true,
    at: { x: from + nth * (w + gap), y: sheet.y + (sheet.h - ROW.name * s - h) / 2, w, h },
  }))
}
/** Used, the screen one is at is large and the rest are beside it, on the way there and on from there; all of them have the middle, for as
 * many as there is room for. */
const BESIDE = { k: 0.5, gap: 30, most: 1.4 }
function walked(all: readonly Leaf[], ratio: number, sheet: Rect, by: { at: number; s: number }): Laid[] {
  const w = sheet.h * ratio
  const [small, gap] = [w * BESIDE.k, BESIDE.gap * by.s]
  const [before, after] = [by.at * (small + gap), (all.length - 1 - by.at) * (small + gap)]
  const fits = before + w + after <= sheet.w * BESIDE.most
  const mid = sheet.x + sheet.w / 2 + (fits ? (before - after) / 2 : 0)
  return all.map((leaf, nth) => {
    const off = nth - by.at
    if (off === 0) return { leaf, nth, open: true, at: { x: mid - w / 2, y: sheet.y, w, h: sheet.h } }
    const far = w / 2 + gap + (Math.abs(off) - 1) * (small + gap)
    const at = { y: sheet.y + (sheet.h * (1 - BESIDE.k)) / 2, w: small, h: sheet.h * BESIDE.k }
    return { leaf, nth, open: false, at: { x: off < 0 ? mid - far - small : mid + far, ...at } }
  })
}

/** Each leaf where it is now, those that are under others first; none while nobody has told of any. */
export function laidOn(m: Making, { is, leaf }: Doing, size: Size): readonly Laid[] {
  const [all, used, s] = [m.leaves ?? [], is === 'uses' && !isNarrow(size), scaled(size)]
  if (all.length === 0 || m.standing === 'asked') return []
  const [sheet, ratio] = [sheetOn(size, used), m.size.w / m.size.h]
  const at = Math.min(leaf, all.length - 1)
  if (m.kind === 'prototype') return used ? walked(all, ratio, sheet, { at, s }) : inRow(all, ratio, sheet, s)
  if (m.kind === 'report') {
    if (!isBook(m)) return sideBySide(all, ratio, sheet, s)
    return book(all, ratio, sheet, { at, used, s }).toSorted(
      (a, b) => Number(a.open) - Number(b.open) || under(a, at) - under(b, at),
    )
  }
  return all.slice(0, 1).map((one) => ({ leaf: one, nth: 0, open: true, at: sheet }))
}
/** The nearer to the open pages, the further up it is. */
const under = ({ nth }: Laid, at: number) => -Math.abs(nth - spreadOf(at) - 0.5)

/** With parts of it told, the lines that were asked are in those. */
export const inParts = (m: Making) => m.standing !== 'asked' && m.places !== null && m.leaves !== null
/** What of it is under the hand while the one before is seen: the open leaves that are otherwise. */
export function wipedOn(m: Making, was: readonly Leaf[], laid: readonly Laid[]): Rect | null {
  const other = laid.filter((l) => l.open && l.leaf.picture !== was.find((w) => w.id === l.leaf.id)?.picture)
  return round(other.map((l) => l.at)) ?? round(laid.filter((l) => l.open).map((l) => l.at))
}
