// How the same pieces are set out for what a person asks of the project (docs/plans/project-map.md). There is one canvas: a
// section is an order of it, and the pieces go from one to the next by themselves. The map has every goal with its work and
// what came of it; Goals and Tasks are order-goals.ts and order-work.ts. Knowledge has the reports on a stair of months, the
// last one in front. Updates brings forward what changed, with the project small behind it. Pure; the camera's part is `look`.
import type { Order } from '../../app/map.ts'
import { chartOf, LONGER, TOP, type Chart, type Land, type Point, type Spot } from './map-layout.ts'
import type { Island, MakingPiece, Piece, ReportPiece } from './map-model.ts'
import { goalsOf } from './order-goals.ts'
import { workOf } from './order-work.ts'
import {
  across,
  deepOf,
  done,
  down,
  from,
  acrossNamed,
  group,
  groupOn,
  lookFrom,
  namedAt,
  rows,
  type Asked,
  type Named,
} from './order.ts'
import { smaller } from './shelf.ts'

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

const NEWS: { task: Named; hand: Named; sheet: { w: number; h: number; gap: number } } = {
  task: { w: 60, h: 46, name: 212, row: 76, col: 40 },
  hand: { w: 46, h: 40, name: 268, row: 44, col: 0 },
  sheet: { w: 156, h: 188, gap: 22 },
}
/** Room for its name; between the tasks and the reports; and the most tasks in a column. */
const TRAY = { name: 64, over: 68, between: 60, down: 4 }

type Told = readonly { piece: Piece; says: string }[]

/** The reports that changed, each a page on the floor to be read where it lies, from a corner. */
function pagesOf(sheets: Told, cols: number, corner: Point): Spot[] {
  const places = rows(sheets.length, NEWS.sheet, cols, corner)
  return sheets.flatMap((p, i): Spot[] => {
    const place = places[i]
    return place ? [{ ...p, ...place, foot: 0, onFloor: true }] : []
  })
}

interface Halves {
  tasks: Told
  sheets: Told
  /** What is between the two, where there are both. */
  by: number
}

/** On a desk all of it goes back from the line its name is on, the reports beside the tasks. */
function onDesk({ tasks, sheets, by }: Halves) {
  const cols = Math.max(1, Math.ceil(tasks.length / TRAY.down))
  const wide = tasks.length > 0 ? acrossNamed(cols, NEWS.task) + by : 0
  const long = sheets.length > 0 ? NEWS.sheet.h : 0
  const deep = Math.max(deepOf(tasks.length, cols, NEWS.task), long)
  const right = wide + (sheets.length > 0 ? across(sheets.length, NEWS.sheet) : -by)
  return {
    box: { left: 0, top: 0, right: Math.max(300, right), bottom: deep + TRAY.name },
    name: { x: 0, y: deep + 26 },
    spots: [
      ...namedAt(tasks, NEWS.task, cols, { x: 0, y: deep, back: true }),
      ...pagesOf(sheets, Math.max(1, sheets.length), { x: wide, y: deep - long }),
    ],
  }
}

/** A phone goes down from its name: the tasks, and the reports under them. */
function onPhone({ tasks, sheets, by }: Halves) {
  const under = TRAY.over + deepOf(tasks.length, 1, NEWS.hand) + by
  return {
    box: {
      left: 0,
      top: 0,
      right: acrossNamed(1, NEWS.hand),
      bottom: under + down(Math.ceil(sheets.length / 2), NEWS.sheet),
    },
    name: { x: 0, y: 6 },
    spots: [
      ...namedAt(tasks, NEWS.hand, 1, { x: 0, y: TRAY.over, back: false }),
      ...pagesOf(sheets, 2, { x: 0, y: under }),
    ],
  }
}

/** What changed, together, nearest to the person. */
function trayOf(pieces: Told, { narrow, more }: Asked): Land {
  const tasks = pieces.filter(({ piece }) => piece.kind === 'task')
  const sheets = pieces.filter(({ piece }) => piece.kind !== 'task')
  const halves = { tasks, sheets, by: tasks.length > 0 && sheets.length > 0 ? TRAY.between : 0 }
  const set = narrow ? onPhone(halves) : onDesk(halves)
  return groupOn(group('new', 'Since you last looked', [], []), { ...set, beyond: more })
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
    { pose: lookFrom(4, 48, narrow), most: 1.06, least: narrow ? 0.88 : 0.55, holds: true },
  )
}

/** Where everything stands in this order. */
export function arranged(order: Order, islands: readonly Island[], asked: Asked): Chart {
  if (islands.length === 0 || order === 'map') return chartOf(islands)
  if (order === 'goals') return goalsOf(islands, asked)
  if (order === 'work') return workOf(islands, asked)
  return order === 'knowledge' ? knowledgeOf(islands, asked) : updatesOf(islands, asked)
}
