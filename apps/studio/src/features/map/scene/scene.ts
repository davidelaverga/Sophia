// The model as it moves (docs/plans/project-map.md): what stands on it heads for what the records and the person ask of
// it, Sophia's light travels to what she reads, and it is drawn only while something is on its way or she is at work;
// still, it costs nothing. Outside React: the camera tells it every look, and ModelView.tsx everything else.
import type { Camera, View } from '../camera.ts'
import { onMap, onStage, tiltOf } from '../camera.ts'
import type { Lit, Region } from './light.ts'
import { painter, type Frame } from './painter.ts'
import { AT, KINDS, TOP, type Palette, type Solid } from './solids.ts'
import { headFor, moving, settle, still, valueAt, type Going } from './tween.ts'

/** A thread over the model, from a record to the sheet that rests on it. */
export interface Arc {
  id: string
  from: { x: number; y: number; z: number }
  to: { x: number; y: number; z: number }
  /** Whether it is drawn all the way, or back into the record it comes from. */
  drawn: boolean
}

/** Where Sophia's light is: over a place on the model, and off it by so much of the screen. */
export interface LightOver {
  x: number
  y: number
  z: number
  dx: number
  dy: number
}

export interface Shown {
  solids: readonly Solid[]
  arcs: readonly Arc[]
  light: LightOver | null
  /** Whether she is at work: what flows, flows. */
  busy: boolean
  /** What the threads go to is named where they begin, so from near they aren't drawn. */
  named: boolean
}

/** `move` is the page's own --vn-motion-duration-map-settle: a solid and the words on it go together. */
const TIMES = { move: 420, travel: 1000, dusk: 900, arc: 900, rise: 900, each: 34 }
const PX = 2

/** How far the room falls back while she works, and while she only shows what changed. */
const DUSK = { works: 0.85, shows: 0.45 }

/** What a solid is before it has come up. */
const flatOf = (to: readonly number[]) => to.map((n, i) => (i === AT.tall ? 0 : i === AT.grown ? 0.9 : n))

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const at = (v: readonly number[], i: number) => v[i] ?? 0

/** How one solid is drawn: where, turned how far, and which part of it this is. */
interface Part {
  x: number
  y: number
  z: number
  tall: number
  turn: number
  /** The first page of a report is printed. */
  printed: boolean
}

/** Six vectors for the drawing of a solid (shaders.ts names them). */
function solidFours(s: Solid, v: readonly number[], p: Part): number[] {
  const [t, d, e] = [AT.top, AT.side, AT.seam]
  return [
    [p.x, p.y, at(v, AT.w) / 2, at(v, AT.h) / 2],
    [s.round, s.bevel, p.turn, p.printed ? 1 : 0],
    [p.z, p.tall, at(v, AT.grown), at(v, AT.dim)],
    [at(v, t), at(v, t + 1), at(v, t + 2), 1],
    [at(v, d), at(v, d + 1), at(v, d + 2), s.kind],
    [at(v, e), at(v, e + 1), at(v, e + 2), at(v, AT.glow)],
  ].flat()
}

const wholeOf = (v: readonly number[]): Part => ({
  x: at(v, AT.x),
  y: at(v, AT.y),
  z: at(v, AT.z),
  tall: at(v, AT.tall),
  turn: 0,
  printed: true,
})

/** A sheet of a report, with the air over it; and how many reports are still drawn sheet by sheet. */
const SHEET_TALL = 2.8
const MOST_LEAVES = 60

/** Never the same for two sheets, and always the same for one. */
const loose = (n: number) => {
  const wild = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return (wild - Math.floor(wild)) * 2 - 1
}

/** A report is its sheets, none quite on the one under it; the one on top lies straight, for it is read. */
function leavesOf(s: Solid, v: readonly number[]): number[] {
  const whole = wholeOf(v)
  const n = Math.max(1, Math.round(whole.tall / SHEET_TALL))
  const each = whole.tall / n
  return Array.from({ length: n }, (_, i) => {
    const top = i === n - 1
    const off = (part: number) => (top ? 0 : loose(at(v, AT.x) * 0.37 + at(v, AT.y) + i * 7.3 + part))
    const leaf = { x: whole.x + off(1) * 1.5, y: whole.y + off(2) * 1.5, z: whole.z + i * each, tall: each * 0.8 }
    return solidFours(s, v, { ...leaf, turn: off(3) * 0.016, printed: top })
  }).flat()
}

const pieceFours = (s: Solid, v: readonly number[], leaves: boolean): number[] =>
  s.kind === KINDS.sheets && leaves ? leavesOf(s, v) : solidFours(s, v, wholeOf(v))

/** The shadow of a base on the table, or the outline of what will stand there. */
function floorFours(s: Solid, v: readonly number[], drawn: number): number[] {
  const [z, tall, grown, dim] = [at(v, AT.z), at(v, AT.tall), at(v, AT.grown), at(v, AT.dim)]
  const line = s.outline ? 1 : 0
  return [
    [at(v, AT.x), at(v, AT.y), (at(v, AT.w) / 2) * grown, (at(v, AT.h) / 2) * grown],
    [0.05, z, z + tall, 0.5 * (1 - dim * 0.4) * Math.min(1, tall / 6)],
    [s.round, line, line * drawn * 0.8, 0],
  ].flat()
}

/** How deep a place for work not started is cut in its base. */
const CUT = 9

const cutOf = (v: readonly number[]) => CUT * Math.max(0, Math.min(1, (at(v, AT.grown) - 0.9) * 10))
const placeFours = (s: Solid, v: readonly number[]): number[] =>
  [
    [at(v, AT.x), at(v, AT.y), at(v, AT.w) / 2, at(v, AT.h) / 2],
    [TOP, cutOf(v), s.round, at(v, AT.dim)],
  ].flat()

/** The model as light meets it: floors with the places cut in them, and every piece from its foot to its top. */
function litBy(solids: readonly Solid[], of: (s: Solid) => readonly number[]): Omit<Lit, 'moved' | 'hers' | 'near'> {
  const box = (v: readonly number[], less = 0) => {
    const grown = at(v, AT.grown)
    return [at(v, AT.x), at(v, AT.y), (at(v, AT.w) / 2) * grown - less, (at(v, AT.h) / 2) * grown - less]
  }
  const bases = solids.filter((s) => s.kind === KINDS.base)
  const cuts = solids.filter((s) => s.on && s.outline)
  const standing = solids.filter((s) => s.on && !s.outline && at(of(s), AT.tall) > 0.4)
  const tops = standing.map((s) => at(of(s), AT.z) + at(of(s), AT.tall))
  const boxes = bases.map((s) => box(s.to))
  const [left, up] = [
    Math.min(...boxes.map((b) => at(b, 0) - at(b, 2))),
    Math.min(...boxes.map((b) => at(b, 1) - at(b, 3))),
  ]
  const right = Math.max(...boxes.map((b) => at(b, 0) + at(b, 2)))
  const down = Math.max(...boxes.map((b) => at(b, 1) + at(b, 3)))
  return {
    region: [left - 8, up - 8, right - left + 16, down - up + 16],
    floors: [
      ...bases.flatMap((s) => [...box(of(s)), at(of(s), AT.z) + at(of(s), AT.tall), 0, s.round, 0]),
      ...cuts.flatMap((s) => [...box(of(s)), TOP - cutOf(of(s)), 0, s.round, 0]),
    ],
    pieces: standing.flatMap((s, i) => {
      const v = of(s)
      const gives = at(v, AT.glow) * (1 - at(v, AT.dim) * 0.8) * (s.kind === KINDS.sheets ? 0.5 : 1)
      return [...box(v), tops[i] ?? 0, at(v, AT.z), s.round, s.warm ? -gives : gives]
    }),
    high: Math.max(TOP, ...tops) + 1,
  }
}

/** From how near a goal's own light is worked out: farther, what it adds is smaller than the screen can show. */
const NEAR = 0.55

/** The base that is looked at from near: the last there was, until the look is on another. */
function nearOf(solids: readonly Solid[], look: Camera, last: Region | null): Region | null {
  if (look.k < NEAR) return null
  const base = solids.find(
    ({ kind, to }) =>
      kind === KINDS.base &&
      Math.abs(look.x - at(to, AT.x)) < at(to, AT.w) / 2 &&
      Math.abs(look.y - at(to, AT.y)) < at(to, AT.h) / 2,
  )
  if (!base) return last
  const [w, h] = [at(base.to, AT.w) + 40, at(base.to, AT.h) + 40]
  return [at(base.to, AT.x) - w / 2, at(base.to, AT.y) - h / 2, w, h]
}

/** The light's place on the model, from where it is on the screen. */
function lit(light: readonly number[], look: Camera, view: View) {
  const [x, y, z] = [at(light, 0), at(light, 1), at(light, 2)]
  const over = onStage(look, view, { x, y }, z)
  return { ...onMap(look, view, { x: over.x + at(light, 3), y: over.y + at(light, 4) }, z), z }
}

export interface Scene {
  look: (c: Camera, view: View) => void
  show: (shown: Shown) => void
  stop: () => void
}

/** Everything on its way, by name. */
function goings() {
  const all = new Map<string, Going>()
  return {
    value: (id: string, now: number) => valueAt(all.get(id) ?? still([]), now),
    any: (now: number) => [...all.values()].some((g) => moving(g, now) || g.began > now),
    has: (id: string) => all.has(id),
    set: (id: string, g: Going) => all.set(id, g),
    head: (id: string, to: readonly number[], now: number, ms: number) =>
      all.set(id, headFor(all.get(id) ?? still(to), to, now, ms)),
    keep: (ids: ReadonlySet<string>) => {
      for (const id of all.keys()) if (!ids.has(id)) all.delete(id)
    },
  }
}

type Goings = ReturnType<typeof goings>

/** Heads every solid for what it should be; the ones not seen before come up, in their order when the map opens. */
function build(solids: readonly Solid[], on: Goings, now: number, opening: boolean) {
  const quick = calm()
  for (const s of solids) {
    if (!on.has(s.id)) {
      const wait = opening ? 260 + s.order * TIMES.each : 0
      on.set(s.id, quick ? still(s.to) : { from: flatOf(s.to), to: s.to, began: now + wait, ms: TIMES.rise })
      continue
    }
    on.head(s.id, s.to, now, quick ? 0 : TIMES.move)
  }
  on.keep(new Set(solids.map((s) => s.id)))
}

/** The light and the threads: where they head, and how the room darkens around them. */
function follow(shown: Shown, on: Goings, now: number) {
  const ms = (n: number) => (calm() ? 0 : n)
  const { light, arcs, busy } = shown
  if (light) on.head('light', [light.x, light.y, light.z, light.dx, light.dy], now, ms(TIMES.travel))
  const room = { there: light ? 1 : 0, dusk: light ? (busy ? DUSK.works : DUSK.shows) : 0 }
  for (const [id, to] of Object.entries(room)) {
    if (!on.has(id)) on.set(id, still([0]))
    on.head(id, [to], now, ms(TIMES.dusk))
  }
  for (const a of arcs) {
    if (!on.has(a.id)) on.set(a.id, still([0]))
    on.head(a.id, [a.drawn ? 1 : 0], now, ms(TIMES.arc))
  }
  on.keep(new Set(['light', 'there', 'dusk', ...arcs.map((a) => a.id)]))
}

const arcFours = (a: Arc, drawn: number): number[] => {
  const far = Math.hypot(a.to.x - a.from.x, a.to.y - a.from.y)
  return [a.from.x, a.from.y, a.from.z, 40 + Math.min(230, far * 0.24), a.to.x, a.to.y, a.to.z, drawn]
}

interface Moment {
  look: Camera
  view: View
  shown: Shown
  solids: Goings
  lights: Goings
  /** Whether anything stands otherwise than when it was last drawn. */
  moved: boolean
  near: Region | null
  now: number
}

/** All that is drawn at one moment. */
function frameAt({ look, view, shown, solids, lights, moved, near, now }: Moment): Frame {
  const values = new Map(shown.solids.map((s) => [s.id, solids.value(s.id, now)]))
  const of = (s: Solid) => values.get(s.id) ?? s.to
  const bases = shown.solids.filter((s) => s.kind === KINDS.base)
  const pieces = shown.solids.filter((s) => s.kind !== KINDS.base && !s.outline && at(of(s), AT.tall) > 0.4)
  const leaves = pieces.filter((s) => s.kind === KINDS.sheets).length <= MOST_LEAVES
  const onTable = shown.solids.filter((s) => s.kind === KINDS.base || !s.on)
  const there = lights.value('there', now)[0] ?? 0
  const place = lights.value('light', now)
  const light = place.length > 0 && there > 0 ? lit(place, look, view) : null
  const breath = shown.busy ? 1 + 0.05 * Math.sin(now / 520) : 1
  return {
    look,
    view,
    time: (now / 1000) % 1000,
    dusk: lights.value('dusk', now)[0] ?? 0,
    bases: bases.flatMap((s) => solidFours(s, of(s), wholeOf(of(s)))),
    pieces: pieces.flatMap((s) => pieceFours(s, of(s), leaves)),
    under: onTable.flatMap((s) => floorFours(s, of(s), (at(of(s), AT.grown) - 0.9) * 10)),
    places: shown.solids.filter((s) => s.on && s.outline).flatMap((s) => placeFours(s, of(s))),
    lit: {
      ...(bases.length > 0 ? litBy(shown.solids, of) : { region: [0, 0, 1, 1], floors: [], pieces: [], high: 0 }),
      moved,
      near,
      hers: light && [light.x, light.y, light.z],
    },
    arcs: shown.arcs.flatMap((a) => arcFours(a, lights.value(a.id, now)[0] ?? 0)),
    flow: shown.busy ? 1 : 0,
    threads: shown.named ? tiltOf(look.k, view) : 1,
    orb: light && { ...light, round: (13 + 6 * Math.min(1, look.k)) * breath, there: settle(there) },
  }
}

/** Null where it can't be drawn. */
export function sceneOn(canvas: HTMLCanvasElement, palette: Palette): Scene | null {
  const paint = painter(canvas, palette)
  if (!paint) return null
  const solids = goings()
  const lights = goings()
  let shown: Shown = { solids: [], arcs: [], light: null, busy: false, named: false }
  let look: Camera | null = null
  let view: View | null = null
  let frame = 0
  // Whether the light has still to follow what moved, and whether it is not yet worked out in full.
  let moved = true
  let more = false
  let drawn = 0
  let near: Region | null = null
  const draw = () => {
    if (!look || !view || shown.solids.length === 0) return
    const now = performance.now()
    const going = solids.any(now)
    near = nearOf(shown.solids, look, near)
    more = paint.draw(frameAt({ look, view, shown, solids, lights, moved: moved || going, near, now }))
    // One more after the last step: where it came to rest.
    moved = going
    drawn = now
  }
  const step = () => {
    // The camera has drawn this frame already.
    if (performance.now() - drawn > 5) draw()
    const now = performance.now()
    const on = more || moved || (shown.busy && !calm()) || solids.any(now) || lights.any(now)
    frame = on ? requestAnimationFrame(step) : 0
  }
  const wake = () => {
    if (frame === 0) frame = requestAnimationFrame(step)
  }
  return {
    // Drawn with the page's own move, not a frame after it: the words stay on their solids.
    look: (c, v) => {
      if (v !== view) paint.size(v, Math.min(PX, window.devicePixelRatio || 1))
      look = c
      view = v
      draw()
      if (more) wake()
    },
    show: (next) => {
      const now = performance.now()
      build(next.solids, solids, now, shown.solids.length === 0)
      follow(next, lights, now)
      shown = next
      moved = true
      wake()
    },
    stop: () => {
      cancelAnimationFrame(frame)
      paint.release()
    },
  }
}
