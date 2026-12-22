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
    const z = topOf(sheet, now)
    const out = Math.sign(page.x) * (page.w / 2 - CORNER.in)
    return { x: sheet.x, y: sheet.y, z, dx: page.x + out, dy: page.y - CORNER.up }
  }
  const spot = (light?.on === 'piece' ? spots.get(light.key) : undefined) ?? sheet
  return { x: spot.x - spot.w / 2, y: spot.y - spot.h / 2, z: topOf(spot, now) + OVER, dx: 0, dy: 0 }
}

/** Where her light is while it tells of a change: right over the piece, clear of the name before it and of the one behind. */
export const lightTelling = (at: { x: number; y: number }, z: number): LightOver => ({
  x: at.x,
  y: at.y,
  z: z + 30,
  dx: 0,
  dy: 0,
})

/** How far from a sheet its pages reach, in the map's own units: to the ends of its columns, and to a row over the sheet. */
const PAGES = { x: 370, y: 110 }
const HALF = 76
const ROW = 74
/** How far a name begins from its piece, and how much floor one before it takes. */
const BESIDE = 16
const BEFORE = 56

/**
 * What the pages around a sheet are over, by name, or all else where they are given the floor to themselves: it goes into it
 * to make room, whole, so none is half covered. While she works, the project's own records she reads stay up, for her light goes to them.
 */
export function underPages(
  sheet: Spot,
  pages: readonly Pick<Around, 'row'>[] | null,
  spots: readonly Spot[],
  own: ReadonlySet<string>,
): string[] {
  // Around one that is open as its page they stand as much farther out.
  const reach = PAGES.x + (sheet.page ? sheet.w / 2 - HALF : 0)
  const others = spots.filter((s) => s.piece.key !== sheet.piece.key && !own.has(s.piece.key))
  if (!pages) return others.map((s) => s.piece.key)
  const tall = Math.max(PAGES.y, ...pages.map((p) => (Math.abs(p.row) + 0.5) * ROW + 8))
  // A piece with its name beside it is as wide as that, and one with it before it as deep.
  const under = ({ x, y, w, h, named = 0, under: before }: Spot) => {
    const [left, right] = [x - w / 2, before ? x - w / 2 + named : x + w / 2 + (named && named + BESIDE)]
    const [top, bottom] = [y - h / 2, y + h / 2 + (before ? BEFORE : 0)]
    const across = left < sheet.x + reach && right > sheet.x - reach
    return across && top < sheet.y + tall && bottom > sheet.y - tall
  }
  return others.filter(under).map((s) => s.piece.key)
}

/** Where a thread meets a sheet: at its top edge, clear of its words. */
const edgeOf = (s: Spot, now: Now) => ({ x: s.x, y: s.y - s.h / 2 + 5, z: topOf(s, now) })

/**
 * Everything over the solids. A thread crosses the model from a record of the project while she reads it, and from each as
 * the report comes out. The rest of the time they are named beside the sheet, and their threads cross the model only once
 * it is seen from too far to read that; never over a report that is open as its page, which is read.
 */
export function overOf(work: AtWork, spots: ReadonlyMap<string, Spot>, now: Now): Omit<Shown, 'solids'> {
  const { sheet, own, light, gathering } = work
  const reading = light?.on === 'piece' ? light.key : null
  if (!sheet) return { arcs: [], light: null, busy: false, named: false }
  const to = edgeOf(sheet, now)
  const named = !gathering && reading === null
  const arcs = (sheet.page && named ? [] : [...own]).flatMap((key) => {
    const from = spots.get(key)
    if (!from || key === sheet.piece.key) return []
    return [{ id: `${key}>`, from: edgeOf(from, now), to, drawn: reading === null || reading === key }]
  })
  return {
    arcs,
    light: light && lightOver(sheet, work, spots, now),
    busy: light !== null,
    named,
  }
}
