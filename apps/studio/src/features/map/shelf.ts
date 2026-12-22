// A person's projects on the one canvas (docs/plans/project-map.md): each is a plate with its whole model on it, small, and
// its name printed in front. Going into one is its model coming near and taking the room. Pure.
import { rad } from './camera.ts'
import { boxOf, chartOf, TOP, union, type Chart, type Land, type Point } from './map-layout.ts'
import type { Island } from './map-model.ts'

export interface Shelved {
  id: string
  title: string
  /** Its goals, once they are read: until then its plate is there with its name. */
  islands: readonly Island[]
}

/** With more than these a list finds one sooner than a table does. */
export const MOST = 12

const PLATE = { w: 1060, h: 720, pad: 52, front: 196, street: 110 }
const MODEL = { w: PLATE.w - PLATE.pad * 2, h: PLATE.h - PLATE.pad - PLATE.front }
/** Its goals have no names here, so they stand close; and one that has begun little isn't made to look large. */
const TIGHT = { shape: 2.7, street: 96 }
const LARGEST = 0.54

const colsOf = (n: number) => (n < 4 ? Math.max(1, n) : n === 4 ? 2 : n < 7 ? 3 : 4)

/** A whole chart smaller, somewhere else; `lift` is how high over the ground what it stands on is. */
export function smaller(land: Land, size: number, by: Point, lift = 0): Land {
  const at = ({ x, y }: Point) => ({ x: x * size + by.x, y: y * size + by.y })
  const { box } = land
  const [corner, end] = [at({ x: box.left, y: box.top }), at({ x: box.right, y: box.bottom })]
  return {
    ...land,
    ...at(land),
    form: 'far',
    size,
    lift,
    name: { ...at(land.name), w: 280 },
    aim: { ...at(land.aim), w: land.aim.w * size },
    spots: land.spots.map((s) => ({
      ...s,
      ...at(s),
      w: s.w * size,
      h: s.h * size,
      foot: TOP * size + lift,
      size,
      piled: true,
    })),
    box: { left: corner.x, top: corner.y, right: end.x, bottom: end.y },
  }
}

function plateOf({ id, title }: Shelved, { x, y }: Point): Land {
  return {
    island: { id: `project:${id}`, goal: null, title, outcome: null, done: 0, total: 0, tasks: [], results: [] },
    form: 'plate',
    of: id,
    x: x + PLATE.w / 2,
    y: y + PLATE.h / 2,
    name: { x: x + PLATE.pad, y: y + PLATE.h - PLATE.front + 34, w: MODEL.w },
    aim: { x, y, w: PLATE.w },
    spots: [],
    beyond: 0,
    box: { left: x, top: y, right: x + PLATE.w, bottom: y + PLATE.h },
  }
}

function modelOn({ id, islands }: Shelved, { x, y }: Point): Land[] {
  if (islands.length === 0) return []
  const whole = chartOf(islands, TIGHT)
  const box = union(whole.lands.map((l) => l.box))
  const { w, h } = boxOf({ box })
  const size = Math.min(MODEL.w / w, MODEL.h / h, LARGEST)
  const by = {
    x: x + PLATE.pad + (MODEL.w - w * size) / 2 - box.left * size,
    y: y + PLATE.pad + (MODEL.h - h * size) / 2 - box.top * size,
  }
  return whole.lands.map((land) => ({
    ...smaller(land, size, by, TOP),
    of: id,
    // What no goal of a project holds has the same name in all of them.
    ...(land.island.goal === null && { island: { ...land.island, id: `${id}:${land.island.id}` } }),
  }))
}

/** The projects in the list's order, in as many rows as the window takes them in. */
export function shelfOf(projects: readonly Shelved[]): Chart {
  if (projects.length === 0) return chartOf([])
  const cols = colsOf(projects.length)
  const at = projects.map((_, i) => ({
    x: (i % cols) * (PLATE.w + PLATE.street),
    y: Math.floor(i / cols) * (PLATE.h + PLATE.street),
  }))
  const corner = (i: number) => at[i] ?? { x: 0, y: 0 }
  const plates = projects.map((p, i) => plateOf(p, corner(i)))
  return {
    // What stands on a plate is under the pointer before the plate is.
    lands: [...projects.flatMap((p, i) => modelOn(p, corner(i))), ...plates],
    box: union(plates.map((l) => l.box)),
    look: { pose: { turn: rad(-8), up: rad(42), held: 1 }, most: 0.74, least: 0.12 },
  }
}
