// A person's projects on the one canvas (docs/plans/project-map.md): each is its own goals standing together on the floor,
// small, with its name before them. Nothing is under them but the room, so going into one is its model coming near and
// taking it. Pure.
import { rad } from './camera.ts'
import { boxOf, chartOf, TOP, union, type Box, type Chart, type Land, type Point } from './map-layout.ts'
import type { Island } from './map-model.ts'

export interface Shelved {
  id: string
  title: string
  /** Its goals, once they are read: until then its ground is there with its name. */
  islands: readonly Island[]
}

/** With more than these a list finds one sooner than a table does. */
export const MOST = 12

/** The most ground one takes, the least, the room for its name before it, and what is between one and the next. */
const GROUND = { w: 1000, h: 680, least: { w: 420, h: 150 }, name: 170, street: { x: 220, y: 250 } }
/** Its goals have no names here, so they stand close; and one that has begun little isn't made to look large. */
const TIGHT = { shape: 1.8, street: 84 }
const LARGEST = 0.6
/** How much larger than the smallest a project is drawn, at the most: a goal is about as large in one as in another. */
const ALIKE = 1.35

const colsOf = (n: number) => (n < 4 ? Math.max(1, n) : n === 4 ? 2 : n < 7 ? 3 : 4)

/** A goal smaller, somewhere else; `lift` is how high over the ground what it stands on is. */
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

/** Where a project stands: under the pointer all of it is the project, and none of it is drawn. */
function groundOf({ id, title }: Shelved, { left, top, right, bottom }: Box): Land {
  return {
    island: { id: `project:${id}`, goal: null, title, outcome: null, done: 0, total: 0, tasks: [], results: [] },
    form: 'ground',
    of: id,
    size: 0,
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    name: { x: left, y: bottom - GROUND.name + 34 },
    aim: { x: left, y: top, w: right - left },
    spots: [],
    beyond: 0,
    box: { left, top, right, bottom },
  }
}

interface Model {
  chart: Chart
  box: Box
  /** The largest it can be drawn on its ground. */
  most: number
}

function modelOf({ islands }: Shelved): Model | null {
  if (islands.length === 0) return null
  const chart = chartOf(islands, TIGHT)
  const box = union(chart.lands.map((l) => l.box))
  const { w, h } = boxOf({ box })
  return { chart, box, most: Math.min(GROUND.w / w, GROUND.h / h, LARGEST) }
}

/** Its goals from its near left corner, where its name begins: names and goals are in line all along a row. */
function stood(id: string, { chart, box }: Model, size: number, near: Point): Land[] {
  const by = { x: near.x - box.left * size, y: near.y - box.bottom * size }
  return chart.lands.map((land) => ({
    ...smaller(land, size, by),
    of: id,
    // What no goal of a project holds has the same name in all of them.
    ...(land.island.goal === null && { island: { ...land.island, id: `${id}:${land.island.id}` } }),
  }))
}

/** Where each of these begins, one after another with so much between them; and where the last one ends. */
function along(sizes: readonly number[], between: number): number[] {
  const at = [0]
  for (const n of sizes) at.push((at.at(-1) ?? 0) + n + between)
  return at
}

/** The projects in the list's order, in as many rows as the window takes them in. */
export function shelfOf(projects: readonly Shelved[]): Chart {
  if (projects.length === 0) return chartOf([])
  const cols = colsOf(projects.length)
  const models = projects.map(modelOf)
  const least = Math.min(...models.map((m) => m?.most ?? LARGEST))
  const sizeOf = (m: Model) => Math.min(m.most, least * ALIKE)
  const takes = models.map((m) => {
    const { w, h } = m ? boxOf(m) : { w: 0, h: 0 }
    const size = m ? sizeOf(m) : 0
    return { w: Math.max(GROUND.least.w, w * size), h: Math.max(GROUND.least.h, h * size) }
  })
  // Each column is as wide as its widest and each row as deep as its deepest: the room is for what stands in it.
  const inCol = (c: number) => takes.filter((_t, i) => i % cols === c).map((t) => t.w)
  const inRow = (r: number) => takes.slice(r * cols, (r + 1) * cols).map((t) => t.h + GROUND.name)
  const rows = Math.ceil(projects.length / cols)
  const wide = Array.from({ length: cols }, (_, c) => Math.max(...inCol(c)))
  const deep = Array.from({ length: rows }, (_, r) => Math.max(...inRow(r)))
  const [lefts, tops] = [along(wide, GROUND.street.x), along(deep, GROUND.street.y)]
  const grounds = projects.map((p, i) => {
    const [c, r] = [i % cols, Math.floor(i / cols)]
    const [left, front] = [lefts[c] ?? 0, (tops[r] ?? 0) + (deep[r] ?? 0)]
    const { w, h } = takes[i] ?? GROUND.least
    return groundOf(p, { left, top: front - GROUND.name - h, right: left + w, bottom: front })
  })
  const lands = grounds.flatMap(({ of, box }, i) => {
    const model = models[i]
    return model && of ? stood(of, model, sizeOf(model), { x: box.left, y: box.bottom - GROUND.name }) : []
  })
  return {
    // What stands on a ground is under the pointer before the ground is.
    lands: [...lands, ...grounds],
    box: union(grounds.map((l) => l.box)),
    look: { pose: { turn: rad(-7), up: rad(31), held: 1 }, most: 0.9, least: 0.12 },
  }
}
