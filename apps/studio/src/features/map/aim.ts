// What the camera should show for where a person is (docs/plans/project-map.md): all of the map, one goal, one piece with
// what surrounds it, or everything the field's words find. Pure.
import type { LightAt } from './around.ts'
import { fit, READABLE, type Camera, type View } from './camera.ts'
import { boxAround, union, type Box, type Chart, type Land, type Spot } from './map-layout.ts'

const PHONE = 720

/** The room a report's pages take around it, on the screen. */
const AROUND = { w: 600, h: 330 }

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

const leastFor = (view: View) => (view.w < PHONE ? READABLE + 0.08 : READABLE + 0.06)

/** From afar on a phone the goals' names still stand apart: what doesn't fit is a drag away. */
const leastAll = (view: View) => (view.w < PHONE ? 0.17 : 0.05)

export function aimAt(seen: Seen, chart: Chart, view: View): Camera {
  if (seen.found && seen.found.length > 0) return fit(grown(union(seen.found), 60), view, { most: 0.9 })
  if (seen.spot) return onPiece(seen.spot, seen, view)
  if (seen.land) return fit(grown(seen.land.box, 26), view, { least: leastFor(view), most: 1.08 })
  return fit(grown(chart.box, 70), view, { least: leastAll(view), most: 0.8 })
}

/** The room a sheet keeps when it is shown with others from further: itself and the line under it. */
const SHEET_ROOM = { w: 280, h: 330 }

function onPiece(spot: Spot, { with: others, must }: Seen, view: View): Camera {
  const size = spot.piece.kind === 'task' ? { w: 420, h: 260 } : view.w < PHONE ? { w: 330, h: 300 } : AROUND
  const near = fit(boxAround([{ ...spot, ...size }]), view, { most: 1.16 })
  if (others.length === 0) return near
  const together = fit(grown(boxAround([{ ...spot, ...SHEET_ROOM }, ...others]), 20), view)
  return must || together.k >= READABLE ? together : near
}

/**
 * What the camera keeps with the sheet it follows: the record she is reading, while she reads it; every one of them
 * for the moment in which the report comes out; then only those at hand.
 */
export function inShot(work: { phase: string; light: LightAt | null; own: ReadonlySet<string> }) {
  if (work.phase === 'reading') return { keys: work.light?.on === 'piece' ? [work.light.key] : [], must: true }
  return { keys: [...work.own], must: work.phase === 'gathering' }
}

/** What of the stage nothing covers: the bar and the path over it, the field under it, the panel beside or below it. */
export function viewOf(size: { w: number; h: number }, panel: boolean): View {
  if (size.w < PHONE) return { ...size, clear: { left: 10, top: 112, right: 10, bottom: panel ? size.h * 0.56 : 148 } }
  return { ...size, clear: { left: 28, top: 116, right: panel ? 428 : 28, bottom: 104 } }
}
