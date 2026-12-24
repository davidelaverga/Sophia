// Where everything on the project's model stands (docs/plans/project-map.md). Each goal has a plot of the floor: its name along
// the top, its work in two columns under it and what came of the work beside them, each piece in the next free place of its
// grid, so a new one joins at the end and moves none. Plots lie on a lattice that grows by the row or the column that
// keeps it nearest to the window's shape. The same project always draws the same model, for everyone in it. Pure; one
// unit is a pixel at zoom 1.
import type { Pose } from './camera.ts'
import type { Island, Piece, TaskPiece } from './map-model.ts'
import type { Line } from './order-rows.ts'
import type { Lie } from './set/lie.ts'
import type { Line as Said } from './use-digest.ts'

export interface Point {
  x: number
  y: number
}

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

interface Grid {
  w: number
  h: number
  gap: number
  cols: number
  rows: number
}

export const TASK: Grid = { w: 204, h: 64, gap: 14, cols: 2, rows: 8 }
export const SHEET: Grid = { w: 122, h: 146, gap: 18, cols: 3, rows: 4 }
/** The reports no goal's work made have no work beside them: they take the whole plot. */
const LOOSE_SHEET: Grid = { ...SHEET, cols: 5, rows: 4 }

const across = (g: Grid, cols = g.cols) => cols * (g.w + g.gap) - g.gap
const down = (g: Grid, rows: number) => rows * (g.h + g.gap) - g.gap

/** The plot's own margins: around it, over the first row for the goal's name, and between its two grids. */
const PAD = 32
const HEAD = 172
const GUTTER = 42
const RESULTS = PAD + across(TASK) + GUTTER
const NARROW = RESULTS + across(SHEET, 2) + PAD
const WIDE = RESULTS + across(SHEET) + PAD
/** The street between two plots. */
const STREET = 92

export interface Spot {
  piece: Piece
  x: number
  y: number
  w: number
  h: number
  /** From how high it begins, where that isn't the floor; and how tall it stands, where that isn't its own. */
  foot?: number
  tall?: number
  /** One of a pile, or too small to be read: its words are not there. */
  piled?: true
  /** What is said of it here, in place of where it stands. */
  says?: string
  /** How large all of it is, where it stands small behind something else. */
  size?: number
  /** Its name stands upright at its side, this wide, and not on it. */
  named?: number
  /** That name is before it instead, under its near edge. */
  under?: true
  /** It is a row of a list, with all of this on its line (order-rows.ts). */
  line?: Line
  /** It is larger than the rest, and so is its name. */
  called?: true
  /** It is open, and all of it is written on it (page.ts). */
  page?: true
  /** It lies before whoever has it, and a thread goes to it from its goal (order-round.ts). */
  away?: true
}

export interface Land {
  island: Island
  /** The middle of its plot. */
  x: number
  y: number
  /** Where its name begins, and what it is for: the corners of their text. */
  name: Point & { w?: number }
  aim: Point & { w: number }
  /** Where what can be done to it goes, where that isn't under its name (order-rows.ts). */
  acts?: Point
  /** Its pieces, each at its place on the map. */
  spots: readonly Spot[]
  /** What of it isn't here: its name says how many, and its full view has them. */
  beyond: number
  /** Where it says how many more it holds, and opens to all of them (order-board.ts). */
  more?: Point
  /** What is said under its name of what is no piece (Updates). */
  lines?: readonly Said[]
  /** Nothing is new: these are the last that came in (Updates). */
  last?: boolean
  /** What of a goal is to be done first, said under how far it is (order-goals.ts). */
  next?: TaskPiece
  box: Box
  /** What it is, where it isn't a goal as the map has it (arrange.ts). */
  form?: 'goal' | 'tower' | 'zone' | 'far' | 'ground'
  /** Whose it is, among a person's projects (shelf.ts). */
  of?: string
  /** Whether a press on it goes in. */
  enters?: boolean
  /** Whether what stands on it is read from where all of it is seen. */
  reads?: true
  /** How large all of it is drawn. */
  size?: number
}

/** Someone's place at the table: what they have lies before them. */
export interface Hold extends Point {
  /** Their account where the board has it, else their name. */
  id: string
  name: string
  /** The keys of all that they have. */
  keys: ReadonlySet<string>
  /** They are seen on their seat, and it says who they are. */
  seated: boolean
  /** Its name ends there, and doesn't begin. */
  ends?: boolean
}

export interface Chart {
  lands: readonly Land[]
  box: Box
  /** From where all of it is looked at, and how near, when that isn't from the map's own corner. */
  look?: Look | undefined
  /** And from where the one that is open is, while no page of it is. */
  inside?: Pose
  /** Where the room round it has it (docs/plans/studio-room.md): on its table, its board, its shelves or its ledge; left out, there is none. */
  lies?: { on: 'table' | 'board' | 'shelf' | 'ledge'; lie: Lie }
  /** Who has what, by where it lies. */
  holds?: readonly Hold[]
  /** The room is open and clear: its goals are rows (order-clear.ts). */
  clear?: true
}

export interface Look {
  pose: Pose
  most: number
  least: number
  /** The same from near: a piece that is open is looked at as the rest are. */
  holds?: true
  /** It is longer than the window and goes under it, as near as it is. */
  rolls?: true
  /** Coming near one by hand goes into it. */
  nears?: true
  /** What is looked at, where that isn't what stands there: all of the table, or the board. */
  whole?: Box
  /** From so many times as far, through as much longer a lens. */
  lens?: number
}

export const boxOf = ({ box }: Pick<Land, 'box'>) => ({ w: box.right - box.left, h: box.bottom - box.top })

const reach = (points: readonly { x: number; y: number; w: number; h: number }[]): Box => ({
  left: Math.min(...points.map((p) => p.x - p.w / 2)),
  top: Math.min(...points.map((p) => p.y - p.h / 2)),
  right: Math.max(...points.map((p) => p.x + p.w / 2)),
  bottom: Math.max(...points.map((p) => p.y + p.h / 2)),
})

export type Place = Omit<Spot, 'piece'>

/** The first places of a grid, row by row from its corner. */
function places(n: number, grid: Grid, corner: Point): Place[] {
  return Array.from({ length: Math.min(n, grid.cols * grid.rows) }, (_, i) => ({
    x: corner.x + (i % grid.cols) * (grid.w + grid.gap) + grid.w / 2,
    y: corner.y + Math.floor(i / grid.cols) * (grid.h + grid.gap) + grid.h / 2,
    w: grid.w,
    h: grid.h,
  }))
}

const seat = (pieces: readonly Piece[], grid: Grid, corner: Point): Spot[] =>
  places(pieces.length, grid, corner).flatMap((at, i) => {
    const piece = pieces[i]
    return piece ? [{ piece, ...at }] : []
  })

const rowsOf = (n: number, grid: Grid) => Math.min(grid.rows, Math.ceil(n / grid.cols))
const sheetsOf = (island: Island) => (island.goal ? SHEET : LOOSE_SHEET)

/** How deep a plot is with this many pieces; never shorter than one row of reports. */
const tall = (tasks: number, results: number, sheets: Grid) =>
  HEAD + Math.max(down(SHEET, 1), down(TASK, rowsOf(tasks, TASK)), down(sheets, rowsOf(results, sheets))) + PAD

/** What a plot keeps clear under it: itself with one more of each, so one that joins seldom moves its neighbours. */
const kept = (island: Island) => tall(island.tasks.length + 1, island.results.length + 1, sheetsOf(island))

export function landOf(island: Island, { x, y }: Point): Land {
  const sheets = sheetsOf(island)
  const work = seat(island.tasks, TASK, { x: x + PAD, y: y + HEAD })
  const made = seat(island.results, sheets, { x: x + (island.goal ? RESULTS : PAD), y: y + HEAD })
  const w = island.goal && island.results.length > 2 ? WIDE : NARROW
  const h = tall(island.tasks.length, island.results.length, sheets)
  return {
    island,
    x: x + w / 2,
    y: y + h / 2,
    name: { x: x + PAD, y: y + PAD },
    aim: { x: x + RESULTS, y: y + PAD, w: w - RESULTS - PAD },
    spots: [...work, ...made],
    beyond: island.tasks.length + island.results.length - work.length - made.length,
    box: { left: x, top: y, right: x + w, bottom: y + h },
  }
}

/** A usual plot with its street, and how wide for its height a lattice of them fills a window seen from its corner. */
const CELL = { w: WIDE + STREET, h: 470 }
const SHAPE = 1.45

/** How the goals are set out: for a window that is so wide for its height, with so much floor before each row. */
export interface Setting {
  shape: number
  street: number
  /** Only the goals: the section isn't about the reports outside them. */
  goals?: true
}

const OWN: Setting = { shape: SHAPE, street: STREET }
/** Seen from low, in the room behind every section but the map (world/): wide, and with a goal's name before it. */
export const LONG: Setting = { shape: 2.7, street: 340 }
/** Under Home's cards there is the whole width of the window and little of its height: two rows, side by side. */
export const LONGER: Setting = { shape: 4.4, street: 300 }
/** Among a person's projects it has the height of the window: as deep as it is wide. */
export const DEEP: Setting = { shape: 1.5, street: 330 }

/** How far a lattice is from a shape, either way. */
const off = (cols: number, rows: number, shape: number, cell: typeof CELL) =>
  Math.abs(Math.log((cols * cell.w) / (rows * cell.h) / shape))

/** The lattice's cells in the order they are taken, the same however many follow: each goal keeps the one it took. */
export function cells(n: number, shape = OWN.shape, cell = CELL): { col: number; row: number }[] {
  const taken = [{ col: 0, row: 0 }]
  let [cols, rows] = [1, 1]
  while (taken.length < n) {
    const wider = off(cols + 1, rows, shape, cell) < off(cols, rows + 1, shape, cell)
    if (wider) for (let row = 0; row < rows; row += 1) taken.push({ col: cols, row })
    else for (let col = 0; col < cols; col += 1) taken.push({ col, row: rows })
    if (wider) cols += 1
    else rows += 1
  }
  return taken.slice(0, n)
}

export function chartOf(all: readonly Island[], { shape, street, goals }: Setting = OWN): Chart {
  const islands = goals ? all.filter((i) => i.goal !== null) : all
  const at = cells(islands.length, shape)
  const deep: number[] = []
  islands.forEach((island, i) => {
    const row = at[i]?.row ?? 0
    deep[row] = Math.max(deep[row] ?? 0, kept(island))
  })
  const topOf = (row: number) => deep.slice(0, row).reduce((sum, h) => sum + h + street, 0)
  const lands = islands.map((island, i) => {
    const { col, row } = at[i] ?? { col: 0, row: 0 }
    return landOf(island, { x: col * (WIDE + STREET), y: topOf(row) })
  })
  return { lands, box: lands.length > 0 ? union(lands.map((l) => l.box)) : PLOT.box }
}

/** Where the first goal will stand, and the places its work will take: all there is of a project with none. */
export const PLOT = {
  box: { left: 0, top: 0, right: NARROW, bottom: tall(4, 2, SHEET) },
  places: [...places(4, TASK, { x: PAD, y: HEAD }), ...places(2, SHEET, { x: RESULTS, y: HEAD })],
}

export const union = (boxes: readonly Box[]): Box => ({
  left: Math.min(...boxes.map((b) => b.left)),
  top: Math.min(...boxes.map((b) => b.top)),
  right: Math.max(...boxes.map((b) => b.right)),
  bottom: Math.max(...boxes.map((b) => b.bottom)),
})

export const boxAround = reach

const MAKING = 'making:'
/** A task named by the decision it waits on (use-where.ts). */
const DECIDES = 'decision:'

/** The piece an address names. A report that was still being made then is found by the task it came from. */
export function spotAt(chart: Chart, key: string): Spot | null {
  const spots = chart.lands.flatMap((l) => l.spots)
  const task = key.startsWith(MAKING) ? key.slice(MAKING.length) : null
  const made = (p: Piece) => task !== null && p.kind === 'report' && p.taskId === task
  const decision = key.startsWith(DECIDES) ? key.slice(DECIDES.length) : null
  const waits = (p: Piece) => decision !== null && p.kind === 'task' && p.decisionId === decision
  return spots.find((s) => s.piece.key === key) ?? spots.find((s) => made(s.piece) || waits(s.piece)) ?? null
}

/** The table with nothing on it. */
export const BARE: Chart = chartOf([], LONG)
