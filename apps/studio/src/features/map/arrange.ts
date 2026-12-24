// How the same pieces are set out for what a person asks of the project (docs/plans/project-map.md). There is one canvas: a
// section is an order of it, and the pieces go from one to the next by themselves. The map has every goal with its work and
// what came of it (order-map.ts); Goals, Tasks and Knowledge are order-goals.ts, order-work.ts and order-knowledge.ts.
// Updates brings forward what changed, with the project small behind it. Pure; the camera's part is `look`.
import type { Order } from '../../app/map.ts'
import { chartOf, LONGER, type Chart, type Land } from './map-layout.ts'
import type { Island, Piece } from './map-model.ts'
import { goalsOf, sheeted, stripsOf, tabled } from './order-goals.ts'
import { knowledgeOf } from './order-knowledge.ts'
import { clearOf } from './order-clear.ts'
import { mapOf, STRAIGHT } from './order-map.ts'
import { roundOf } from './order-round.ts'
import { LINES, rowsOf } from './order-rows.ts'
import { boardOf } from './order-board.ts'
import { CAME_LAST, lastOf, ledgeOf, THESE } from './order-ledge.ts'
import { shelvesOf } from './order-shelf.ts'
import { workOf } from './order-work.ts'
import {
  across,
  BESIDE,
  captioned,
  LEAF,
  LEAF_IN_HAND,
  deepOf,
  done,
  acrossNamed,
  group,
  groupOn,
  lookFrom,
  namedAt,
  type Asked,
  type Named,
} from './order.ts'
import { withPage } from './page.ts'
import { smaller } from './shelf.ts'

// ── Updates ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The whole project, small, behind what changed. */
const SMALL = 0.44

const NEWS: { task: Named; hand: Named } = {
  task: { w: 60, h: 46, name: 212, row: 76, col: 40 },
  hand: { w: 46, h: 40, name: 268, row: 44, col: 0 },
}
/** Room for its name; between the tasks and the reports; and the most tasks in a column. */
const TRAY = { name: 74, over: 68, between: 60, down: 4 }
/** Room for a report's name, and what is said of it, before its sheets. */
const SAID = 84

type Told = readonly { piece: Piece; says: string }[]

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
  const long = sheets.length > 0 ? LEAF.h + SAID : 0
  const deep = Math.max(deepOf(tasks.length, cols, NEWS.task), long)
  const right = wide + (sheets.length > 0 ? across(sheets.length, { w: LEAF.name, gap: BESIDE }) : -by)
  return {
    box: { left: 0, top: 0, right: Math.max(300, right), bottom: deep + TRAY.name },
    name: { x: 0, y: deep + 36 },
    spots: [
      ...namedAt(tasks, NEWS.task, cols, { x: 0, y: deep, back: true }),
      ...sheets.map(({ piece, says }, i) => ({
        ...captioned(piece, LEAF, { x: wide + i * (LEAF.name + BESIDE), line: deep - SAID }),
        says,
      })),
    ],
  }
}

/** A phone goes down from its name: the tasks, and the reports under them. */
function onPhone({ tasks, sheets, by }: Halves, said: number) {
  const over = TRAY.over + said
  const under = over + deepOf(tasks.length, 1, NEWS.hand) + by
  return {
    box: {
      left: 0,
      top: 0,
      right: acrossNamed(1, NEWS.hand),
      bottom: under + deepOf(sheets.length, 1, LEAF_IN_HAND),
    },
    name: { x: 0, y: 6 },
    spots: [
      ...namedAt(tasks, NEWS.hand, 1, { x: 0, y: over, back: false }),
      ...namedAt(sheets, LEAF_IN_HAND, 1, { x: 0, y: under, back: false }),
    ],
  }
}

/** What changed, together, nearest to the person. */
function trayOf(pieces: Told, { narrow, lines }: Asked): Land {
  const tasks = pieces.filter(({ piece }) => piece.kind === 'task')
  const sheets = pieces.filter(({ piece }) => piece.kind !== 'task')
  const halves = { tasks, sheets, by: tasks.length > 0 && sheets.length > 0 ? TRAY.between : 0 }
  const told = lines.slice(0, LINES.most)
  const said = told.length * (narrow ? LINES.hand : LINES.desk)
  const set = narrow ? onPhone(halves, said) : onDesk(halves)
  // On a desk its words are before all of it, with the floor to themselves; on a phone they are over it.
  const box = narrow ? set.box : { ...set.box, bottom: set.box.bottom + said }
  const land = groupOn(group('new', 'Since you last looked', [], []), {
    ...set,
    box,
    beyond: lines.length - told.length,
  })
  return { ...land, lines: told }
}

/** What waits on the person first. */
const byWait = (news: Told) =>
  news.toSorted((a, b) => Number(b.piece.standing === 'yours') - Number(a.piece.standing === 'yours'))

/** Nothing came forward: in the hand the last that came are there; elsewhere all of it is where the map has it. */
function nothingNew(all: readonly Island[], asked: Asked): Chart {
  const last = asked.clear ? lastOf(all) : []
  if (last.length === 0) return mapOf(all, asked)
  const tray = { ...trayOf(last, { ...asked, lines: [THESE] }), last: true, island: CAME_LAST }
  return done({ lands: [tray] }, { pose: STRAIGHT, most: 1.06, least: 0.88, holds: true })
}

function updatesOf(all: readonly Island[], asked: Asked): Chart {
  const { changed, narrow } = asked
  const news = all
    .flatMap((i) => [...i.tasks, ...i.results])
    .flatMap((piece) => {
      const says = changed.get(piece.key)
      return says === undefined ? [] : [{ piece, says }]
    })
  // By the window of the room, or the same with it open and clear; all of them on the floor once there are more than fit.
  if ((asked.room || asked.clear) && !narrow && asked.open === null) return ledgeOf(byWait(news), asked, all)
  if (news.length === 0 && asked.lines.length === 0) return nothingNew(all, asked)
  const tray = trayOf(byWait(news), asked)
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

/** What hangs on a wall, or stands on its shelves, has already what is open before it. */
const isUpright = ({ look }: Chart) => look?.lens !== undefined && look.holds === true

/** The bar is over it there: no edge of the table is behind what that says. */
const WHOLLY = 2.1
/** A list, and all of it in the hand, is seen from straight over it: the table is the sheet it lies on. */
const onSheet = (chart: Chart): Chart =>
  chart.lands.length === 0
    ? chart
    : sheeted(
        {
          ...chart,
          ...(chart.look && !chart.look.rolls && { look: { ...chart.look, pose: STRAIGHT }, inside: STRAIGHT }),
          clear: true,
        },
        WHOLLY,
      )

/** Where everything stands in this order, with the piece that is open as its own page. */
export const arranged = (order: Order, islands: readonly Island[], asked: Asked): Chart =>
  asked.room && (asked.rows !== undefined || asked.narrow)
    ? onSheet(setOutIn(order, islands, { ...asked, room: false, clear: true }))
    : setOutIn(order, islands, asked)

function setOutIn(order: Order, islands: readonly Island[], asked: Asked): Chart {
  const { rows, page, narrow } = asked
  const chart = rows ? rowsOf(order, islands, rows, asked) : inOrder(order, islands, asked)
  // In a list, as on a phone, what is under it goes down for it.
  const read = page && !isUpright(chart) ? withPage(chart, page, narrow || rows !== undefined) : chart
  // The map's own table keeps its size: only what is open on it takes all of it.
  return chart.lies?.on === 'table' && !chart.clear && !(chart.holds && !page) ? tabled(read) : read
}

/** On the shelves while there are any to stand there; all of them, once there are more than those hold, are on the floor. */
function reportsOf(islands: readonly Island[], asked: Asked): Chart {
  const some = islands.some((i) => i.results.length > 0)
  const shelved = (asked.room || asked.clear) && !asked.narrow && asked.open === null && some
  return shelved ? shelvesOf(islands, asked) : knowledgeOf(islands, asked)
}

/** On the table of the room, in lines with it open and clear, or where the map has always had them. */
function goalsOn(islands: readonly Island[], asked: Asked): Chart {
  if (asked.clear) return asked.narrow ? stripsOf(islands, asked) : clearOf(islands, asked)
  return asked.room ? roundOf(islands, asked) : mapOf(islands, asked)
}

function inOrder(order: Order, islands: readonly Island[], asked: Asked): Chart {
  if (islands.length === 0) return chartOf(islands)
  if (order === 'map') return goalsOn(islands, asked)
  if (order === 'goals') return goalsOf(islands, asked)
  if (order === 'work')
    return (asked.room || asked.clear) && !asked.narrow ? boardOf(islands, asked) : workOf(islands, asked)
  return order === 'knowledge' ? reportsOf(islands, asked) : updatesOf(islands, asked)
}
