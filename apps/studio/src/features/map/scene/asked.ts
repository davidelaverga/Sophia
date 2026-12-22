// What is asked of the model now (docs/plans/project-map.md), read from where the person is, what they look for, and what
// Sophia is doing: which pieces rise and which step back, the threads to what she reads, and where her light is. Pure.
import type { Around, LightAt } from '../around.ts'
import type { Spot } from '../map-layout.ts'
import type { LightOver, Shown } from './scene.ts'
import { topOf, type Now } from './solids.ts'

interface AtWork {
  sheet: Spot | null
  pages: readonly Around[]
  own: ReadonlySet<string>
  light: LightAt | null
  /** The report is coming out: what it rests on goes to it. */
  gathering: boolean
}

/** At a page's far corner, clear of its words and of its thread, in the screen's pixels. */
const CORNER = { in: 10, up: 34 }
const OVER = 30

function lightOver(sheet: Spot, work: AtWork, spots: ReadonlyMap<string, Spot>, now: Now): LightOver {
  const { light, pages } = work
  const page = light?.on === 'page' ? pages.find((p) => p.id === light.id) : undefined
  if (page) {
    const z = topOf(sheet.piece, now)
    const out = Math.sign(page.x) * (page.w / 2 - CORNER.in)
    return { x: sheet.x, y: sheet.y, z, dx: page.x + out, dy: page.y - CORNER.up }
  }
  const spot = (light?.on === 'piece' ? spots.get(light.key) : undefined) ?? sheet
  return { x: spot.x - spot.w / 2, y: spot.y - spot.h / 2, z: topOf(spot.piece, now) + OVER, dx: 0, dy: 0 }
}

/** Where her light is while it tells of a change: over the far edge of the piece, so its face is lit and can be read. */
export const lightTelling = (at: { x: number; y: number }, h: number, z: number): LightOver => ({
  x: at.x + 26,
  y: at.y - h / 2,
  z: z + 34,
  dx: 0,
  dy: 0,
})

/** How far from a sheet its pages reach, in the map's own units: to the ends of its columns, and to a row over the sheet. */
const PAGES = { x: 370, y: 110 }
const ROW = 74

/**
 * What the pages around a sheet are over, by name: it goes into the base to make room, whole, so none is half covered. While
 * she works, the project's own records she reads stay up, for her light goes to them.
 */
export function underPages(
  sheet: Spot,
  pages: readonly Pick<Around, 'row'>[],
  spots: readonly Spot[],
  own: ReadonlySet<string>,
): string[] {
  const tall = Math.max(PAGES.y, ...pages.map((p) => (Math.abs(p.row) + 0.5) * ROW + 8))
  const under = (s: Spot) => Math.abs(s.x - sheet.x) < PAGES.x + s.w / 2 && Math.abs(s.y - sheet.y) < tall + s.h / 2
  const others = spots.filter((s) => s.piece.key !== sheet.piece.key && !own.has(s.piece.key))
  return others.filter(under).map((s) => s.piece.key)
}

/** Where a thread meets a sheet: at its top edge, clear of its words. */
const edgeOf = (s: Spot, now: Now) => ({ x: s.x, y: s.y - s.h / 2 + 5, z: topOf(s.piece, now) })

/**
 * Everything over the solids. A thread crosses the model from a record of the project while she reads it, and from each as
 * the report comes out. The rest of the time they are named beside the sheet, and their threads cross the model only once
 * it is seen from too far to read that.
 */
export function overOf(work: AtWork, spots: ReadonlyMap<string, Spot>, now: Now): Omit<Shown, 'solids'> {
  const { sheet, own, light, gathering } = work
  const reading = light?.on === 'piece' ? light.key : null
  if (!sheet) return { arcs: [], light: null, busy: false, named: false }
  const to = edgeOf(sheet, now)
  const arcs = [...own].flatMap((key) => {
    const from = spots.get(key)
    if (!from || key === sheet.piece.key) return []
    return [{ id: `${key}>`, from: edgeOf(from, now), to, drawn: reading === null || reading === key }]
  })
  return {
    arcs,
    light: light && lightOver(sheet, work, spots, now),
    busy: light !== null,
    named: !gathering && reading === null,
  }
}
