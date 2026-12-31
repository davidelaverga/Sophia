// The piece that is open as its own page (docs/plans/project-map.md): what one presses is what opens. It grows from the
// corner it stood on until all of it can be written there, what is behind it goes farther back, and what is beside it moves
// over, so nothing is covered and its group keeps its name before it. Pure.
import { rad, type Pose } from './camera.ts'
import { boxAround, union, type Chart, type Land, type Point, type Spot } from './map-layout.ts'
import type { Piece } from './map-model.ts'

export interface Page {
  key: string
  w: number
  h: number
}

/** It is read from over it, squarely; not quite from above, so what stands around it still stands. */
export const FACING: Pose = { turn: 0, up: rad(80), held: 1 }

/** As wide as a column of words is read well, and a report as a sheet of paper is; on a phone nearly all of it. */
const WIDE = { task: 440, report: 340 }
const EDGE = 26
/** Until what is written on it has been measured. */
const GUESS = 250
/** Between it and what moved over. */
const AIR = 34

/** The most a page takes of a window, less what else is over it. */
export const pageRoom = (free: { w: number; h: number; wide?: number | undefined }) => ({
  w: free.w - EDGE,
  wide: free.wide,
  most: Math.max(200, free.h - EDGE),
})

/** What Sophia is making isn't one yet: it keeps its size, with the pages she reads around it. */
export type Paged = Exclude<Piece, { kind: 'making' }>
export const isPaged = (piece: Piece): piece is Paged => piece.kind !== 'making'

/** The page of a piece, as tall as what is written on it. */
export const pageOf = ({ key, kind }: Paged, room: ReturnType<typeof pageRoom>, tall: number | null): Page => ({
  key,
  w: Math.min(room.wide ?? WIDE[kind], room.w),
  h: Math.min(room.most, tall ?? GUESS),
})

const movedSpot = (s: Spot, { x, y }: Point): Spot => ({ ...s, x: s.x + x, y: s.y + y })

function movedLand(land: Land, by: Point): Land {
  const { box, name, aim } = land
  return {
    ...land,
    x: land.x + by.x,
    y: land.y + by.y,
    name: { ...name, x: name.x + by.x, y: name.y + by.y },
    aim: { ...aim, x: aim.x + by.x, y: aim.y + by.y },
    spots: land.spots.map((s) => movedSpot(s, by)),
    box: { left: box.left + by.x, top: box.top + by.y, right: box.right + by.x, bottom: box.bottom + by.y },
  }
}

/** Where a piece ends to the right with its name, which is at its side or begins under its left corner. */
const endOf = ({ x, w, named = 0, under }: Spot) => (under ? x - w / 2 + Math.max(w, named) : x + w / 2 + named)

/** The group it is of: the ones of its column behind it go back, and the columns beside it over. */
function opened(land: Land, spot: Spot, page: Page, narrow: boolean): { land: Land; by: Point } {
  const [left, right] = [spot.x - spot.w / 2, endOf(spot)]
  const by = { x: Math.max(0, left + page.w + AIR - right), y: (narrow ? 1 : -1) * Math.max(0, page.h - spot.h) }
  // Small in a list, it is as thick and as round as any once it is open.
  const { size: _small, ...of } = spot
  const itself: Spot = {
    ...of,
    page: true,
    w: page.w,
    h: page.h,
    x: left + page.w / 2,
    y: spot.y + (Math.sign(by.y) * (page.h - spot.h)) / 2,
  }
  const spots = land.spots.map((s) => {
    if (s === spot) return itself
    if (s.x - s.w / 2 >= right) return movedSpot(s, { x: by.x, y: 0 })
    return s.x + s.w / 2 > left && (s.y - spot.y) * by.y > 0 ? movedSpot(s, { x: 0, y: by.y }) : s
  })
  const { top, bottom } = boxAround(spots)
  const box = {
    left: land.box.left,
    top: Math.min(land.box.top, top),
    right: land.box.right + by.x,
    bottom: Math.max(land.box.bottom, bottom),
  }
  return { land: { ...land, spots, box }, by }
}

/** The same chart with a page in it. */
export function withPage(chart: Chart, page: Page, narrow: boolean): Chart {
  const lands = makeWay(chart.lands, page, narrow)
  return { ...chart, lands, box: union(lands.map((l) => l.box)) }
}

/** Everything as it stood, with that piece open among it. */
function makeWay(lands: readonly Land[], page: Page, narrow: boolean): readonly Land[] {
  const own = lands.find((l) => l.spots.some((s) => s.piece.key === page.key))
  const spot = own?.spots.find((s) => s.piece.key === page.key)
  if (!own || !spot) return lands
  const { land, by } = opened(own, spot, page, narrow)
  const [back, on] = [land.box.top - own.box.top, land.box.bottom - own.box.bottom]
  return lands.map((l) => {
    if (l === own) return land
    if (l.box.bottom <= own.box.top) return movedLand(l, { x: 0, y: back })
    if (l.box.top >= own.box.bottom) return movedLand(l, { x: 0, y: on })
    return l.box.left >= own.box.right ? movedLand(l, { x: by.x, y: 0 }) : l
  })
}
