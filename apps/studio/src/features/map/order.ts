// What every order of the canvas is made with (docs/plans/project-map.md): from where it is seen, things in rows, and what
// stands on the room's own floor with its name upright at its side. Pure.
import { rad, type Pose } from './camera.ts'
import { chartOf, union, type Box, type Chart, type Land, type Point, type Spot } from './map-layout.ts'
import type { Island, Piece, TaskPiece } from './map-model.ts'
import type { Rows } from './order-rows.ts'
import type { AskedAbove } from './order-above.ts'
import type { Page } from './page.ts'
import type { Line } from './use-digest.ts'

/** Someone in the room, by their account, and their seat; `figure`: they are seen there. */
export interface AtTable {
  id: string
  name: string
  side: -1 | 1
  seat: number
  figure: boolean
}

/** What an order is asked besides the pieces. */
export interface Asked {
  /** The goal or the group that is open: its pieces are laid out to be read. */
  open: string | null
  /** The piece that is open as its own page, and how large that is. */
  page?: Page | undefined
  /** A phone: one thing under another. */
  narrow: boolean
  /** Updates: what changed, by the pieces' keys, and what is said of each. */
  changed: ReadonlyMap<string, string>
  /** What else changed that is no piece, in words. */
  lines: readonly Line[]
  /** As a list, with this much of the stage; and what of it the words typed leave. */
  rows?: Rows | undefined
  keeps?: ReadonlySet<string> | null | undefined
  /** The room is round it: Goals is on its table, and Tasks on its board. */
  room?: boolean
  /** The person has the room open and clear: every goal is a row, read from its left. */
  clear?: boolean
  /** Who is at the table, and where. */
  seats?: readonly AtTable[]
  /** The map is the room from over it: how large the stage is, and what stays where it was. */
  above?: AskedAbove | undefined
  /** What the piece that is open is. */
  chosen?: Piece['kind'] | undefined
  /** This year, so a month of another says which. */
  year: number
}

export const from = (turn: number, up: number): Pose => ({ turn: rad(turn), up: rad(up), held: 1 })

/** A phone is narrow and held close: it looks almost straight down, so each land is as wide as the window all the way. */
const HELD = { turn: 3, up: 66 }
export const lookFrom = (turn: number, up: number, narrow: boolean): Pose =>
  narrow ? from(Math.sign(turn) * HELD.turn, HELD.up) : from(turn, up)

export const done = (chart: { lands: readonly Land[] }, look: Chart['look']): Chart => ({
  lands: chart.lands,
  box: chart.lands.length > 0 ? union(chart.lands.map((l) => l.box)) : chartOf([]).box,
  look,
})

/**
 * The fewer they are the nearer they are seen: on a desk a project with one goal isn't a small
 * thing in an empty room.
 */
const NEARER = [1.5, 1.5, 1.28, 1.12]
export const nearFor = (lands: number, most: number) => most * (NEARER[lands] ?? 1)
/** The floor a name takes: words are as large from near, so seen nearer the one there is takes less of it. */
export const saidBy = (lands: number, name: number) => (lands === 1 ? name / (NEARER[1] ?? 1) : name)

/** The first places of rows this wide, from a corner. */
export function rows(n: number, size: { w: number; h: number; gap: number }, cols: number, { x, y }: Point) {
  return Array.from({ length: n }, (_, i) => ({
    x: x + (i % cols) * (size.w + size.gap) + size.w / 2,
    y: y + Math.floor(i / cols) * (size.h + size.gap) + size.h / 2,
    w: size.w,
    h: size.h,
  }))
}
export const across = (cols: number, { w, gap }: { w: number; gap: number }) => cols * (w + gap) - gap
export const down = (n: number, { h, gap }: { h: number; gap: number }) => (n > 0 ? n * (h + gap) - gap : 0)

/** Where each of these begins, one after another with so much between them, and where the last one ends. */
export function along(sizes: readonly number[], between: number): number[] {
  const at = [0]
  for (const n of sizes) at.push((at.at(-1) ?? 0) + n + between)
  return at
}

export const group = (
  id: string,
  title: string,
  tasks: readonly TaskPiece[],
  results: Island['results'] = [],
): Island => ({ id: `group:${id}`, goal: null, title, outcome: null, done: 0, total: 0, tasks, results })

/** Something on the floor that is named at its side: the piece, its name, and what is between one and the next. */
export interface Named {
  w: number
  h: number
  /** How wide its name may be. */
  name: number
  /** Before the next row, and beside the next column. */
  row: number
  col: number
}

/** Between a piece and its name. */
const BY = 16
export const wideOf = ({ w, name }: Named) => w + BY + name

/** How tall each stands on the floor by how far it is; what isn't begun is only drawn there. */
const TALL: Readonly<Partial<Record<Piece['standing'], number>>> = {
  done: 26,
  moving: 24,
  waiting: 24,
  yours: 34,
  stopped: 6,
}

/** Pieces on the floor in columns from their near edge back, the first nearest: or, from the top of a phone, down. */
export function namedAt(
  pieces: readonly { piece: Piece; says?: string }[],
  size: Named,
  cols: number,
  { x, y, back }: Point & { back: boolean },
): Spot[] {
  return pieces.map(({ piece, says }, i): Spot => {
    const [col, row] = [i % cols, Math.floor(i / cols)]
    const deep = row * (size.h + size.row) + size.h / 2
    const tall = piece.kind === 'task' ? TALL[piece.standing] : undefined
    return {
      piece,
      x: x + col * (wideOf(size) + size.col) + size.w / 2,
      y: back ? y - deep : y + deep,
      w: size.w,
      h: size.h,
      named: size.name,
      ...(tall !== undefined && { tall }),
      ...(says !== undefined && { says }),
    }
  })
}
export const deepOf = (n: number, cols: number, { h, row }: Named) =>
  n > 0 ? Math.ceil(n / cols) * (h + row) - row : 0
export const acrossNamed = (cols: number, size: Named) => cols * (wideOf(size) + size.col) - size.col

/** A group on the floor with its name before it, or, on a phone, over it. */
export function groupOn(
  island: Island,
  { box, name, spots, beyond }: { box: Box; name: Point; spots: readonly Spot[]; beyond: number },
): Land {
  return {
    island,
    form: 'zone',
    reads: true,
    x: (box.left + box.right) / 2,
    y: (box.top + box.bottom) / 2,
    name: { ...name, w: box.right - box.left },
    aim: { x: box.left, y: box.top, w: box.right - box.left },
    spots,
    beyond,
    box,
  }
}

/** A report's sheets on the floor and how wide its name before them may be; between it and the next; and in the hand. */
export const LEAF = { w: 92, h: 112, name: 184 }
export const BESIDE = 24
export const LEAF_IN_HAND: Named = { w: 62, h: 76, name: 250, row: 26, col: 0 }
/** How tall it stands: each source it rests on is so much more of it. */
const THICK = { least: 12, each: 4.4, most: 10 }

/** A report whose sheets come up to a line from this corner on, with its name before them. */
export const captioned = (piece: Piece, { w, h, name }: typeof LEAF, at: { x: number; line: number }): Spot => ({
  piece,
  x: at.x + w / 2,
  y: at.line - h / 2,
  w,
  h,
  named: name,
  under: true,
  ...(piece.kind === 'report' && { tall: THICK.least + Math.min(piece.cited, THICK.most) * THICK.each }),
})
