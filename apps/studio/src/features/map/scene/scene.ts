// The model as it moves (docs/plans/project-map.md): what stands on it heads for what the records and the person ask of
// it, Sophia's light travels to what she reads, and it is drawn only while something is on its way or she is at work;
// still, it costs nothing. Outside React: the camera tells it every look, and ModelView.tsx everything else.
import type { Camera, View } from '../camera.ts'
import { middle, onMap, onStage, planeOf, tiltOf } from '../camera.ts'
import type { Lit, Region } from './light.ts'
import { painter, type Frame, type Painter } from './painter.ts'
import { TOP } from '../map-layout.ts'
import { paced, partOf, SHARP, type Sharp } from './sharp.ts'
import { AT, KINDS, type Palette, type Solid } from './solids.ts'
import { onStrike, stirred, strike, swellAt } from '../touch.ts'
import { leanOf, headFor, moving, sendTo, settle, still, valueAt, type Going } from './tween.ts'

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

/** Where her light is while she is not at work: on the page, in the window's pixels, and how large. */
export interface Lamp {
  x: number
  y: number
  r: number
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

/** A solid that changes, or goes elsewhere, takes the time the words on it take (tween.ts). */
const TIMES = { travel: 1150, dusk: 900, arc: 900, rise: 940, sink: 700, first: 60, each: 15 }
const PX = 2

/** From how far her light gives half of what it does: at work, over what she reads; and from the page, over the room. */
const REACH = { works: 126, room: 640 }
/** How far off the model her light stands at most, as it lights it, and never lower than this. */
const OFF = { most: 900, low: 280 }
/** And how far to this side of it: what faces the person is what she lights. */
const NEARER = 620
/** How much it gives from there. */
const GIVES = 0.8
/** How clearly the window falls on the room: from a section's own place, and over the map, where words lie on the model. */
const PANES = { room: 0.92, map: 0.42 }
/** How far under the floor a goal waits before it comes up, and goes back to. */
const UNDER = 48

/** How far the room falls back while she works, and while she only shows what changed. */
const DUSK = { works: 0.85, shows: 0.45 }

/** What a solid is before it has come up: a goal is whole, under the floor, and what stands on it has no height yet. */
const flatOf = ({ kind, on, to }: Solid) =>
  kind === KINDS.base || !on
    ? to.map((n, i) => (i === AT.z ? -UNDER : n))
    : to.map((n, i) => (i === AT.tall ? 0 : i === AT.grown ? 0.9 : n))
/** And where it goes when it isn't there any more: down, with all that stands with it, until none of it shows. */
const sunkOf = (v: readonly number[]) =>
  v.map((n, i) => (i === AT.z ? Math.min(n - UNDER * 2.6, -UNDER - (v[AT.tall] ?? 0)) : n))

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const at = (v: readonly number[], i: number) => v[i] ?? 0

/** How one solid is drawn: where, turned how far, and which part of it this is. */
interface Part {
  x: number
  y: number
  z: number
  tall: number
  turn: number
  /** How it leans in the air (tween.ts). */
  lean: readonly [number, number]
  /** The first page of a report is printed. */
  printed: boolean
}

/** Seven vectors for the drawing of a solid (shaders.ts names them). */
function solidFours(s: Solid, v: readonly number[], p: Part): number[] {
  const [t, d, e] = [AT.top, AT.side, AT.seam]
  return [
    [p.x, p.y, at(v, AT.w) / 2, at(v, AT.h) / 2],
    [s.round, s.bevel, p.turn, p.printed ? (s.lined ? 2 : 1) : 0],
    [p.z, p.tall, at(v, AT.grown), at(v, AT.dim)],
    [at(v, t), at(v, t + 1), at(v, t + 2), 1],
    [at(v, d), at(v, d + 1), at(v, d + 2), s.kind],
    [at(v, e), at(v, e + 1), at(v, e + 2), at(v, AT.glow)],
    [...p.lean, 0, 0],
  ].flat()
}

/** What the air and a hand do to a piece now: how much higher its foot and its top are, and how it leans. */
interface Borne {
  foot: number
  up: number
  lean: readonly [number, number]
}
const LYING: Borne = { foot: 0, up: 0, lean: [0, 0] }
/** What is this far over its base is off it; under that, less of it is. */
const OFF_IT = 10

/** What lies on its base keeps its foot there and grows, so no gap opens under it; what lies on that goes up with it. */
function borneOf(v: readonly number[], floor: number, swell: number, lean: Borne['lean']): Borne {
  const up = Math.max(swell, at(v, AT.tall) * -0.5)
  return { up, lean, foot: up * Math.max(0, Math.min(1, (at(v, AT.z) - floor) / OFF_IT)) }
}

const wholeOf = (v: readonly number[], { foot, up, lean }: Borne = LYING): Part => ({
  x: at(v, AT.x),
  y: at(v, AT.y),
  z: at(v, AT.z) + foot,
  tall: at(v, AT.tall) + up - foot,
  turn: 0,
  lean,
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
function leavesOf(s: Solid, v: readonly number[], borne: Borne): number[] {
  const whole = wholeOf(v, borne)
  const n = Math.max(1, Math.round(whole.tall / SHEET_TALL))
  const each = whole.tall / n
  return Array.from({ length: n }, (_, i) => {
    const top = i === n - 1
    const off = (part: number) => (top ? 0 : loose(at(v, AT.x) * 0.37 + at(v, AT.y) + i * 7.3 + part))
    const leaf = { x: whole.x + off(1) * 1.5, y: whole.y + off(2) * 1.5, z: whole.z + i * each, tall: each * 0.8 }
    return solidFours(s, v, { ...leaf, lean: whole.lean, turn: off(3) * 0.016, printed: top })
  }).flat()
}

const pieceFours = (s: Solid, v: readonly number[], leaves: boolean, borne: Borne): number[] =>
  s.kind === KINDS.sheets && leaves ? leavesOf(s, v, borne) : solidFours(s, v, wholeOf(v, borne))

/** The shadow of what stands on the room's floor, or the outline of what will stand there. */
function floorFours(s: Solid, v: readonly number[], drawn: number): number[] {
  // What is piled on it goes with it, so it casts for them all.
  const over = s.casts === undefined ? 0 : Math.max(0, s.casts - at(s.to, AT.z) - at(s.to, AT.tall))
  const [z, tall, grown, dim] = [at(v, AT.z), at(v, AT.tall) + over, at(v, AT.grown), at(v, AT.dim)]
  const line = s.outline ? 1 : 0
  return [
    [at(v, AT.x), at(v, AT.y), (at(v, AT.w) / 2) * grown, (at(v, AT.h) / 2) * grown],
    [0.05, Math.max(0, z), Math.max(0, z + tall), 0.62 * (1 - dim * 0.4) * Math.max(0, Math.min(1, (z + tall) / 40))],
    [s.round, line, line * drawn * 0.8, 0],
  ].flat()
}

/** How far a lit piece's own light reaches over the floor it stands on, and how much of it there is. */
const SPILLS = { reach: 24, most: 0.3 }

/** The light of a lit piece on the room's floor: warm, or Sophia's. */
function spillFours(s: Solid, v: readonly number[]): number[] {
  const there = Math.max(0, Math.min(1, (at(v, AT.z) + at(v, AT.tall)) / 12)) * (1 - at(v, AT.dim) * 0.8)
  return [
    [at(v, AT.x), at(v, AT.y), at(v, AT.w) / 2, at(v, AT.h) / 2],
    [0.05, SPILLS.reach, 0, at(v, AT.glow) * there * SPILLS.most],
    [s.round, s.warm ? 3 : 2, 0, 0],
  ].flat()
}

/** How deep a place for work not started is cut in its base. */
const CUT = 9

const cutOf = (v: readonly number[]) => CUT * Math.max(0, Math.min(1, (at(v, AT.grown) - 0.9) * 10))
const placeFours = (s: Solid, v: readonly number[], base: readonly number[]): number[] =>
  [
    [at(v, AT.x), at(v, AT.y), at(v, AT.w) / 2, at(v, AT.h) / 2],
    [at(base, AT.z) + at(base, AT.tall), at(base, AT.z) < 0 ? 0 : cutOf(v), s.round, at(v, AT.dim)],
  ].flat()

/** The model as light meets it: floors with the places cut in them, and every piece from its foot to its top. */
function litBy(solids: readonly Solid[], of: (s: Solid) => readonly number[]): Omit<Lit, 'moved' | 'hers' | 'near'> {
  const box = (v: readonly number[], less = 0) => {
    const grown = at(v, AT.grown)
    return [at(v, AT.x), at(v, AT.y), (at(v, AT.w) / 2) * grown - less, (at(v, AT.h) / 2) * grown - less]
  }
  const topAt = (s: Solid) => at(of(s), AT.z) + at(of(s), AT.tall)
  // Where one goes down under another the light falls on the higher, which is read last.
  const bases = solids.filter((s) => s.kind === KINDS.base).toSorted((a, b) => topAt(a) - topAt(b))
  const cuts = solids.filter((s) => s.on && s.outline)
  const standing = solids.filter((s) => s.kind !== KINDS.base && !s.outline && at(of(s), AT.tall) > 0.4)
  const tops = standing.map(topAt)
  // What stands on the room's own floor has a part of the picture too.
  const boxes = [...bases, ...standing.filter((s) => !s.on)].map((s) => box(s.to))
  const floorUnder = (s: Solid) => (s.on ? at(of(s.on), AT.z) + at(of(s.on), AT.tall) : TOP)
  const [left, up] = [
    Math.min(...boxes.map((b) => at(b, 0) - at(b, 2))),
    Math.min(...boxes.map((b) => at(b, 1) - at(b, 3))),
  ]
  const right = Math.max(...boxes.map((b) => at(b, 0) + at(b, 2)))
  const down = Math.max(...boxes.map((b) => at(b, 1) + at(b, 3)))
  return {
    region: [left - 8, up - 8, right - left + 16, down - up + 16],
    floors: [
      ...bases.flatMap((s) => [...box(of(s)), topAt(s), 0, s.round, 0]),
      ...cuts.flatMap((s) => [...box(of(s)), floorUnder(s) - cutOf(of(s)), 0, s.round, 0]),
    ],
    pieces: standing.flatMap((s, i) => {
      const v = of(s)
      const gives = at(v, AT.glow) * (1 - at(v, AT.dim) * 0.8) * (s.kind === KINDS.sheets ? 0.5 : 1)
      return [...box(v), tops[i] ?? 0, at(v, AT.z), s.round, s.warm ? -gives : gives]
    }),
    high: Math.max(TOP, ...bases.map(topAt), ...tops) + 1,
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

/** A place of the page as one in the room: as far off as what is looked at, so it is drawn as large as it is there. */
function inRoom(look: Camera, view: View, px: { x: number; y: number }) {
  const [p, m] = [planeOf(look, view), middle(view)]
  const [sx, sy] = [(px.x - m.x) / look.k, (px.y - m.y) / look.k]
  return { x: look.x + p.a * sx + p.b * sy, y: look.y + p.c * sx + p.d * sy, z: -p.lift * sy }
}

/** From where her light on the page lights the model: the same way off, near enough to be told on it. */
function lamplight(look: Camera, view: View, from: { x: number; y: number; z: number }) {
  const [ex, ey] = planeOf(look, view).toEye
  const [dx, dy, dz] = [from.x - look.x, from.y - look.y, from.z]
  const by = Math.min(1, OFF.most / Math.max(1, Math.hypot(dx, dy, dz)))
  return {
    x: look.x + dx * by + ex * NEARER,
    y: look.y + dy * by + ey * NEARER,
    z: Math.max(OFF.low, dz * by),
  }
}

export interface Scene {
  look: (c: Camera, view: View) => void
  show: (shown: Shown) => void
  /** Where her light is on the page: it goes there from wherever it was, or, the page having moved, is there. */
  lamp: (to: Lamp | null, how: 'goes' | 'is') => void
  stop: () => void
}

/** Everything on its way, by name. */
function goings() {
  const all = new Map<string, Going>()
  return {
    value: (id: string, now: number) => valueAt(all.get(id) ?? still([]), now),
    lean: (id: string, now: number) => leanOf(all.get(id) ?? still([]), now, AT),
    any: (now: number) => [...all.values()].some((g) => moving(g, now) || g.began > now),
    busy: (id: string, now: number) => {
      const g = all.get(id)
      return g !== undefined && moving(g, now)
    },
    has: (id: string) => all.has(id),
    set: (id: string, g: Going) => all.set(id, g),
    head: (id: string, to: readonly number[], now: number, ms: number) =>
      all.set(id, headFor(all.get(id) ?? still(to), to, now, ms)),
    /** To where it stands now: a piece flies there, a base goes along the table. */
    send: (id: string, to: readonly number[], now: number, flies: boolean) =>
      all.set(id, sendTo(all.get(id) ?? still(to), to, now, AT, flies)),
    keep: (ids: ReadonlySet<string>) => {
      for (const id of all.keys()) if (!ids.has(id)) all.delete(id)
    },
  }
}

type Goings = ReturnType<typeof goings>

/** Heads every solid for what it should be; the ones not seen before come up, in their order when the room is empty. */
function build(solids: readonly Solid[], on: Goings, now: number, opening: boolean) {
  const quick = calm()
  for (const s of solids) {
    if (!on.has(s.id)) {
      const wait = opening ? TIMES.first + s.order * TIMES.each : 0
      on.set(s.id, quick ? still(s.to) : { from: flatOf(s), to: s.to, began: now + wait, ms: TIMES.rise })
      continue
    }
    if (quick) on.set(s.id, still(s.to))
    // A place is cut in its base, so it goes along it as the base does.
    else on.send(s.id, s.to, now, s.kind !== KINDS.base && !s.outline)
  }
}

/** What stood there and is asked for no more goes down, with what was going down already and isn't wanted back. */
function sink(was: readonly Solid[], going: readonly Solid[], next: readonly Solid[], on: Goings, now: number) {
  const stays = new Set(next.map((s) => s.id))
  const newly = calm() ? [] : was.filter((s) => !stays.has(s.id)).map((s) => ({ ...s, to: sunkOf(s.to) }))
  for (const s of newly) on.head(s.id, s.to, now, TIMES.sink)
  const leaves = [...going.filter((s) => !stays.has(s.id)), ...newly]
  on.keep(new Set([...stays, ...leaves.map((s) => s.id)]))
  return leaves
}

/** The light and the threads: where they head, and how the room darkens around them. */
function follow(shown: Shown, on: Goings, now: number) {
  const ms = (n: number) => (calm() ? 0 : n)
  const { light, arcs, busy } = shown
  if (light) on.head('light', [light.x, light.y, light.z, light.dx, light.dy], now, ms(TIMES.travel))
  const room = { works: light ? 1 : 0, dusk: light ? (busy ? DUSK.works : DUSK.shows) : 0 }
  for (const [id, to] of Object.entries(room)) {
    if (!on.has(id)) on.set(id, still([0]))
    on.head(id, [to], now, ms(TIMES.dusk))
  }
  for (const a of arcs) {
    if (!on.has(a.id)) on.set(a.id, still([0]))
    on.head(a.id, [a.drawn ? 1 : 0], now, ms(TIMES.arc))
  }
  on.keep(new Set(['light', 'works', 'dusk', ...HERS, ...arcs.map((a) => a.id)]))
}

/** What of her light on the page is on its way: how far it still is from its place, how much of it is there, and the room's middle. */
const HERS = ['off', 'there', 'centre']

const arcFours = (a: Arc, drawn: number): number[] => {
  const far = Math.hypot(a.to.x - a.from.x, a.to.y - a.from.y)
  return [a.from.x, a.from.y, a.from.z, 40 + Math.min(230, far * 0.24), a.to.x, a.to.y, a.to.z, drawn]
}

interface Moment {
  look: Camera
  view: View
  shown: Shown
  /** All that stands there, and what is on its way out. */
  standing: readonly Solid[]
  lamp: Lamp | null
  solids: Goings
  lights: Goings
  /** Whether anything stands otherwise than when it was last drawn. */
  moved: boolean
  near: Region | null
  now: number
}

/** Where on the page her light is, or is heading for: over the model while she is at work, else at its own place. */
function aimOf({ look, view, shown, lamp, lights, now }: Moment): Lamp | null {
  const place = lights.value('light', now)
  if (!shown.light || place.length === 0) return lamp
  const over = onStage(look, view, { x: at(place, 0), y: at(place, 1) }, at(place, 2))
  const breath = shown.busy ? 1 + 0.05 * Math.sin(now / 520) : 1
  return { x: over.x + at(place, 3), y: over.y + at(place, 4), r: (13 + 6 * Math.min(1, look.k)) * breath }
}

/** Where it is now, on its way there. */
function orbAt(m: Moment): Lamp | null {
  const aim = aimOf(m)
  const off = m.lights.value('off', m.now)
  return aim && { x: aim.x + at(off, 0), y: aim.y + at(off, 1), r: Math.max(4, aim.r + at(off, 2)) }
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** Her light as it is seen and as it lights: the two part only as she goes to work on the model, and comes back. */
function herOf(m: Moment): Pick<Frame, 'orb' | 'her'> {
  const { look, view, lights, now } = m
  const seen = orbAt(m)
  const there = at(lights.value('there', now), 0)
  if (!seen) return { orb: { x: 0, y: 0, z: 0, round: 1, there: 0 }, her: { x: 0, y: 0, z: 1, gives: 0, reach: 1 } }
  const works = at(lights.value('works', now), 0)
  const orb = inRoom(look, view, seen)
  const [page, place] = [lamplight(look, view, orb), lights.value('light', now)]
  const over = place.length > 0 ? lit(place, look, view) : page
  const her = { x: mix(page.x, over.x, works), y: mix(page.y, over.y, works), z: mix(page.z, over.z, works) }
  return {
    orb: { ...orb, round: seen.r, there: settle(there) },
    her: { ...her, gives: there * mix(GIVES, 1, works), reach: mix(REACH.room, REACH.works, works) },
  }
}

const panesOf = (look: Camera, view: View) => mix(PANES.map * tiltOf(look.k, view), PANES.room, view.pose?.held ?? 0)

/** All that is drawn at one moment. */
function frameAt(m: Moment): Frame {
  const { look, view, shown, standing, solids, lights, moved, near, now } = m
  const values = new Map(standing.map((s) => [s.id, solids.value(s.id, now)]))
  const of = (s: Solid) => values.get(s.id) ?? s.to
  const bases = standing.filter((s) => s.kind === KINDS.base)
  const pieces = standing.filter((s) => s.kind !== KINDS.base && !s.outline && at(of(s), AT.tall) > 0.4)
  const leaves = pieces.filter((s) => s.kind === KINDS.sheets).length <= MOST_LEAVES
  const onTable = standing.filter((s) => s.kind === KINDS.base || (!s.on && s.casts !== 0))
  const spills = pieces.filter((s) => !s.on && at(of(s), AT.glow) > 0)
  const borne = (s: Solid): Borne => {
    const [x, y] = [at(of(s), AT.x), at(of(s), AT.y)]
    const floor = s.on ? at(of(s.on), AT.z) + at(of(s.on), AT.tall) : at(of(s), AT.z)
    return borneOf(of(s), floor, swellAt({ x, y }, at(of(s), AT.w), now), solids.lean(s.id, now))
  }
  const { orb, her } = herOf(m)
  const centre = lights.value('centre', now)
  return {
    look,
    view,
    time: (now / 1000) % 1000,
    dusk: lights.value('dusk', now)[0] ?? 0,
    bases: bases.flatMap((s) => solidFours(s, of(s), wholeOf(of(s)))),
    pieces: pieces.flatMap((s) => pieceFours(s, of(s), leaves, borne(s))),
    under: [
      ...onTable.flatMap((s) => floorFours(s, of(s), (at(of(s), AT.grown) - 0.9) * 10)),
      ...spills.flatMap((s) => spillFours(s, of(s))),
    ],
    places: standing.filter((s) => s.on && s.outline).flatMap((s) => placeFours(s, of(s), s.on ? of(s.on) : [])),
    lit: {
      ...(bases.length + pieces.length > 0
        ? litBy(standing, of)
        : { region: [0, 0, 1, 1], floors: [], pieces: [], high: 0 }),
      moved,
      near,
      hers: orb.there > 0 ? [her.x, her.y, her.z] : null,
    },
    arcs: shown.arcs.flatMap((a) => arcFours(a, lights.value(a.id, now)[0] ?? 0)),
    flow: shown.busy ? 1 : 0,
    threads: shown.named ? tiltOf(look.k, view) : 1,
    orb,
    her,
    panes: panesOf(look, view),
    centre: { x: at(centre, 0), y: at(centre, 1) },
  }
}

/** The middle of what stands there; null while nothing does. */
function centreOf(solids: readonly Solid[]): [number, number] | null {
  const bases = solids.filter((s) => s.kind === KINDS.base)
  if (bases.length === 0) return null
  const [xs, ys] = [bases.map((s) => at(s.to, AT.x)), bases.map((s) => at(s.to, AT.y))]
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}

/** The room while it is drawn: what stands there, from where it is looked at, and what of it is on its way. */
interface Run {
  paint: Painter
  solids: Goings
  lights: Goings
  shown: Shown
  /** What is going under the table. */
  leaves: Solid[]
  lamp: Lamp | null
  look: Camera | null
  view: View | null
  near: Region | null
  frame: number
  drawn: number
  /** When it was last looked at from elsewhere, how finely it is drawn in a move, and how finely it is now. */
  looked: number
  sharp: Sharp
  part: number
  /** Whether the light has still to follow what moved, and whether it is not yet worked out in full. */
  moved: boolean
  more: boolean
}

function momentOf(run: Run, now: number): Moment | null {
  const { look, view, shown, leaves, lamp, solids, lights, moved, near } = run
  if (!look || !view) return null
  return { look, view, shown, standing: [...shown.solids, ...leaves], lamp, solids, lights, moved, near, now }
}

/** Never fewer than this for a pixel of the page: under it an edge is a stair. */
const LEAST_PX = 0.9
const dotsOf = (part: number) => Math.max(LEAST_PX, Math.min(PX, window.devicePixelRatio || 1) * part)

/** Drawn this finely from now on: what it had drawn is gone, so it is drawn again at once. */
function fine(run: Run, part: number) {
  if (run.part === part || !run.view) return
  run.part = part
  run.paint.size(run.view, dotsOf(part))
}

/** A look this long ago is where the camera stands. */
const STANDS = 130

/** Whether anything goes from one place to another; light that is still being worked out, or flows, stands. */
const goes = ({ looked, solids, lights }: Run, now: number) =>
  now - looked < STANDS || solids.any(now) || lights.any(now) || stirred(now)

function drawIt(run: Run) {
  const now = performance.now()
  const moves = goes(run, now)
  if (moves && run.drawn > 0 && now - run.drawn > 5) run.sharp = paced(run.sharp, now - run.drawn)
  // As soon as nothing moves, every dot of it.
  fine(run, moves ? partOf(run.sharp) : 1)
  run.leaves = run.leaves.filter((s) => run.solids.busy(s.id, now))
  const going = run.solids.any(now)
  if (run.look) run.near = nearOf(run.shown.solids, run.look, run.near)
  const m = momentOf(run, now)
  if (!m) return
  run.more = run.paint.draw(frameAt({ ...m, moved: run.moved || going }))
  // One more after the last step: where it came to rest.
  run.moved = going
  run.drawn = now
}

function wake(run: Run) {
  if (run.frame !== 0) return
  const step = () => {
    // The camera has drawn this frame already.
    if (performance.now() - run.drawn > 5) drawIt(run)
    const now = performance.now()
    const { more, moved, shown, solids, lights } = run
    const on = more || moved || (shown.busy && !calm()) || solids.any(now) || lights.any(now) || stirred(now)
    run.frame = on || run.part < 1 ? requestAnimationFrame(step) : 0
  }
  run.frame = requestAnimationFrame(step)
}

/** Makes a change to where her light should be; it sets out for it from where it is seen now. */
function sendHer(run: Run, change: () => void) {
  const now = performance.now()
  const { lights } = run
  const [was, before] = [momentOf(run, now), at(lights.value('there', now), 0)]
  const from = was && before > 0 ? orbAt(was) : null
  change()
  const is = momentOf(run, now)
  const to = is && aimOf(is)
  const ms = calm() ? 0 : TIMES.travel
  const off = from && to ? [from.x - to.x, from.y - to.y, from.r - to.r] : [0, 0, 0]
  lights.set('off', { from: off, to: [0, 0, 0], began: now, ms })
  if (!lights.has('there')) lights.set('there', still([0]))
  lights.head('there', [run.lamp || run.shown.light ? 1 : 0], now, ms)
}

/** How high the wave goes that a piece sends out as it becomes something else; and past how many it is the whole map's. */
const TOLD = { high: 22, most: 3 }

/** A task that starts, waits or is done is told where it lies: its colour changes, and a wave goes out from it. */
function tell(was: readonly Solid[], next: readonly Solid[]) {
  const before = new Map(was.map((s) => [s.id, s]))
  const other = next.filter((s) => {
    const old = before.get(s.id)
    return s.kind !== KINDS.base && old && [0, 1, 2].some((i) => at(old.to, AT.top + i) !== at(s.to, AT.top + i))
  })
  if (other.length > TOLD.most) return
  for (const s of other) strike({ x: at(s.to, AT.x), y: at(s.to, AT.y) }, TOLD.high)
}

function showIt(run: Run, next: Shown) {
  const now = performance.now()
  const { solids, lights, shown } = run
  tell(shown.solids, next.solids)
  build(next.solids, solids, now, shown.solids.length === 0)
  run.leaves = sink(shown.solids, run.leaves, next.solids, solids, now)
  const centre = centreOf(next.solids)
  if (centre) lights.head('centre', centre, now, calm() ? 0 : TIMES.travel)
  const take = () => {
    follow(next, lights, now)
    run.shown = next
  }
  if ((next.light === null) === (shown.light === null)) take()
  else sendHer(run, take)
  run.moved = true
  wake(run)
}

/** Drawn with the page's own move, not a frame after it: the words stay on their solids. */
function lookAt(run: Run, c: Camera, v: View) {
  if (v.w !== run.view?.w || v.h !== run.view.h) run.paint.size(v, dotsOf(run.part))
  run.look = c
  run.view = v
  run.looked = performance.now()
  drawIt(run)
  if (run.more || run.part < 1) wake(run)
}

function lampTo(run: Run, to: Lamp | null, how: 'is' | 'goes') {
  const take = () => {
    run.lamp = to
  }
  if (how === 'goes' || (run.lamp === null) !== (to === null)) sendHer(run, take)
  else take()
  wake(run)
}

/** Null where it can't be drawn. */
export function sceneOn(canvas: HTMLCanvasElement, palette: Palette): Scene | null {
  const paint = painter(canvas, palette)
  if (!paint) return null
  const run: Run = {
    paint,
    solids: goings(),
    lights: goings(),
    shown: { solids: [], arcs: [], light: null, busy: false, named: false },
    leaves: [],
    lamp: null,
    look: null,
    view: null,
    near: null,
    frame: 0,
    drawn: 0,
    looked: 0,
    sharp: SHARP,
    part: 1,
    moved: true,
    more: false,
  }
  const quiet = onStrike(() => wake(run))
  return {
    look: (c, v) => lookAt(run, c, v),
    show: (next) => showIt(run, next),
    lamp: (to, how) => lampTo(run, to, how),
    stop: () => {
      quiet()
      cancelAnimationFrame(run.frame)
      paint.release()
    },
  }
}
