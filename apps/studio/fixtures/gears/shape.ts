// Two gears, as the one thing the evening at the table is about (table-story.ts): the outline each has by how many teeth it is cut with, and
// where the two stand so that they mesh. In the model's own measure, a tooth being as large on both. What is drawn, what is solid and
// what is cut out of wood all come from here, so they are the same two gears.
export interface Point2 {
  x: number
  y: number
}
export interface Cut {
  teeth: number
  outline: readonly Point2[]
  /** Its round holes, its axle's first. */
  holes: readonly (Point2 & { r: number })[]
  /** To the foot of a tooth. */
  root: number
  pitch: number
  tip: number
}

/** How large a tooth is: the width of a gear over its teeth. */
const TOOTH = 0.19
export const BIG = 24
/** Where a tooth begins, turns in and has its tip, as parts of the way from one to the next; and how far out. */
const FLANK = [
  [-0.275, 'root'],
  [-0.215, 'pitch'],
  [-0.14, 'tip'],
  [0.14, 'tip'],
  [0.215, 'pitch'],
  [0.275, 'root'],
] as const
/** Three quarters of the way and a quarter of it, along every side: no corner of a toy is sharp. */
function rounded(all: readonly Point2[], times: number): readonly Point2[] {
  if (times === 0) return all
  const next = all.flatMap((a, i) => {
    const b = all[(i + 1) % all.length] ?? a
    return [0.25, 0.75].map((k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }))
  })
  return rounded(next, times - 1)
}
const at = (r: number, angle: number): Point2 => ({ x: r * Math.cos(angle), y: r * Math.sin(angle) })

/** How many round holes there is room for between its axle and its teeth, how far out, and how large. */
function holesOf(teeth: number, root: number): readonly [many: number, ring: number, r: number] {
  if (teeth > 16) return [6, root * 0.635, 0.44]
  return teeth < 8 ? [0, 0, 0] : [4, root * 0.655, root * 0.23]
}
export function cut(teeth: number): Cut {
  const pitch = (teeth * TOOTH) / 2
  const [tip, root] = [pitch + TOOTH * 0.92, pitch - TOOTH * 1.05]
  const step = (2 * Math.PI) / teeth
  const far = { tip, root, pitch }
  const outline = Array.from({ length: teeth }, (_, i) =>
    FLANK.map(([along, to]) => at(far[to], (i + along) * step)),
  ).flat()
  const [many, ring, r] = holesOf(teeth, root)
  const holes = Array.from({ length: many }, (_, i) => ({ ...at(ring, ((i * 2 + 1) * Math.PI) / many), r }))
  return {
    teeth,
    outline: rounded(outline, 2),
    holes: [{ x: 0, y: 0, r: teeth > 16 ? 0.15 : 0.13 }, ...holes],
    root,
    pitch,
    tip,
  }
}

const cuts = new Map<number, Cut>()
export function cutOf(teeth: number): Cut {
  const is = cuts.get(teeth) ?? cut(teeth)
  cuts.set(teeth, is)
  return is
}

/** Where the two stand: the pair is in the middle, whatever the small one has. */
export interface Pair {
  small: Point2
  big: Point2
}
export function pairOf(teeth: number): Pair {
  const [a, b] = [cutOf(teeth), cutOf(BIG)]
  const wide = a.tip + a.pitch + b.pitch + b.tip
  const x = -wide / 2 + a.tip
  return { small: { x, y: 0 }, big: { x: x + a.pitch + b.pitch, y: 0 } }
}
/** How each has turned, by how far the small one was: a tooth of one is in a gap of the other. */
export const turnsOf = (teeth: number, turn: number): { small: number; big: number } => ({
  small: turn + Math.PI / teeth,
  big: (-turn * teeth) / BIG,
})
/** How far the big one goes for so many turns of the small one. */
export const ratioOf = (teeth: number): number => teeth / BIG

/** A gear as a path, `k` to the measure: for a drawing, and for a sheet one cuts along. */
export function pathOf({ outline, holes }: Cut, k: number, turn = 0, to: Point2 = { x: 0, y: 0 }): string {
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  const put = ({ x, y }: Point2) =>
    `${(to.x + k * (x * c - y * s)).toFixed(2)} ${(to.y + k * (x * s + y * c)).toFixed(2)}`
  const round = ({ x, y, r }: Point2 & { r: number }) => {
    const arc = `A${(k * r).toFixed(2)} ${(k * r).toFixed(2)} 0 1 0`
    const [from, over] = [
      { x: x + r, y },
      { x: x - r, y },
    ]
    return `M${put(from)}${arc} ${put(over)}${arc} ${put(from)}Z`
  }
  return `M${outline.map(put).join('L')}Z${holes.map(round).join('')}`
}
