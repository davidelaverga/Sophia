// An island's shape, drawn from what stands on it (docs/plans/project-map.md): each piece raises the ground around it,
// and the coast is where the ground meets the water, so an island is as big as what it holds and grows when something
// joins it. Three heights, as layers of paper, and two lines of water around them. Pure: the same pieces, the same coast.
import type { Box } from './map-layout.ts'

/** One piece's hold on the ground: where, how far it reaches each way, and how much of it has come up (0 to 1). */
export interface Rise {
  x: number
  y: number
  rx: number
  ry: number
  up: number
}

/** The heights the island is cut at, from the far water in. */
export const HEIGHTS = { far: 0.1, near: 0.2, shore: 0.36, land: 0.62, high: 1.02 } as const
export type Height = keyof typeof HEIGHTS

/** The grid's step: fine enough for a coast without corners once it is smoothed, coarse enough to redraw as it grows. */
const STEP = 26
const PAD = 320

/** A coast is never a perfect curve: the ground wavers a little, always the same way in the same place. */
const waver = (x: number, y: number, seed: number) =>
  0.055 * Math.sin(x / 71 + seed) * Math.cos(y / 57 - seed * 1.7) + 0.035 * Math.sin((x + y) / 39 + seed * 2.3)

interface Grid {
  cols: number
  rows: number
  left: number
  top: number
  at: Float64Array
}

function ground(rises: readonly Rise[], box: Box, seed: number): Grid {
  const left = box.left - PAD
  const top = box.top - PAD
  const cols = Math.ceil((box.right + PAD - left) / STEP) + 1
  const rows = Math.ceil((box.bottom + PAD - top) / STEP) + 1
  const at = new Float64Array(cols * rows)
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) at[j * cols + i] = height(left + i * STEP, top + j * STEP, rises, seed)
  }
  return { cols, rows, left, top, at }
}

function height(x: number, y: number, rises: readonly Rise[], seed: number): number {
  let h = 0
  for (const r of rises) {
    const dx = (x - r.x) / r.rx
    const dy = (y - r.y) / r.ry
    const d = dx * dx + dy * dy
    if (d < 9) h += r.up * Math.exp(-d)
  }
  return h + h * waver(x, y, seed)
}

/** For each way a cell's corners can stand over the line, the sides it crosses: from one, to the other. */
const CROSSINGS: readonly (readonly (readonly [Side, Side])[])[] = [
  [],
  [['w', 's']],
  [['s', 'e']],
  [['w', 'e']],
  [['e', 'n']],
  [
    ['w', 'n'],
    ['e', 's'],
  ],
  [['s', 'n']],
  [['w', 'n']],
  [['n', 'w']],
  [['n', 's']],
  [
    ['n', 'e'],
    ['s', 'w'],
  ],
  [['n', 'e']],
  [['e', 'w']],
  [['e', 's']],
  [['s', 'w']],
  [],
]
type Side = 'n' | 'e' | 's' | 'w'

interface Crossing {
  key: string
  x: number
  y: number
}

const between = (a: number, b: number, level: number) => (a === b ? 0.5 : (level - a) / (b - a))

/** Where the line crosses one side of a cell, named by the grid's own edge so two cells name it alike. */
function crossing(g: Grid, i: number, j: number, side: Side, level: number): Crossing {
  const h = (ci: number, cj: number) => g.at[cj * g.cols + ci] ?? 0
  const flat = side === 'n' || side === 's'
  const ci = side === 'e' ? i + 1 : i
  const cj = side === 's' ? j + 1 : j
  const t = flat ? between(h(ci, cj), h(ci + 1, cj), level) : between(h(ci, cj), h(ci, cj + 1), level)
  return {
    key: `${flat ? 'h' : 'v'}${String(ci)},${String(cj)}`,
    x: g.left + (ci + (flat ? t : 0)) * STEP,
    y: g.top + (cj + (flat ? 0 : t)) * STEP,
  }
}

/** Every piece of the line at one height, each from its start to where the next one begins. */
function segments(g: Grid, level: number): Map<string, { from: Crossing; to: string }> {
  const out = new Map<string, { from: Crossing; to: string }>()
  const over = (i: number, j: number) => ((g.at[j * g.cols + i] ?? 0) >= level ? 1 : 0)
  for (let j = 0; j < g.rows - 1; j += 1) {
    for (let i = 0; i < g.cols - 1; i += 1) {
      const cell = over(i, j + 1) | (over(i + 1, j + 1) << 1) | (over(i + 1, j) << 2) | (over(i, j) << 3)
      for (const [a, b] of CROSSINGS[cell] ?? []) {
        const from = crossing(g, i, j, a, level)
        out.set(from.key, { from, to: crossing(g, i, j, b, level).key })
      }
    }
  }
  return out
}

/** The segments joined into closed coasts. */
function coasts(g: Grid, level: number): Crossing[][] {
  const left = segments(g, level)
  const rings: Crossing[][] = []
  // A coast takes its segments as it goes round, so each one begins at a segment no coast has taken yet.
  for (const start of left.keys()) {
    const ring: Crossing[] = []
    let next = left.get(start)
    let key = start
    while (next) {
      ring.push(next.from)
      left.delete(key)
      key = next.to
      next = left.get(key)
    }
    if (ring.length > 3) rings.push(ring)
  }
  return rings
}

const n1 = (v: number) => String(Math.round(v * 10) / 10)

/** A closed coast as a smooth path: through the middle of each step, bending at its ends. */
function smooth(ring: readonly Crossing[]): string {
  const mid = (a: Crossing, b: Crossing) => `${n1((a.x + b.x) / 2)} ${n1((a.y + b.y) / 2)}`
  const last = ring.at(-1)
  const first = ring[0]
  if (!first || !last) return ''
  const bends = ring.map((p, i) => `Q${n1(p.x)} ${n1(p.y)} ${mid(p, ring[(i + 1) % ring.length] ?? first)}`)
  return `M${mid(last, first)}${bends.join('')}Z`
}

/** A small number that is always the same for the same words. */
export function seedOf(words: string): number {
  let h = 7
  for (const c of words) h = (h * 31 + (c.codePointAt(0) ?? 0)) % 9973
  return h / 100
}

/** The island's lines, one path for each height. */
export function reliefOf(rises: readonly Rise[], box: Box, seed: number): Readonly<Record<Height, string>> {
  const g = ground(rises, box, seed)
  const at = (level: number) => coasts(g, level).map(smooth).join('')
  return {
    far: at(HEIGHTS.far),
    near: at(HEIGHTS.near),
    shore: at(HEIGHTS.shore),
    land: at(HEIGHTS.land),
    high: at(HEIGHTS.high),
  }
}
