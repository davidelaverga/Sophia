// How the same pieces are set out for what a person asks of the project (docs/plans/project-map.md). There is one canvas: a
// section is an order of it, and the pieces go from one to the next by themselves. The map has every goal with its work and
// what came of it. Goals stacks each goal's work: how tall it stands is how far it is. Tasks brings the work of every goal
// together by who it waits for, what waits on this person nearest. Knowledge has the reports on a stair of months, the last
// one in front. Updates brings forward what changed, with the project small behind it. Pure; the camera's part is `look`.
import type { Order } from '../../app/map.ts'
import { rad, type Pose } from './camera.ts'
import {
  boxOf,
  chartOf,
  landOf,
  LONGER,
  TOP,
  union,
  type Chart,
  type Land,
  type Point,
  type Spot,
} from './map-layout.ts'
import type { Island, MakingPiece, Piece, ReportPiece, TaskPiece } from './map-model.ts'
import { smaller } from './shelf.ts'

/** What an order is asked besides the pieces. */
export interface Asked {
  /** The goal or the group that is open: its pieces are laid out to be read. */
  open: string | null
  /** A phone: one thing under another. */
  narrow: boolean
  /** Updates: what changed, by the pieces' keys, and what is said of each. */
  changed: ReadonlyMap<string, string>
  /** How much more changed that is no piece: the list has it. */
  more: number
  /** This year, so a month of another says which. */
  year: number
}

const from = (turn: number, up: number): Pose => ({ turn: rad(turn), up: rad(up), held: 1 })

/** A phone is narrow and held close: it looks almost straight down, so each land is as wide as the window all the way. */
const HELD = { turn: 3, up: 66 }
const lookFrom = (turn: number, up: number, narrow: boolean): Pose =>
  narrow ? from(Math.sign(turn) * HELD.turn, HELD.up) : from(turn, up)

const done = (chart: { lands: readonly Land[] }, look: Chart['look']): Chart => ({
  lands: chart.lands,
  box: chart.lands.length > 0 ? union(chart.lands.map((l) => l.box)) : chartOf([]).box,
  look,
})

/** The first places of rows this wide, from a corner. */
function rows(n: number, size: { w: number; h: number; gap: number }, cols: number, { x, y }: Point) {
  return Array.from({ length: n }, (_, i) => ({
    x: x + (i % cols) * (size.w + size.gap) + size.w / 2,
    y: y + Math.floor(i / cols) * (size.h + size.gap) + size.h / 2,
    w: size.w,
    h: size.h,
  }))
}
const across = (cols: number, { w, gap }: { w: number; gap: number }) => cols * (w + gap) - gap
const down = (n: number, { h, gap }: { h: number; gap: number }) => (n > 0 ? n * (h + gap) - gap : 0)

// ── Goals ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const TOWER = { w: 336, h: 282, pad: 28, street: { x: 82, y: 196 } }
/** No stack is taller than this, however much its goal holds. */
const TALLEST = 178
const BLOCK = { w: 172, h: 104 }
const PAGE = { w: 96, h: 116 }
/** How tall each stands in its goal's stack: what is done or under way is built, what isn't yet is a thin floor over it. */
const FLOOR: Readonly<Record<TaskPiece['standing'], number>> = {
  done: 27,
  moving: 27,
  waiting: 27,
  yours: 27,
  stopped: 7,
  planned: 7,
}
/** From the ground up. */
const BUILT: readonly TaskPiece['standing'][] = ['done', 'stopped', 'waiting', 'moving', 'yours', 'planned']
/** What waits on this person stands out of the stack, towards them. */
const OUT = 34

function stackOf(tasks: readonly TaskPiece[], at: Point): Spot[] {
  let foot = TOP
  const squeeze = Math.min(1, TALLEST / tasks.reduce((sum, t) => sum + FLOOR[t.standing] + 2, 1))
  return tasks
    .toSorted((a, b) => BUILT.indexOf(a.standing) - BUILT.indexOf(b.standing))
    .map((piece): Spot => {
      const tall = FLOOR[piece.standing] * squeeze
      const spot: Spot = {
        piece,
        x: at.x,
        y: at.y + (piece.standing === 'yours' ? OUT : 0),
        ...BLOCK,
        foot,
        tall,
        piled: true,
      }
      foot += tall + 2 * squeeze
      return spot
    })
}

const thick = (p: ReportPiece | MakingPiece) => 9 + Math.min(p.kind === 'report' ? p.cited : 4, 8) * 1.6

function pileOf(results: readonly (ReportPiece | MakingPiece)[], at: Point): Spot[] {
  let foot = TOP
  return results.map((piece, i): Spot => {
    const tall = thick(piece)
    // Never quite one over the other, as a hand leaves them.
    const spot: Spot = {
      piece,
      x: at.x + ((i * 5) % 9) - 4,
      y: at.y + ((i * 7) % 11) - 5,
      ...PAGE,
      foot,
      tall,
      piled: true,
    }
    foot += tall + 1
    return spot
  })
}

function towerOf(island: Island, { x, y }: Point): Land {
  const { w, h, pad } = TOWER
  const back = y + pad + BLOCK.h / 2 - 6
  return {
    island,
    form: 'tower',
    enters: true,
    x: x + w / 2,
    y: y + h / 2,
    name: { x: x + pad, y: y + h - 112, w: w - pad * 2 + 8 },
    aim: { x, y, w },
    spots: [
      ...stackOf(island.tasks, { x: x + pad + BLOCK.w / 2, y: back }),
      ...pileOf(island.results, { x: x + w - pad - PAGE.w / 2, y: back }),
    ],
    beyond: 0,
    box: { left: x, top: y, right: x + w, bottom: y + h },
  }
}

/** What asks for the person first, then what moves, then what hasn't begun, and what is done last. */
function rank(island: Island): number {
  if (island.tasks.some((t) => t.standing === 'yours')) return 0
  if (island.tasks.some((t) => t.standing === 'moving') || island.results.some((r) => r.kind === 'making')) return 1
  return island.total > 0 && island.done === island.total ? 3 : 2
}

/** Where the nth of a line begins. */
const till = (list: readonly number[], n: number, street: number) =>
  list.slice(0, n).reduce((sum, s) => sum + s + street, 0)

function goalsOf(all: readonly Island[], { open, narrow }: Asked): Chart {
  const asked = all.filter((i) => i.goal !== null).toSorted((a, b) => rank(a) - rank(b))
  const cols = narrow ? 1 : asked.length < 4 ? Math.max(1, asked.length) : Math.min(4, Math.ceil(asked.length / 2))
  // What comes first stands nearest: the row in front, from its left. A phone goes down from the top.
  const lined = Array.from({ length: Math.ceil(asked.length / cols) }, (_, r) => asked.slice(r * cols, (r + 1) * cols))
  const goals = narrow ? asked : lined.toReversed().flat()
  const at = { x: 0, y: 0 }
  const size = goals.map((g) => (g.id === open ? boxOf(landOf(g, at)) : TOWER))
  const wide = Array.from({ length: cols }, (_, c) =>
    Math.max(0, ...size.filter((_s, i) => i % cols === c).map((s) => s.w)),
  )
  const lines = Array.from({ length: Math.ceil(goals.length / cols) }, (_, r) =>
    Math.max(...size.slice(r * cols, (r + 1) * cols).map((s) => s.h)),
  )
  const lands = goals.map((g, i) => {
    const corner = { x: till(wide, i % cols, TOWER.street.x), y: till(lines, Math.floor(i / cols), TOWER.street.y) }
    return g.id === open ? { ...landOf(g, corner), enters: true } : towerOf(g, corner)
  })
  return done({ lands }, { pose: lookFrom(-13, 43, narrow), most: 1.02, least: narrow ? 0.62 : 0.5 })
}

// ── Tasks ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const PAD = 24
const HEAD = 76
const STREET = 38
const CARD = { w: 218, h: 80, gap: 14 }
/** What waits on this person says what it asks: as wide as two, while there are few. */
const CALL = { w: 450, h: 106, gap: 14 }
const CALLS = { w: 218, h: 128, gap: 14 }
const DONE = { w: 178, h: 108, gap: 46, tall: 11, high: 12 }
const MOST = { cards: 18, piles: 4 }

const group = (id: string, title: string, tasks: readonly TaskPiece[], results: Island['results'] = []): Island => ({
  id: `group:${id}`,
  goal: null,
  title,
  outcome: null,
  done: 0,
  total: 0,
  tasks,
  results,
})

type Size = typeof CARD

/** Its group says how it stands, so it says who has it. */
function whoOf(piece: Piece): Pick<Spot, 'says'> {
  if (piece.kind !== 'task' || piece.standing === 'yours' || piece.standing === 'waiting') return {}
  return { says: piece.doer ?? (piece.standing === 'planned' ? 'Unassigned' : piece.note) }
}

interface Zone {
  size: Size
  cols: number
  wide?: number | undefined
  /** It was pressed open, so a press on it puts it back. */
  opens?: boolean
}

function zoneOf(island: Island, corner: Point, { size, cols, wide, opens }: Zone): Land {
  const pieces: readonly Piece[] = [...island.tasks, ...island.results].slice(0, MOST.cards)
  const at = rows(pieces.length, size, cols, { x: corner.x + PAD, y: corner.y + HEAD })
  const w = wide ?? across(Math.min(cols, Math.max(1, pieces.length)), size) + PAD * 2
  const h = HEAD + down(Math.ceil(pieces.length / cols), size) + PAD
  return {
    island,
    form: 'zone',
    reads: true,
    ...(opens && { enters: true }),
    x: corner.x + w / 2,
    y: corner.y + h / 2,
    name: { x: corner.x + PAD, y: corner.y + 22, w: w - PAD * 2 },
    aim: { ...corner, w },
    spots: pieces.flatMap((piece, i) => {
      const place = at[i]
      return place ? [{ piece, ...place, ...whoOf(piece) }] : []
    }),
    beyond: island.tasks.length + island.results.length - pieces.length,
    box: { left: corner.x, top: corner.y, right: corner.x + w, bottom: corner.y + h },
  }
}

/** What is done is stacked out of the way: pressed, it is laid out like the rest. */
function heapOf(island: Island, corner: Point, wide?: number): Land {
  const { tasks } = island
  const heaps = Math.min(MOST.piles, Math.max(1, Math.ceil(tasks.length / DONE.high)))
  const cols = wide === undefined ? 1 : Math.min(2, heaps)
  const at = rows(heaps, DONE, cols, { x: corner.x + PAD, y: corner.y + PAD })
  const w = wide ?? across(cols, DONE) + PAD * 2
  const h = PAD + down(Math.ceil(heaps / cols), DONE) + HEAD
  return {
    island,
    form: 'zone',
    enters: true,
    x: corner.x + w / 2,
    y: corner.y + h / 2,
    // In front of what is stacked, which would hide it.
    name: { x: corner.x + PAD, y: corner.y + h - 44, w: w - PAD * 2 },
    aim: { ...corner, w },
    spots: tasks.flatMap((piece, i) => {
      const place = at[i % heaps]
      const foot = TOP + Math.floor(i / heaps) * (DONE.tall + 2)
      return place ? [{ piece, ...place, foot, tall: DONE.tall, piled: true }] : []
    }),
    beyond: 0,
    box: { left: corner.x, top: corner.y, right: corner.x + w, bottom: corner.y + h },
  }
}

const heightOf = ({ box }: Land) => box.bottom - box.top

/** The work of every goal, by who it waits for. */
function groupsOf(all: readonly Island[]) {
  const tasks = all.flatMap((i) => i.tasks)
  const making = all.flatMap((i) => i.results.filter((r) => r.kind === 'making'))
  const of = (...standing: TaskPiece['standing'][]) => tasks.filter((t) => standing.includes(t.standing))
  return {
    yours: group('yours', 'For you', of('yours')),
    active: group('active', 'Active', of('moving', 'waiting'), making),
    next: group('next', 'Up next', of('planned')),
    complete: group('complete', 'Complete', of('done')),
    closed: group('closed', 'Closed', of('stopped')),
  }
}

const has = (island: Island) => island.tasks.length + island.results.length > 0

/** A phone has them one under another, what waits on the person first. */
function inLine(groups: Groups, open: string | null): Land[] {
  const size = { w: 312, h: 74, gap: 12 }
  const wide = size.w + PAD * 2
  const lands: Land[] = []
  let y = 0
  for (const island of [groups.yours, groups.active, groups.next, groups.complete, groups.closed].filter(has)) {
    const heap = island === groups.complete && open !== island.id
    const call = { ...size, h: 112 }
    const at = { x: 0, y }
    const each = island === groups.yours ? call : size
    const land = heap ? heapOf(island, at, wide) : zoneOf(island, at, { size: each, cols: 1, wide })
    lands.push(land)
    y = land.box.bottom + 26
  }
  return lands
}

type Groups = ReturnType<typeof groupsOf>

/** What comes next, at the left. */
function nextOf({ next }: Groups): Land[] {
  const n = next.tasks.length
  if (n === 0) return []
  return [zoneOf(next, { x: 0, y: 0 }, { size: CARD, cols: n > 12 ? 3 : n > 3 ? 2 : 1 })]
}

/** What is under way, in the middle; and in front, nearest to the person, what waits on them. */
function middleOf({ active, yours }: Groups, x: number): Land[] {
  const n = active.tasks.length + active.results.length
  const wide = n > 8 ? undefined : across(2, CARD) + PAD * 2
  const under = has(active) ? [zoneOf(active, { x, y: 0 }, { size: CARD, cols: n > 8 ? 3 : 2, wide })] : []
  if (!has(yours)) return under
  const y = under.reduce((sum, l) => sum + heightOf(l) + STREET, 0)
  return [
    ...under,
    zoneOf(yours, { x, y }, yours.tasks.length < 4 ? { size: CALL, cols: 1 } : { size: CALLS, cols: 2 }),
  ]
}

/** What is done, at the right, and what was closed. */
function overOf(
  { complete, closed }: Groups,
  { open, x, beside }: { open: boolean; x: number; beside: number },
): Land[] {
  const heap = heapOf(complete, { x, y: 0 })
  // The stack stands level with what is under way, so nothing of the page is over it.
  const lower = Math.max(0, beside - heightOf(heap))
  const cols = complete.tasks.length > 10 ? 3 : 2
  const spread = () => zoneOf(complete, { x, y: 0 }, { size: CARD, cols, opens: true })
  const lands = has(complete) ? [open ? spread() : heapOf(complete, { x, y: lower })] : []
  const y = lands.reduce((_, l) => l.box.bottom + STREET, 0)
  return has(closed) ? [...lands, zoneOf(closed, { x, y }, { size: CARD, cols: 1 })] : lands
}

const pastOf = (lands: readonly Land[], x: number) => Math.max(x, ...lands.map((l) => l.box.right + STREET))

function onTable(groups: Groups, open: string | null): Land[] {
  const next = nextOf(groups)
  const middle = middleOf(groups, pastOf(next, 0))
  const x = pastOf([...next, ...middle], 0)
  const beside = middle[0] ? heightOf(middle[0]) : 0
  return [...next, ...middle, ...overOf(groups, { open: open === groups.complete.id, x, beside })]
}

function workOf(all: readonly Island[], { open, narrow }: Asked): Chart {
  const groups = groupsOf(all)
  const lands = narrow ? inLine(groups, open) : onTable(groups, open)
  return done({ lands }, { pose: lookFrom(-7, 53, narrow), most: 1.08, least: narrow ? 0.88 : 0.66, holds: true })
}

// ── Knowledge ───────────────────────────────────────────────────────────────────────────────────────────────────────

const LEAF = { w: 152, h: 184, gap: 24 }
const STEP = { pad: 20, side: 30, name: 132, rise: 54, most: 5 }

const monthOf = (iso: string, year: number) => {
  const at = new Date(iso)
  const month = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(at)
  return at.getUTCFullYear() === year ? month : `${month} ${String(at.getUTCFullYear())}`
}

/** The reports by the month they are from, the last one first; what is older than the stair is together on its top. */
function monthsOf(all: readonly Island[], year: number) {
  const results = all.flatMap((i) => i.results)
  const making = results.filter((r) => r.kind === 'making')
  const reports = results
    .filter((r) => r.kind === 'report')
    .toSorted((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || b.id.localeCompare(a.id))
  const months = new Map<string, (ReportPiece | MakingPiece)[]>()
  if (making.length > 0) months.set('Under way', [...making])
  for (const r of reports) {
    const month = r.createdAt ? monthOf(r.createdAt, year) : 'Earlier'
    const key = months.has(month) || months.size < STEP.most - 1 ? month : 'Earlier'
    months.set(key, [...(months.get(key) ?? []), r])
  }
  return [...months].map(([title, list]) => group(`month:${title}`, title, [], list))
}

function knowledgeOf(all: readonly Island[], { narrow, year }: Asked): Chart {
  const months = monthsOf(all, year)
  const most = narrow ? 2 : 7
  const cols = Math.min(most, Math.max(1, ...months.map((m) => m.results.length)))
  const [left, head] = narrow ? [STEP.pad, 58] : [STEP.name + STEP.side, STEP.pad]
  const w = left + across(cols, LEAF) + (narrow ? STEP.pad : STEP.side)
  let y = 0
  const lands = months.map((island, i): Land => {
    const h = head + down(Math.ceil(island.results.length / cols), LEAF) + STEP.pad
    const lift = narrow ? 0 : i * STEP.rise
    // The last month is in front; every one before it, a step up and behind.
    const top = narrow ? y : y - h
    y = narrow ? y + h + 26 : top - 10
    const at = rows(island.results.length, LEAF, cols, { x: left, y: top + head })
    return {
      island,
      form: 'step',
      reads: true,
      lift,
      x: w / 2,
      y: top + h / 2,
      name: {
        x: narrow ? STEP.pad : STEP.side,
        y: top + (narrow ? 14 : STEP.pad),
        w: narrow ? w - STEP.pad * 2 : STEP.name - 12,
      },
      aim: { x: 0, y: top, w },
      spots: island.results.flatMap((piece, n) => {
        const place = at[n]
        return place ? [{ piece, ...place, foot: TOP + lift }] : []
      }),
      beyond: 0,
      box: { left: 0, top, right: w, bottom: top + h },
    }
  })
  return done({ lands }, { pose: lookFrom(-9, 50, narrow), most: 1.04, least: narrow ? 0.84 : 0.6 })
}

// ── Updates ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The whole project, small, behind what changed. */
const SMALL = 0.44

const NEWS = {
  task: { w: 252, h: 84, gap: 20 },
  sheet: { w: 156, h: 188, gap: 20 },
  side: 30,
  head: 80,
  least: 520,
  /** Two rows of tasks are as tall as a report beside them: more columns than these, and they take a third. */
  cols: 4,
}

/** What changed, together: the tasks in two rows, and beside them each report as tall as both. */
function trayOf(pieces: readonly { piece: Piece; says: string }[], { narrow, more }: Asked): Land {
  const tasks = pieces.filter(({ piece }) => piece.kind === 'task')
  const sheets = pieces.filter(({ piece }) => piece.kind !== 'task')
  const { side } = NEWS
  const head = NEWS.head + (narrow ? 18 : 0)
  const row = narrow ? { ...NEWS.task, w: 292 } : NEWS.task
  const cols = narrow ? 1 : Math.min(NEWS.cols, Math.ceil(tasks.length / 2))
  const leaves = narrow ? 1 : Math.max(1, sheets.length)
  const [wide, tall] = [across(cols, row), down(Math.ceil(tasks.length / Math.max(1, cols)), row)]
  const beside = !narrow && tasks.length > 0
  const corner = {
    x: side + (beside ? wide + row.gap : 0),
    y: head + (beside || tasks.length === 0 ? 0 : tall + row.gap),
  }
  const places = [
    ...rows(tasks.length, row, Math.max(1, cols), { x: side, y: head }),
    ...rows(sheets.length, NEWS.sheet, leaves, corner),
  ]
  const spots = [...tasks, ...sheets].flatMap((p, i): Spot[] => {
    const place = places[i]
    return place ? [{ ...p, ...place }] : []
  })
  const right = Math.max(...spots.map((s) => s.x + s.w / 2))
  const h = Math.max(...spots.map((s) => s.y + s.h / 2)) + side
  const w = Math.max(narrow ? 0 : NEWS.least, right + side)
  // Few of them stand in the middle.
  const by = Math.max(0, (w - side - right) / 2)
  return {
    island: group('new', 'Since you last looked', [], []),
    form: 'zone',
    reads: true,
    x: w / 2,
    y: h / 2,
    name: { x: side, y: 22, w: w - side * 2 },
    aim: { x: 0, y: 0, w },
    spots: spots.map((s) => ({ ...s, x: s.x + by })),
    beyond: more,
    box: { left: 0, top: 0, right: w, bottom: h },
  }
}

function updatesOf(all: readonly Island[], asked: Asked): Chart {
  const { changed, narrow } = asked
  const news = all
    .flatMap((i) => [...i.tasks, ...i.results])
    .flatMap((piece) => {
      const says = changed.get(piece.key)
      return says === undefined ? [] : [{ piece, says }]
    })
  if (news.length === 0) return { ...chartOf(all), look: { pose: from(12, 38), most: 0.42, least: 0.2 } }
  const tray = trayOf(
    news.toSorted((a, b) => Number(b.piece.standing === 'yours') - Number(a.piece.standing === 'yours')),
    asked,
  )
  const gone = new Set(news.map((n) => n.piece.key))
  const whole = chartOf(all, LONGER)
  const by = { x: tray.x - ((whole.box.left + whole.box.right) / 2) * SMALL, y: -96 - whole.box.bottom * SMALL }
  // What came forward isn't twice on the table: its place back there is empty.
  const behind = whole.lands
    .map((l) => ({ ...l, spots: l.spots.filter((s) => !gone.has(s.piece.key)) }))
    .map((l) => smaller(l, SMALL, by))
  return done(
    { lands: narrow ? [tray] : [tray, ...behind] },
    { pose: lookFrom(9, 47, narrow), most: 1.06, least: narrow ? 0.88 : 0.55, holds: true },
  )
}

/** Where everything stands in this order. */
export function arranged(order: Order, islands: readonly Island[], asked: Asked): Chart {
  if (islands.length === 0 || order === 'map') return chartOf(islands)
  if (order === 'goals') return goalsOf(islands, asked)
  if (order === 'work') return workOf(islands, asked)
  return order === 'knowledge' ? knowledgeOf(islands, asked) : updatesOf(islands, asked)
}
