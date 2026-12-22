// What the camera should show for where a person is (docs/plans/project-map.md): all of the map, one goal, one piece with
// what surrounds it, or everything the field's words find. Pure.
import { spanOf, type LightAt, type Room } from './around.ts'
import { carry, fit, onStageAll, READABLE, WHOLE, type Camera, type View } from './camera.ts'
import {
  boxAround,
  floorOf,
  NAME,
  TOP,
  union,
  type Box,
  type Chart,
  type Land,
  type Look,
  type Spot,
} from './map-layout.ts'

export const PHONE = 720

/** What of the stage nothing covers, for a sheet and what stands around it. */
export const roomOf = ({ w, h, clear }: View): Room => ({
  w: w - clear.left - clear.right,
  h: h - clear.top - clear.bottom,
})

/** How much of its goal is seen over and under a sheet that is looked at. */
const AROUND = 330
const CLOSE = 1.16

export interface Seen {
  land: Land | null
  spot: Spot | null
  /** The project's own records to keep in sight with it. */
  with: readonly Spot[]
  /** Whether they must be, however far: a finished report is looked at from near when they are not at hand. */
  must?: boolean
  /** The whole boxes of what was found; null while nothing is looked for. */
  found: readonly Box[] | null
}

const grown = (b: Box, by: number): Box => ({
  left: b.left - by,
  top: b.top - by,
  right: b.right + by,
  bottom: b.bottom + by,
})

/** A goal is always near enough to be read: what of a long one doesn't fit is a drag away. */
const leastFor = (view: View) => (view.w < PHONE ? 0.78 : 0.84)

/** From afar on a phone the goals' names can still be read; and it comes no nearer than leaves one of them whole across. */
const PHONE_ALL = { least: 0.27, most: 0.4 }

/** As near as the whole model is still seen from its corner. */
const ALOFT = 0.5

/** What was found can always be made out, even when it is all over the project. */
const leastFound = 0.3

/** A phone holds a goal's name and its work across; what came of it is beside them. */
const acrossPhone = (land: Land): Box => ({
  ...land.box,
  right: Math.min(land.box.right, land.name.x + NAME.w + (land.name.x - land.box.left)),
})

export function aimAt(seen: Seen, chart: Chart, view: View): Camera {
  // What the words find stands up out of the model, so it is seen from the corner.
  if (seen.found && seen.found.length > 0)
    return fit(
      seen.found.map((b) => grown(b, 60)),
      view,
      { least: leastFound, most: ALOFT },
    )
  if (chart.look?.holds) return onSection(seen, chart.lands, chart.look, view)
  if (seen.spot) return onPiece(seen.spot, seen, view)
  if (seen.land) return onLand(seen.land, view)
  return chart.look ? onBoard(chart.lands, chart.look, view) : onAll(chart, view)
}

/** A section that is read from where it is: beside what is open all of it is still there, as much smaller as that takes. */
function onSection({ spot, land }: Seen, lands: readonly Land[], look: Look, view: View): Camera {
  if (spot) return onBoard(lands, { ...look, least: 0.5 }, view)
  return onBoard(land?.enters ? [land] : lands, look, view)
}

/** A land with what stands on it: seen from this high, what is taller reaches further back over the table. */
const withTops = (land: Land, reach: number): Box => {
  const tops = land.spots.map((s) => s.y - s.h / 2 - ((s.foot ?? TOP) + (s.tall ?? 20)) * reach)
  return { ...land.box, top: Math.min(land.box.top - floorOf(land) * reach, ...tops) - 14 }
}

/** Of a column of lands, as many as a phone can show whole and be read: the rest is a drag away. */
function underOneAnother(boxes: readonly Box[], least: number, view: View): readonly Box[] {
  const seen = boxes.map((_, i) => boxes.slice(0, i + 1)).filter((some) => fit(some, view).k >= least)
  return seen.at(-1) ?? boxes.slice(0, 1)
}

/** A section's own look at its lands: whole where they can be read, else, as on a phone, from the first of it on. */
function onBoard(lands: readonly Land[], { most, least, pose }: Look, view: View): Camera {
  const every = lands.map((l) => withTops(l, 1 / Math.tan(pose.up)))
  const boxes = view.w < PHONE ? underOneAnother(every, least, view) : every
  const whole = fit(boxes, view, { most })
  const held = view.w < PHONE
  if ((whole.k >= least && !held) || boxes.length === 0) return whole
  const c = fit(boxes, view, { most: held ? most : least, least })
  const all = onStageAll(c, view, boxes)
  return carry(c, view, { x: all.left, y: all.top }, { x: Math.max(all.left, view.clear.left), y: view.clear.top })
}

/**
 * All of it. A phone is too narrow for that: there it fills the height, from its first goal on, and what is beside that
 * one looks in from the edge, a drag away.
 */
function onAll(chart: Chart, view: View): Camera {
  const boxes = (chart.lands.length > 0 ? chart.lands.map((l) => l.box) : [chart.box]).map((b) => grown(b, 30))
  const whole = fit(boxes, view, { most: WHOLE })
  const [first] = chart.lands
  if (!first || view.w >= PHONE || whole.k >= PHONE_ALL.least) return whole
  const c = fit(boxes, view, { ...PHONE_ALL, tall: true })
  const [all, one] = [onStageAll(c, view, boxes), onStageAll(c, view, [first.box])]
  const down = Math.max(0, view.clear.top - all.top)
  return carry(c, view, { x: one.left, y: one.top }, { x: view.clear.left, y: one.top + down })
}

/** One goal: all of it, or as much as can be read, from its name down. */
function onLand(land: Land, view: View): Camera {
  const box = grown(view.w < PHONE ? acrossPhone(land) : land.box, view.w < PHONE ? 0 : 22)
  const c = fit([box], view, { least: leastFor(view), most: 1.12 })
  const seen = (view.h - view.clear.top - view.clear.bottom) / c.k
  return { ...c, y: Math.min(c.y, box.top + seen / 2) }
}

/** The room a sheet keeps when it is shown with others from further: itself and the line under it. */
const SHEET_ROOM = { w: 280, h: 330 }

/** Whether anything stands around a piece: what a report cites, or what she opens for the one she is making. */
const hasAround = ({ piece }: Spot) => piece.kind === 'making' || (piece.kind === 'report' && piece.cited > 0)

/** A sheet with what stands around it, at this zoom: its columns are on the screen, so from farther they reach more of the map. */
function withAround(spot: Spot, view: View, k: number): Box {
  const { left, right } = hasAround(spot) ? spanOf(roomOf(view)) : { left: 140, right: 140 }
  const h = view.w < PHONE ? 270 : AROUND
  return { left: spot.x - left / k, right: spot.x + right / k, top: spot.y - h / 2, bottom: spot.y + h / 2 }
}

/** A piece with its own base, whole, where both can still be read; null where they can't. */
export function wholeWith(spot: Spot, land: Land | null, view: View): Camera | null {
  const around = spot.piece.kind === 'task' ? boxAround([spot]) : withAround(spot, view, leastFor(view))
  const whole = land && fit([grown(union([land.box, around]), 14)], view, { most: 1.12 })
  return whole && whole.k >= leastFor(view) ? whole : null
}

/** Its base with it where that fits, so going from one piece to the next moves nothing; else, as on a phone, it alone. */
function near(spot: Spot, land: Land | null, view: View): Camera {
  const whole = wholeWith(spot, land, view)
  if (whole) return whole
  const task = spot.piece.kind === 'task'
  const alone = task ? boxAround([{ ...spot, w: 420, h: 260 }]) : withAround(spot, view, view.w < PHONE ? 0.9 : CLOSE)
  return fit([alone], view, { most: CLOSE })
}

function onPiece(spot: Spot, { land, with: others, must }: Seen, view: View): Camera {
  const close = near(spot, land, view)
  if (others.length === 0) return close
  const both = [{ ...spot, ...SHEET_ROOM }, ...others].map((s) => grown(boxAround([s]), 20))
  const together = fit(both, view)
  if (together.k >= READABLE) return together
  // Too far apart to be read together: from the corner then, with her light crossing the model, never half turned.
  return must ? fit(both, view, { most: ALOFT }) : close
}

/**
 * What the camera keeps with the sheet it follows: the record she is reading, while she reads it; every one of them
 * for the moment in which the report comes out; then none, for each is named beside the report.
 */
export function inShot(work: { phase: string; light: LightAt | null; own: ReadonlySet<string> }) {
  if (work.phase === 'reading') return { keys: work.light?.on === 'piece' ? [work.light.key] : [], must: true }
  return work.phase === 'gathering' ? { keys: [...work.own], must: true } : { keys: [], must: false }
}

/** One row of what the field's words offer, and the most of a phone they take. */
const ROW = 53
const MOST_ROWS = 0.4

/**
 * What of the stage lies free of the rest. The column at the right holds the field and, under it, what its words offer or
 * the piece that is open: the model moves over for it. On a phone what the words offer comes down from the top, for the
 * keyboard takes the bottom; `rows` is how many there are, null while nothing is typed.
 */
export function viewOf(size: { w: number; h: number }, over: { panel: boolean; rows: number | null }): View {
  const { panel, rows } = over
  if (size.w >= PHONE)
    return { ...size, clear: { left: 28, top: 116, right: panel || rows !== null ? 428 : 28, bottom: 44 } }
  if (rows !== null)
    return { ...size, clear: { left: 10, top: 124 + Math.min(rows * ROW, size.h * MOST_ROWS), right: 10, bottom: 80 } }
  return { ...size, clear: { left: 10, top: 112, right: 10, bottom: panel ? size.h * 0.56 : 148 } }
}
