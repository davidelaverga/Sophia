// The model as it moves (docs/plans/project-map.md): what stands on it heads for what the records and the person ask of
// it, Sophia's light travels to what she reads, and it is drawn only while something is on its way or she is at work;
// still, it costs nothing. Outside React: the camera tells it every look, and ModelView.tsx everything else.
import type { Camera, View } from '../camera.ts'
import { planeOf } from '../camera.ts'
import { painter, type Frame, type Lamp } from './painter.ts'
import { AT, KINDS, TOP, type Colour, type Palette, type Solid } from './solids.ts'
import { headFor, moving, settle, still, valueAt, type Going } from './tween.ts'

/** A thread over the model, from a record to the sheet that rests on it. */
export interface Arc {
  id: string
  from: { x: number; y: number; z: number }
  to: { x: number; y: number; z: number }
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
}

/** `move` is the page's own --vn-motion-duration-map-settle: a solid and the words on it go together. */
const TIMES = { move: 420, travel: 1000, dusk: 900, arc: 900, rise: 900, each: 34 }
const PX = 2

/** What a solid is before it has come up. */
const flatOf = (to: readonly number[]) => to.map((n, i) => (i === AT.tall ? 0 : i === AT.grown ? 0.9 : n))

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

type Values = ReadonlyMap<string, readonly number[]>
const at = (v: readonly number[], i: number) => v[i] ?? 0

/** Six vectors for the drawing of a solid (shaders.ts names them). */
function solidFours(s: Solid, v: readonly number[]): number[] {
  const [t, d, e] = [AT.top, AT.side, AT.seam]
  return [
    [at(v, AT.x), at(v, AT.y), at(v, AT.w) / 2, at(v, AT.h) / 2],
    [s.round, s.bevel, 0, 0],
    [at(v, AT.z), at(v, AT.tall), at(v, AT.grown), at(v, AT.dim)],
    [at(v, t), at(v, t + 1), at(v, t + 2), 1],
    [at(v, d), at(v, d + 1), at(v, d + 2), s.kind],
    [at(v, e), at(v, e + 1), at(v, e + 2), at(v, AT.glow)],
  ].flat()
}

/** Its shadow on what it stands on, or its outline there. */
function floorFours(s: Solid, of: (s: Solid) => readonly number[], drawn: number): number[] {
  const v = of(s)
  const under = s.on ? TOP : 0
  const [z, tall, grown, dim] = [at(v, AT.z), at(v, AT.tall), at(v, AT.grown), at(v, AT.dim)]
  const base = s.on && of(s.on)
  const clip = base ? [at(base, AT.x), at(base, AT.y), at(base, AT.w) / 2, at(base, AT.h) / 2] : [0, 0, 0, 0]
  const line = s.outline ? 1 : 0
  const strength = s.on ? 0.3 * (1 - dim * 0.6) : 0.3 * (1 - dim * 0.4)
  return [
    [at(v, AT.x), at(v, AT.y), (at(v, AT.w) / 2) * grown, (at(v, AT.h) / 2) * grown],
    [under + 0.05, z - under, z + tall - under, strength * Math.min(1, tall / 6)],
    clip,
    [s.round, line, line * drawn * (1 - dim * 0.7) * 0.8, 0],
  ].flat()
}

/** Her light is nearly white, with her violet in it. */
const paler = ([r, g, b]: Colour): Colour => [r + (1 - r) * 0.8, g + (1 - g) * 0.8, b + (1 - b) * 0.8]

/** From afar a lamp has to be found; up close it only has to be there. */
function lampsOf(solids: readonly Solid[], values: Values, palette: Palette, tilt: number): Lamp[] {
  const close = 1 - tilt
  return solids.flatMap((s) => {
    const v = values.get(s.id)
    if (!v || s.kind === KINDS.base || at(v, AT.glow) <= 0.02) return []
    const strength = at(v, AT.glow) * (1 - at(v, AT.dim) * 0.8) * (s.warm ? 0.85 : 0.6) * (1 - 0.55 * close)
    const z = at(v, AT.z) + 10
    const reach = Math.max(at(v, AT.w), at(v, AT.h)) * ((s.warm ? 0.95 : 0.8) - 0.3 * close)
    return [
      {
        x: at(v, AT.x),
        y: at(v, AT.y) + at(v, AT.h) * 0.2,
        z,
        reach,
        colour: s.warm ? palette.you : palette.sophia,
        strength,
      },
    ]
  })
}

/** The light's place on the model, from where it is on the screen. */
function lit(light: readonly number[], look: Camera, view: View) {
  const p = planeOf(look.k, view)
  const size = (p.a * p.d - p.b * p.c) * look.k
  const [x, y, z] = [at(light, 0), at(light, 1), at(light, 2)]
  const [dx, dy] = [at(light, 3), at(light, 4)]
  return { x: x + (p.d * dx - p.c * dy) / size, y: y + (p.a * dy - p.b * dx) / size, z }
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
  const { light, arcs } = shown
  if (light) on.head('light', [light.x, light.y, light.z, light.dx, light.dy], now, ms(TIMES.travel))
  if (!on.has('there')) on.set('there', still([0]))
  on.head('there', [light ? 1 : 0], now, ms(TIMES.dusk))
  for (const a of arcs) {
    if (!on.has(a.id)) on.set(a.id, still([0]))
    on.head(a.id, [1], now, ms(TIMES.arc))
  }
  on.keep(new Set(['light', 'there', ...arcs.map((a) => a.id)]))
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
  palette: Palette
  now: number
}

/** All that is drawn at one moment. */
function frameAt({ look, view, shown, solids, lights, palette, now }: Moment): Frame {
  const values = new Map(shown.solids.map((s) => [s.id, solids.value(s.id, now)]))
  const of = (s: Solid) => values.get(s.id) ?? s.to
  const bases = shown.solids.filter((s) => s.kind === KINDS.base)
  const pieces = shown.solids.filter((s) => s.kind !== KINDS.base)
  const there = lights.value('there', now)[0] ?? 0
  const place = lights.value('light', now)
  const light = place.length > 0 && there > 0 ? lit(place, look, view) : null
  const breath = shown.busy ? 1 + 0.05 * Math.sin(now / 520) : 1
  const own = light ? [{ ...light, reach: 400 * breath, colour: paler(palette.sophia), strength: there }] : []
  return {
    look,
    view,
    time: (now / 1000) % 1000,
    dusk: there * 0.85,
    lamps: [...own, ...lampsOf(pieces, values, palette, planeOf(look.k, view).tilt)],
    bases: bases.flatMap((s) => solidFours(s, of(s))),
    pieces: pieces.filter((s) => at(of(s), AT.tall) > 0.4).flatMap((s) => solidFours(s, of(s))),
    under: bases.flatMap((s) => floorFours(s, of, 1)),
    over: pieces.flatMap((s) => floorFours(s, of, (at(of(s), AT.grown) - 0.9) * 10)),
    arcs: shown.arcs.flatMap((a) => arcFours(a, lights.value(a.id, now)[0] ?? 0)),
    flow: shown.busy ? 1 : 0,
    orb: light && { ...light, round: (9 + 5 * Math.min(1, look.k)) * breath, there: settle(there) },
  }
}

/** Null where it can't be drawn. */
export function sceneOn(canvas: HTMLCanvasElement, palette: Palette): Scene | null {
  const paint = painter(canvas, palette)
  if (!paint) return null
  const solids = goings()
  const lights = goings()
  let shown: Shown = { solids: [], arcs: [], light: null, busy: false }
  let look: Camera | null = null
  let view: View | null = null
  let frame = 0
  const draw = () => {
    if (!look || !view || shown.solids.length === 0) return
    paint.draw(frameAt({ look, view, shown, solids, lights, palette, now: performance.now() }))
  }
  const step = () => {
    draw()
    const now = performance.now()
    frame = (shown.busy && !calm()) || solids.any(now) || lights.any(now) ? requestAnimationFrame(step) : 0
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
    },
    show: (next) => {
      const now = performance.now()
      build(next.solids, solids, now, shown.solids.length === 0)
      follow(next, lights, now)
      shown = next
      wake()
    },
    stop: () => {
      cancelAnimationFrame(frame)
      paint.release()
    },
  }
}
