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
}

/** Beside what she reads, not over its words: up and to the left of a page, in the screen's pixels. */
const BESIDE = { x: -78, y: -22 }
const OVER = 30

function lightOver(sheet: Spot, work: AtWork, spots: ReadonlyMap<string, Spot>, now: Now, reach: number): LightOver {
  const { light, pages } = work
  const page = light?.on === 'page' ? pages.find((p) => p.id === light.id) : undefined
  if (page) {
    const z = topOf(sheet.piece, now)
    return { x: sheet.x, y: sheet.y, z, dx: page.x * reach + BESIDE.x, dy: page.y * reach + BESIDE.y }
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

/** How far from a sheet its pages reach, in the map's own units at the zoom it is read at. */
const PAGES = { x: 370, y: 190 }

/** What the pages around a sheet are over, by name: it makes room, except for the project's own records she rests on. */
export function underPages(sheet: Spot, spots: readonly Spot[], own: ReadonlySet<string>): string[] {
  const under = (s: Spot) => Math.abs(s.x - sheet.x) < PAGES.x + s.w / 2 && Math.abs(s.y - sheet.y) < PAGES.y + s.h / 2
  const others = spots.filter((s) => s.piece.key !== sheet.piece.key && !own.has(s.piece.key))
  return others.filter(under).map((s) => s.piece.key)
}

/** Where a thread meets a sheet: at its top edge, clear of its words. */
const edgeOf = (s: Spot, now: Now) => ({ x: s.x, y: s.y - s.h / 2 + 5, z: topOf(s.piece, now) })

/** Everything over the solids. `reach` is how much of a page's place around the sheet this screen has room for. */
export function overOf(work: AtWork, spots: ReadonlyMap<string, Spot>, now: Now, reach: number): Omit<Shown, 'solids'> {
  const { sheet, own, light } = work
  if (!sheet) return { arcs: [], light: null, busy: false }
  const to = edgeOf(sheet, now)
  const arcs = [...own].flatMap((key) => {
    const from = spots.get(key)
    if (!from || key === sheet.piece.key) return []
    return [{ id: `${key}>`, from: edgeOf(from, now), to }]
  })
  return { arcs, light: light && lightOver(sheet, work, spots, now, reach), busy: light !== null }
}
