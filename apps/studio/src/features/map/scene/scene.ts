// The model as it moves (docs/plans/project-map.md): what stands on it heads for what the records and the person ask of
// it, Sophia's light travels to what she reads, and it is drawn only while something is on its way or she is at work;
// still, it costs nothing. Outside React: the camera tells it every look, and ModelView.tsx everything else.
import type { Camera, View } from '../camera.ts'
import { MOVES, moodOf, type Answer, type Answers } from './answers.ts'
import { Mind } from '../../light/her/orb.ts'
import type { Feeling, Runs } from '../../light/her/feels.ts'
import { moonAt } from './moon.ts'
import type { Heavens } from './sky.ts'
import { crowdOn, type Crowd, type Person, type Shining } from './crowd.ts'
import { awayOf, middle, onMap, onStage, planeOf, tiltOf } from '../camera.ts'
import type { PlaceIn, Ray } from '../set/places-in.ts'
import { hallOn, type Hall, type HallOn, type HallShown, type Seated3, type Voice, type Works } from './hall.ts'
import type { Lit } from './light.ts'
import { painter, type Frame, type Painter } from './painter.ts'
import { hearGraphics, levelNow, onGraphics } from '../../../app/graphics.ts'
import { WATCH, watched, type Watch } from './watch.ts'
import { NO_TINT, type Tint } from '../call/tint.ts'
import { dotsOf, finishOf, type Finish } from './finish.ts'
import { LEVELS, paced, partOf, SHARP, type Sharp } from './sharp.ts'
import { AT, KINDS, type Palette, type Solid } from './solids.ts'
import { isClear } from '../room-view.ts'
import { onStrike, stirred, strike, swellAt } from '../touch.ts'
import { eyeIn, onMapFrom, rayIn } from '../set/lie.ts'
import { HERS as OVER_TABLE, type Place3 } from '../set/place.ts'
import type { Day3, Solid3 } from '../set/solid.ts'
import { bentAt, wayFrom, type Way, type Words } from './way.ts'
import { leanOf, headFor, moving, sendTo, settle, still, valueAt, type Going } from './tween.ts'

/** A thread over the model, from a record to the sheet that rests on it. */
export interface Arc {
  id: string
  from: { x: number; y: number; z: number }
  to: { x: number; y: number; z: number }
  /** Whether it is drawn all the way, or back into the record it comes from. */
  drawn: boolean
  /** It lies low: what it goes by is read. */
  low?: true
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
  /** In the Studio: how loud she is, 0…1; and whether the page's own orb is all there, over this one. */
  loud?: number
  whole?: boolean
}

export interface Shown {
  solids: readonly Solid[]
  arcs: readonly Arc[]
  light: LightOver | null
  /** Whether she is at work: what flows, flows. */
  busy: boolean
  /** What the threads go to is named where they begin, so from near they aren't drawn. */
  named: boolean
  /** What is written on the page: her light goes round it. */
  words?: () => readonly Words[]
}

/** A solid that changes, or goes elsewhere, takes the time the words on it take (tween.ts). */
const TIMES = { travel: 1150, dusk: 900, arc: 900, rise: 940, sink: 700, first: 60, each: 15 }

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
/** How far under the floor a piece waits before it comes up, and goes back to. */
const UNDER = 48

/** How far the room falls back while she works, and while she only shows what changed. */
const DUSK = { works: 0.85, shows: 0.45 }

/** What a solid is before it has come up: whole, under the floor. */
const flatOf = ({ to }: Solid) => to.map((n, i) => (i === AT.z ? -UNDER : n))
/** And where it goes when it isn't there any more: down, until none of it shows. */
const sunkOf = (v: readonly number[]) =>
  v.map((n, i) => (i === AT.z ? Math.min(n - UNDER * 2.6, -UNDER - (v[AT.tall] ?? 0)) : n))
/** The same solid on its way there: what is piled on it goes with it, and so does the shadow of them all (highOf). */
export const sunk = (s: Solid): Solid => ({ ...s, to: sunkOf(s.to) })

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
/** What is this far over the floor is off it; under that, less of it is. */
const OFF_IT = 10

/** What lies on the floor keeps its foot there and grows, so no gap opens under it; what lies on that goes up with it. */
function borneOf(v: readonly number[], swell: number, lean: Borne['lean']): Borne {
  const up = Math.max(swell, at(v, AT.tall) * -0.5)
  return { up, lean, foot: up * Math.max(0, Math.min(1, at(v, AT.z) / OFF_IT)) }
}

const wholeOf = (v: readonly number[], { foot, up, lean }: Borne): Part => ({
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

/** How high what is piled here reaches over the floor at this moment: it casts for them all. Each of them comes up from under
 * the floor as soon as the others, and goes down there so: there is no shadow of what isn't over it yet, nor any longer. */
function highOf({ casts, to }: Solid, v: readonly number[]): number {
  const [z, own, end] = [at(v, AT.z), at(v, AT.z) + at(v, AT.tall), at(to, AT.z)]
  if (casts === undefined) return own
  if (end <= -UNDER) return own + Math.max(0, casts - at(to, AT.tall)) * (1 - Math.min(1, Math.max(0, z / end)))
  if (z < end) return ((casts + UNDER) * (z + UNDER)) / (end + UNDER) - UNDER
  return own + Math.max(0, casts - end - at(to, AT.tall))
}

/** The shadow of what stands on the floor, or the outline of what will stand there. */
export function floorFours(s: Solid, v: readonly number[], drawn: number): number[] {
  const [z, high, grown, dim] = [at(v, AT.z), highOf(s, v), at(v, AT.grown), at(v, AT.dim)]
  const line = s.outline ? 1 : 0
  return [
    [at(v, AT.x), at(v, AT.y), (at(v, AT.w) / 2) * grown, (at(v, AT.h) / 2) * grown],
    [0.05, Math.max(0, z), Math.max(0, high), 0.62 * (1 - dim * 0.4) * Math.max(0, Math.min(1, high / 40))],
    [s.round, line, line * drawn * 0.8, 0],
  ].flat()
}

/** How far a lit piece's own light reaches over the floor it stands on, and how much of it there is. */
const SPILLS = { reach: 24, most: 0.3 }

/** The light of a lit piece on the floor: warm, or Sophia's. */
function spillFours(s: Solid, v: readonly number[]): number[] {
  const there = Math.max(0, Math.min(1, (at(v, AT.z) + at(v, AT.tall)) / 12)) * (1 - at(v, AT.dim) * 0.8)
  return [
    [at(v, AT.x), at(v, AT.y), at(v, AT.w) / 2, at(v, AT.h) / 2],
    [0.05, SPILLS.reach, 0, at(v, AT.glow) * there * SPILLS.most],
    [s.round, s.warm ? 3 : 2, 0, 0],
  ].flat()
}

/** The model as light meets it: every piece from its foot to its top. */
function litBy(pieces: readonly Solid[], of: (s: Solid) => readonly number[]): Omit<Lit, 'moved' | 'hers'> {
  if (pieces.length === 0) return { region: [0, 0, 1, 1], pieces: [], high: 0 }
  const box = (v: readonly number[]) => {
    const grown = at(v, AT.grown) / 2
    return [at(v, AT.x), at(v, AT.y), at(v, AT.w) * grown, at(v, AT.h) * grown]
  }
  const topAt = (s: Solid) => at(of(s), AT.z) + at(of(s), AT.tall)
  const boxes = pieces.map((s) => box(s.to))
  const left = Math.min(...boxes.map((b) => at(b, 0) - at(b, 2)))
  const up = Math.min(...boxes.map((b) => at(b, 1) - at(b, 3)))
  const right = Math.max(...boxes.map((b) => at(b, 0) + at(b, 2)))
  const down = Math.max(...boxes.map((b) => at(b, 1) + at(b, 3)))
  return {
    region: [left - 8, up - 8, right - left + 16, down - up + 16],
    pieces: pieces.flatMap((s) => {
      const v = of(s)
      const gives = at(v, AT.glow) * (1 - at(v, AT.dim) * 0.8) * (s.kind === KINDS.sheets ? 0.5 : 1)
      return [...box(v), topAt(s), at(v, AT.z), s.round, s.warm ? -gives : gives]
    }),
    high: Math.max(...pieces.map(topAt)) + 1,
  }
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
  /** Who is in the room, each at their place on the page. */
  people: (all: readonly Person[]) => void
  /** Someone began to speak. */
  heard: () => void
  /** `drifts`: it goes slowly by itself, and is told less often than every frame. */
  look: (c: Camera, view: View, drifts?: boolean) => void
  show: (shown: Shown) => void
  /** Where her light is on the page: it goes there from wherever it was, or, the page having moved, is there; or it was there already,
   * on the page that was before. */
  lamp: (to: Lamp | null, how: 'goes' | 'is' | 'stood') => void
  /** The Studio's room: its shape and pictures once they are read, how it lies, or that it isn't there, who at its table is
   * heard, and who sits there; and that a face of theirs is another. */
  furnish: (room: Solid3) => void
  /** The sun has gone on, in that room (set/sun.ts). */
  suns: (day: Day3) => void
  hall: (to: Hall | null | 'gone' | 'opens') => void
  /** How much of it is paper, 0…1: it goes there, or is as far as a hand has it. */
  bares: (to: number, how: 'goes' | 'is') => void
  /** A ring of her light goes out over it; and the hand is on one of those at the table, or on nobody. */
  rings: () => void
  /** Where she is in the room, and what of its board she is at work on. */
  her: (at: Place3) => void
  works: (on: Works | null) => void
  near: (id: string | null) => void
  /** How far up onto their seat someone is, 0…1. */
  sits: (id: string) => number
  voices: (all: readonly Voice[]) => void
  seats: (all: readonly Seated3[]) => void
  stirs: () => void
  /** The room as it is seen now, in a picture that stays; null while it isn't drawn. */
  still: () => HTMLCanvasElement | null
  /** Something of the page is over all of it: it isn't drawn until that goes, and is then as it would have been. */
  covered: (is: boolean) => void
  /** From where the Studio's room is seen, in its own metres, and whether anything lies in it; null while it isn't there. */
  room: () => { eye: Place3; laid: boolean } | null
  /** From the eye through a place of the window, in the room; and where in the window a place of the room is. */
  ray: (px: { x: number; y: number }) => Ray | null
  where: (at: Place3) => { x: number; y: number; metre: number } | null
  /** The eye is on its way from one place of the room to another. */
  swings: () => boolean
  /** What is written on its board (set/ink.ts), until it is something else or nothing; and how far down the app's bar goes. */
  writes: (page: HTMLCanvasElement | null, bar?: number) => void
  /** What of it is pointed at: the light is on that. */
  points: (place: PlaceIn | null) => void
  /** The colour of the screen that has the board, which lights the room a little; `NO_TINT` for none (call/tint.ts). */
  tints: (tint: Tint) => void
  /** What she feels, and how pale she is by it: her light in the room is that. */
  feels: (feeling: Feeling, runs: Runs, pale: number) => void
  /** Whether the sky is seen; a star falls in it; and there are fireworks over the town, or not. */
  seesSky: () => boolean
  falls: () => void
  parties: (on: boolean) => void
  /** How what is asked of the server goes, in her light; null: nothing is. */
  answers: (is: Answers | null) => void
  /** How far it is into the night, 0…1; and the colours of that, for what stands in it. */
  night: (to: number) => void
  dyes: (palette: Palette) => void
  /** Told, each time the room is drawn, where on the page a place of it is; null once it isn't there. */
  tells: (tell: ((see: See | null) => void) | null) => void
  stop: () => void
}

/** Where in the window a place of the Studio's room is, and how many pixels a metre is there. */
export type See = (at: Place3) => { x: number; y: number; metre: number }

function seeing({ lie }: HallShown, look: Camera, view: View): See {
  const plane = planeOf(look, view)
  return (place) => {
    const { z, ...on } = onMapFrom(lie, place)
    const away = awayOf(plane, look.k, on.x - look.x, on.y - look.y, z)
    return { ...onStage(look, view, on, z), metre: (lie.metre * look.k) / away }
  }
}

/** A star is down in so long. */
const FALLS = 1100
interface Sky {
  falls: { at: number; round: number; up: number } | null
  party: number | null
}
function heavensAt({ falls, party }: Sky, now: number): Heavens {
  const far = falls ? (now - falls.at) / FALLS : 0
  return {
    moon: moonAt(new Date()),
    falls: falls && far < 1 ? [falls.round, falls.up, Math.max(0.001, far)] : [0, 0, 0],
    party: party === null ? 0 : (now - party) / 1000 + 0.001,
  }
}
const inSky = ({ falls, party }: Sky, now: number) => party !== null || (falls !== null && now - falls.at < FALLS)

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
    /** To where it stands now: a piece flies there, an outline goes along the floor. */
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
    else on.send(s.id, s.to, now, !s.outline)
  }
}

/** What stood there and is asked for no more goes down, with what was going down already and isn't wanted back. */
function sink(was: readonly Solid[], going: readonly Solid[], next: readonly Solid[], on: Goings, now: number) {
  const stays = new Set(next.map((s) => s.id))
  const newly = calm() ? [] : was.filter((s) => !stays.has(s.id)).map(sunk)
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

/** What of her light on the page is on its way: how far it still is from its place, how much of it is there, and how far round. */
const HERS = ['off', 'there', 'bent']

const arcFours = (a: Arc, drawn: number): number[] => {
  const far = Math.hypot(a.to.x - a.from.x, a.to.y - a.from.y)
  return [a.from.x, a.from.y, a.from.z, a.low ? 12 : 40 + Math.min(230, far * 0.24), a.to.x, a.to.y, a.to.z, drawn]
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
  /** How much the table gives back, 0…2 (finish.ts). */
  gives?: number
  air?: readonly [number, number]
  tint?: readonly number[]
  /** The way she is on, or came by. */
  way: Way | null
  now: number
  /** How long the room has been alive, in seconds. */
  time: number
  /** How far it is into the night, 0…1. */
  night: number
  answer: Answer | null
  /** Since when, and from where, a star falls; and since when there are fireworks. */
  sky: Sky
  /** How she is, wherever the room draws her. */
  mind: Mind
  /** Who is in the room, as they are now. */
  people: readonly Shining[]
  hall: HallShown | null
}

/** All of it but the people, whose voices are heard only as it is drawn. */
type Standing = Omit<Moment, 'people' | 'hall'>

/** Where on the page her light is, or is heading for: over the model while she is at work, else at its own place. */
function aimOf({ look, view, shown, lamp, lights, now }: Standing): Lamp | null {
  const place = lights.value('light', now)
  if (!shown.light || place.length === 0) return lamp
  const over = onStage(look, view, { x: at(place, 0), y: at(place, 1) }, at(place, 2))
  const breath = shown.busy ? 1 + 0.05 * Math.sin(now / 520) : 1
  return { x: over.x + at(place, 3), y: over.y + at(place, 4), r: (13 + 6 * Math.min(1, look.k)) * breath }
}

/** Where it would be now if it went straight there. */
function straightAt(m: Standing): Lamp | null {
  const aim = aimOf(m)
  const off = m.lights.value('off', m.now)
  return aim && { x: aim.x + at(off, 0), y: aim.y + at(off, 1), r: Math.max(4, aim.r + at(off, 2)) }
}

/** How far from the straight line she is: round what is written there, and what is left of the way she was on before. */
function bendOf(m: Standing, is: Lamp): { x: number; y: number; size: number } {
  const [bent, left] = [m.way && bentAt(m.way, is), m.lights.value('bent', m.now)]
  return { x: (bent?.x ?? 0) + at(left, 0), y: (bent?.y ?? 0) + at(left, 1), size: bent?.size ?? 1 }
}

/** Where it is now, on its way there. */
function orbAt(m: Standing): Lamp | null {
  const is = straightAt(m)
  if (!is) return null
  const { x, y, size } = bendOf(m, is)
  return { x: is.x + x, y: is.y + y, r: Math.max(0.3, is.r * size) }
}

/** How far someone's light falls on the floor before them, and how much, silent and at their loudest. */
const THROWS = { reach: 26, wider: 90, least: 0.05, most: 0.55 }

/** The shadow of someone on the floor under them, and their light on it. */
function seatFours({ x, y, r, there, voice }: Shining, look: Camera, view: View): number[] {
  const on = onMap(look, view, { x, y: y + r * 1.25 })
  const [size, wide] = [r / look.k, (THROWS.reach + THROWS.wider * voice) / look.k]
  const box = [on.x, on.y, size * 0.7, size * 0.7]
  return [
    [...box, 0.05, 1 / look.k, 7 / look.k, 0.13 * there, size * 0.7, 0, 0, 0],
    [...box, 0.05, wide, 0, (THROWS.least + THROWS.most * voice) * there, size * 0.7, 3, 0, 0],
  ].flat()
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** Her light as it is seen and as it lights: the two part only as she goes to work on the model, and comes back. */
function herOf(m: Standing): Pick<Frame, 'orb' | 'her'> {
  const { look, view, lights, now } = m
  const seen = orbAt(m)
  const there = at(lights.value('there', now), 0)
  if (!seen) return { orb: { x: 0, y: 0, z: 0, round: 1, there: 0 }, her: { x: 0, y: 0, z: 1, gives: 0, reach: 1 } }
  const works = at(lights.value('works', now), 0)
  const mood = moodOf(m.answer, now)
  const orb = inRoom(look, view, seen)
  const [page, place] = [lamplight(look, view, orb), lights.value('light', now)]
  const { x: bx, y: by } = bendOf(m, straightAt(m) ?? seen)
  const over = place.length > 0 ? lit([...place.slice(0, 3), at(place, 3) + bx, at(place, 4) + by], look, view) : page
  const her = { x: mix(page.x, over.x, works), y: mix(page.y, over.y, works), z: mix(page.z, over.z, works) }
  return {
    orb: { ...orb, round: seen.r * mood.size, there: settle(there) },
    her: { ...her, gives: there * mood.gives * mix(GIVES, 1, works), reach: mix(REACH.room, REACH.works, works) },
  }
}

/** Seen from over it, by itself, the room is on a plain ground: the day falls in through its own windows and nowhere else. */
const onGround = (hall: HallShown | null) => (hall?.rooms?.apart === 0 ? 1 - hall.rooms.cut : 1)
const panesOf = (look: Camera, view: View) => mix(PANES.map * tiltOf(look.k, view), PANES.room, view.pose?.held ?? 0)

/** All that is drawn at one moment. */
function frameAt(m: Moment): Frame {
  const { look, view, shown, standing, solids, lights, moved, now } = m
  const values = new Map(standing.map((s) => [s.id, solids.value(s.id, now)]))
  const of = (s: Solid) => values.get(s.id) ?? s.to
  const pieces = standing.filter((s) => !s.outline && at(of(s), AT.tall) > 0.4)
  const sheets = pieces.filter((s) => s.kind === KINDS.sheets)
  const leaves = sheets.length <= MOST_LEAVES
  const onFloor = standing.filter((s) => s.casts !== 0)
  const spills = pieces.filter((s) => at(of(s), AT.glow) > 0)
  const borne = (s: Solid): Borne => {
    const [x, y] = [at(of(s), AT.x), at(of(s), AT.y)]
    return borneOf(of(s), swellAt({ x, y }, at(of(s), AT.w), now), solids.lean(s.id, now))
  }
  const { orb, her: shines } = herOf(m)
  // Over the Studio's table she is where the room has her, however the eye leans: what she lights is worked out once.
  const her = m.hall?.own ? { ...shines, ...onMapFrom(m.hall.lie, OVER_TABLE) } : shines
  return {
    look,
    view,
    // Where she has come to a place her orb is the page's own (world/lamp.ts): only its light on the room is drawn.
    paged: m.lamp?.whole === true,
    gives: m.gives ?? 1,
    airs: m.air ?? NO_AIR,
    tint: m.tint ?? NO_TINT,
    time: m.time,
    dusk: lights.value('dusk', now)[0] ?? 0,
    pieces: pieces.filter((s) => s.kind !== KINDS.sheets).flatMap((s) => pieceFours(s, of(s), leaves, borne(s))),
    sheets: sheets.flatMap((s) => pieceFours(s, of(s), leaves, borne(s))),
    under: [
      ...onFloor.flatMap((s) => floorFours(s, of(s), (at(of(s), AT.grown) - 0.9) * 10)),
      ...spills.flatMap((s) => spillFours(s, of(s))),
      ...m.people.flatMap((p) => seatFours(p, look, view)),
    ],
    lit: {
      ...litBy(pieces, of),
      moved,
      hers: orb.there > 0 ? [her.x, her.y, her.z] : null,
    },
    arcs: shown.arcs.flatMap((a) => {
      const drawn = lights.value(a.id, now)[0] ?? 0
      return drawn > 0.002 ? arcFours(a, drawn) : []
    }),
    flow: shown.busy ? 1 : 0,
    threads: shown.named ? tiltOf(look.k, view) : 1,
    orb,
    people: m.people.map((p) => ({ ...inRoom(look, view, p), round: p.r, there: p.there, voice: p.voice })),
    her,
    panes: panesOf(look, view) * onGround(m.hall),
    hall: m.hall,
    night: m.night,
    heavens: heavensAt(m.sky, now),
    mind: m.mind.drawn,
    hers: m.mind.colour,
  }
}

/** The room while it is drawn: what stands there, from where it is looked at, and what of it is on its way. */
interface Run {
  paint: Painter
  solids: Goings
  lights: Goings
  shown: Shown
  crowd: Crowd
  hall: HallOn
  /** What is going under the floor. */
  leaves: Solid[]
  lamp: Lamp | null
  look: Camera | null
  view: View | null
  way: Way | null
  frame: number
  covered: boolean
  drawn: number
  /** When it was last looked at from elsewhere, how finely it is drawn in a move, and how finely it is now. */
  looked: number
  /** When someone last did anything, or something of the project changed. */
  met: number
  sharp: Sharp
  part: number
  tell: ((see: See | null) => void) | null
  eye: Place3 | null
  /** The room as it was last drawn, where it is the only one. */
  seen: { hall: HallShown; look: Camera; view: View } | null
  swings: boolean
  /** This drawing was due as soon as the last one was done. */
  often: boolean
  /** How much is drawn of all it could be, as someone chose or as the card can (finish.ts). */
  finish: Finish
  /** How far the table has come to give back what it does then, and how it goes while something moves (watch.ts). */
  gives: Going
  /** How much its leaves stir, and the light of its window. */
  air: Going
  /** The colour a shared screen lights it in. */
  tint: Going
  watch: Watch
  /** How the card is was told. */
  isTold: boolean
  /** How far it is into the night, 0…1. */
  night: number
  answer: Answer | null
  /** Since when, and from where, a star falls; and since when there are fireworks. */
  sky: Sky
  /** How she is, wherever the room draws her. */
  mind: Mind
  /** How long the room has been alive: it stops with it, so nothing jumps when it goes on. */
  time: number
  /** Whether the light has still to follow what moved, and whether it is not yet worked out in full. */
  moved: boolean
  more: boolean
}

function momentOf(run: Run, now: number): Standing | null {
  const { look, view, shown, leaves, lamp, solids, lights, moved, way, time, night, answer, sky, mind } = run
  if (!look || !view) return null
  return {
    look,
    view,
    shown,
    standing: [...shown.solids, ...leaves],
    lamp,
    solids,
    lights,
    moved,
    way,
    now,
    time,
    night,
    answer,
    sky,
    mind,
  }
}

const sizes = ({ paint, part, finish }: Run, view: View) =>
  paint.size(view, dotsOf(part, finish, window.devicePixelRatio), finish, part === 1)

/** Drawn this finely from now on: what it had drawn is gone, so it is drawn again at once. */
function fine(run: Run, part: number) {
  const finish = finishOf(levelNow(), run.paint.card() === 'slow')
  if ((run.part === part && run.finish === finish) || !run.view) return
  Object.assign(run, { part, finish })
  sizes(run, run.view)
}

/** A look this long ago is where the camera stands. */
const STANDS = 130

/** By itself the room is drawn this often, in milliseconds, and until so long after someone last did anything. */
const LIVES = { looked: 60, until: 90_000 }
/** After a rest it goes on from where it was, no further than this. */
const MOST_LATE = 50

/** Light goes on in it while there is someone to see it, on a card that keeps up. In the Studio's room only people do. */
function lives(run: Run, now: number): boolean {
  const { met, sharp, crowd, hall, finish } = run
  if (calm()) return false
  if (hall.speaks() || airOf(run, now)[0] > 0) return true
  if (!finish.lives || hall.whole(now)) return false
  // While she works on something her light goes over it.
  if (hall.marks.lives()) return true
  // Open and clear, it rests: that is also the way out for a machine all this is too much for.
  if (isClear() && !crowd.speaks()) return false
  return sharp.level < LEVELS.length - 1 && (now - met < LIVES.until || crowd.speaks())
}

/** Whether anything goes from one place to another; light that is still being worked out, or flows, stands. */
const goes = ({ looked, solids, lights, hall }: Run, now: number) =>
  now - looked < STANDS || hall.goes(now) || solids.any(now) || lights.any(now) || stirred(now)

/** From where the room is seen now, and where on the page what is in it is, for who asked. */
function tellRoom(run: Run, hall: HallShown | null, { look, view }: Pick<Moment, 'look' | 'view'>) {
  run.eye = hall && eyeIn(hall.lie, look, view)
  run.seen = hall && !hall.rooms?.apart ? { hall, look, view } : null
  run.swings = hall?.swings === true
  run.tell?.(hall && seeing(hall, look, view))
}

/** One more frame of a move, so long after the one before: how many dots the next has, and how it goes with as much as there is. */
function pace(run: Run, gap: number) {
  run.sharp = paced(run.sharp, gap)
  const { watch, went } = watched(run.watch, gap, run.sharp.level)
  run.watch = watch
  if (went) hearGraphics({ is: 'went', ...went })
}

/** Slowly: nobody sees the room take a screen's colour. */
const TINTS_IN = 2600
/** What the table gives back goes out from her over it, or back to her. */
const GIVES_IN = 1500
function givesNow(run: Run, now: number): number {
  run.gives = headFor(run.gives, [run.finish.gives], now, calm() ? 0 : GIVES_IN)
  return at(valueAt(run.gives, now), 0)
}

/** What stirs by itself (docs/plans/room-alive.md): from one's own seat, and never over what is read; half as much while someone talks; and it rests once
 * nobody has done anything for a while. It comes and goes slowly: nobody sees it begin. */
const AIR = { comes: 2600, each: 48, talked: 0.5 }
const NO_AIR = [0, 0] as const
function airsTo({ finish, hall, met, seen }: Run, now: number): number {
  const has = finish.airs === 2 || (finish.airs === 1 && hall.isGreen())
  const isSeen = seen?.hall.own === true && now - met < LIVES.until
  if (!has || !isSeen || calm() || isClear()) return 0
  return hall.speaks() ? AIR.talked : 1
}
function airOf(run: Run, now: number): readonly [number, number] {
  const { finish } = run
  const to = airsTo(run, now)
  run.air = headFor(run.air, [to], now, calm() ? 0 : AIR.comes)
  const is = at(valueAt(run.air, now), 0)
  return is < 0.002 && to === 0 ? NO_AIR : [Math.max(is, 0.002), finish.airs === 2 ? is : 0]
}

/** How the card is, as soon as that is known: it is said once. */
function tellCard(run: Run) {
  const card = run.paint.card()
  if (run.isTold || card === null) return
  run.isTold = true
  hearGraphics({ is: 'starts', card })
}

function drawIt(run: Run) {
  const now = performance.now()
  if (!calm()) run.time += Math.min(MOST_LATE, now - run.drawn) / 1000
  run.mind.steps(Math.min(MOST_LATE, now - run.drawn) / 1000, calm())
  const moves = goes(run, now)
  // Only what is drawn as often as it can be says how fast the card is.
  if (moves && run.often && run.drawn > 0 && now - run.drawn > 5) pace(run, now - run.drawn)
  // As soon as nothing moves, every dot of it.
  fine(run, moves ? Math.min(run.finish.moves, partOf(run.sharp)) : 1)
  run.leaves = run.leaves.filter((s) => run.solids.busy(s.id, now))
  const going = run.solids.any(now)
  const m = momentOf(run, now)
  if (!m) return
  const people = run.crowd.shine(now, Math.min(MOST_LATE, now - run.drawn) / 1000)
  const hall = run.hall.shows(now, run.lamp?.loud ?? 0, { c: m.look, view: m.view, lamp: orbAt(m) })
  tellRoom(run, hall, m)
  run.more = run.paint.draw(
    frameAt({
      ...m,
      people,
      hall,
      gives: givesNow(run, now),
      air: airOf(run, now),
      tint: valueAt(run.tint, now),
      moved: run.moved || going,
    }),
  )
  // One more after the last step: where it came to rest.
  run.moved = going
  run.drawn = now
  tellCard(run)
}

/** Whether the next frame is one of a move, or of light that is still being worked out. */
/** What lives a moment of its own: her light as something is asked, and what goes over the sky. */
const lasts = ({ answer, sky, mind }: Run, now: number) =>
  mind.changes || (!calm() && ((answer !== null && now - answer.at < MOVES[answer.is]) || inSky(sky, now)))

const goesOn = (run: Run, now: number) => lasts(run, now) || goesBy(run, now)
const goesBy = ({ more, moved, part, shown, solids, lights, crowd, hall, gives, tint }: Run, now: number) =>
  more ||
  moving(gives, now) ||
  moving(tint, now) ||
  hall.goes(now) ||
  crowd.goes(now) ||
  moved ||
  part < 1 ||
  (shown.busy && !calm()) ||
  solids.any(now) ||
  lights.any(now) ||
  stirred(now)

/** In every frame: one that was drawn this long ago is another. */
const EACH = 5

/** How long after the last drawing the next is due. While the camera goes it draws what lives with it: not both do. */
function eachFor(run: Run, now: number): number {
  if (goesOn(run, now)) return EACH
  if (now - run.looked < LIVES.looked) return LIVES.looked
  // What only stirs is slow: twenty times a second there is nothing of it to be seen between one and the next.
  return run.hall.speaks() || at(valueAt(run.air, now), 0) === 0 ? run.finish.each : Math.max(run.finish.each, AIR.each)
}

function wake(run: Run) {
  if (run.frame !== 0 || run.covered) return
  const step = () => {
    const before = performance.now()
    // The camera has drawn this frame already; and what only lives is drawn less often.
    const each = eachFor(run, before)
    run.often = each === EACH
    if (before - run.drawn > each) drawIt(run)
    const now = performance.now()
    run.frame = !run.covered && (goesOn(run, now) || lives(run, now)) ? requestAnimationFrame(step) : 0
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

/** Sets her on a way round what is written between where she is seen and where she goes; how she was bent till now fades. */
function setOut(run: Run, was: Lamp | null, words: readonly Words[]) {
  const now = performance.now()
  const is = momentOf(run, now)
  const from = is && straightAt(is)
  const to = goal(run, now)
  if (!is || !was || !from || !to || calm()) {
    run.way = null
    return
  }
  const page = { left: 0, top: 0, right: is.view.w, bottom: is.view.h }
  run.way = wayFrom(from, to, Math.max(was.r, to.r), words, page)
  run.lights.set('bent', { from: [was.x - from.x, was.y - from.y], to: [0, 0], began: now, ms: TIMES.travel })
}

/** Where she comes to rest. */
function goal(run: Run, now: number): Lamp | null {
  const m = momentOf(run, now)
  const { light } = run.shown
  if (!m || !light) return run.lamp
  const over = onStage(m.look, m.view, light, light.z)
  return { x: over.x + light.dx, y: over.y + light.dy, r: 13 + 6 * Math.min(1, m.look.k) }
}

const sameLight = (a: LightOver | null, b: LightOver | null) =>
  a === b || (a !== null && b !== null && a.x === b.x && a.y === b.y && a.z === b.z && a.dx === b.dx && a.dy === b.dy)

/** How high the wave goes that a piece sends out as it becomes something else; and past how many it is the whole map's. */
const TOLD = { high: 22, most: 3 }

/** A task that starts, waits or is done is told where it lies: its colour changes, and a wave goes out from it. */
function tell(was: readonly Solid[], next: readonly Solid[]) {
  const before = new Map(was.map((s) => [s.id, s]))
  const other = next.filter((s) => {
    const old = before.get(s.id)
    return old && [0, 1, 2].some((i) => at(old.to, AT.top + i) !== at(s.to, AT.top + i))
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
  const take = () => {
    follow(next, lights, now)
    run.shown = next
  }
  const m = momentOf(run, now)
  const was = m && at(lights.value('there', now), 0) > 0 ? orbAt(m) : null
  const elsewhere = !sameLight(next.light, shown.light)
  if ((next.light === null) === (shown.light === null)) take()
  else sendHer(run, take)
  if (elsewhere) setOut(run, was, next.words?.() ?? [])
  run.moved = true
  run.met = now
  wake(run)
}

/** Drawn with the page's own move, not a frame after it: the words stay on their solids. */
function lookAt(run: Run, c: Camera, v: View, drifts: boolean) {
  run.often = !drifts
  if (v.w !== run.view?.w || v.h !== run.view.h) sizes(run, v)
  run.look = c
  run.view = v
  run.looked = performance.now()
  if (run.covered) return
  drawIt(run)
  if (run.more || run.part < 1 || lives(run, run.looked)) wake(run)
}

function lampTo(run: Run, to: Lamp | null, how: 'is' | 'goes' | 'stood') {
  const take = () => {
    run.lamp = to
  }
  if (how === 'stood') {
    take()
    run.lights.set('there', still([1]))
    run.lights.set('off', still([0, 0, 0]))
  } else if (how === 'goes' || (run.lamp === null) !== (to === null)) sendHer(run, take)
  else take()
  wake(run)
}

/** Told of every hand on the page, by whatever it comes. */
function onHand(met: () => void): () => void {
  const ways = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const
  for (const way of ways) window.addEventListener(way, met, { passive: true })
  return () => {
    for (const way of ways) window.removeEventListener(way, met)
  }
}

/** What of the room is only how it looks now: how much of it is paper, what is written in it, and what is pointed at. */
const marks3 = (
  run: Run,
): Pick<Scene, 'bares' | 'rings' | 'her' | 'works' | 'near' | 'sits' | 'writes' | 'points' | 'tints'> => ({
  bares: (to, how) => {
    run.hall.marks.bares(to, performance.now(), calm() ? 'is' : how)
    wake(run)
  },
  rings: () => {
    if (!calm()) run.hall.marks.rings(performance.now())
    wake(run)
  },
  her: (place) => {
    run.hall.marks.her(place)
    wake(run)
  },
  works: (on) => {
    run.hall.marks.works(on, performance.now(), calm())
    wake(run)
  },
  sits: (id) => run.hall.people.sits(id, performance.now()),
  near: (id) => {
    run.hall.people.near(id, performance.now(), calm())
    wake(run)
  },
  writes: (page, bar = 0) => {
    if (page) run.paint.writes(page, bar)
    run.hall.marks.writes(page !== null, performance.now(), calm())
    run.moved = true
    wake(run)
  },
  tints: (tint) => {
    run.tint = headFor(run.tint, tint, performance.now(), calm() ? 0 : TINTS_IN)
    wake(run)
  },
  points: (place) => {
    run.hall.marks.points(place, performance.now(), calm())
    wake(run)
  },
})

/** What the Studio's room is told (hall.ts). */
const inRoom3 = (
  run: Run,
): Pick<
  Scene,
  'furnish' | 'suns' | 'hall' | 'voices' | 'seats' | 'stirs' | 'covered' | 'tells' | 'room' | 'ray' | 'where' | 'swings'
> => ({
  furnish: (room) => run.paint.furnish(room),
  suns: (day) => {
    run.paint.suns(day)
    wake(run)
  },
  hall: (to) => {
    run.hall.be(to, performance.now(), calm())
    wake(run)
  },
  voices: (all) => {
    run.hall.hear(all, performance.now(), calm())
    wake(run)
  },
  seats: (all) => {
    run.hall.seat(all, performance.now(), calm())
    wake(run)
  },
  stirs: () => wake(run),
  covered: (is) => {
    run.covered = is
    if (!is) wake(run)
  },
  room: () => run.eye && { eye: run.eye, laid: run.shown.solids.length > 0 },
  ray: (px) => run.seen && rayIn(run.seen.hall.lie, run.seen.look, run.seen.view, px),
  where: (place) => run.seen && seeing(run.seen.hall, run.seen.look, run.seen.view)(place),
  swings: () => run.swings,
  tells: (whom) => {
    run.tell = whom
    wake(run)
  },
})

/** What the card has drawn is only there as it is drawn: it is drawn again, and copied. */
function pictureOf(run: Run, canvas: HTMLCanvasElement): HTMLCanvasElement | null {
  if (run.covered || canvas.width === 0 || !run.look) return null
  // Where the page has her own orb, that goes with it: in the picture she is the room's.
  const { lamp } = run
  if (lamp?.whole) run.lamp = { ...lamp, whole: false }
  drawIt(run)
  run.lamp = lamp
  const picture = document.createElement('canvas')
  Object.assign(picture, { width: canvas.width, height: canvas.height })
  picture.getContext('2d')?.drawImage(canvas, 0, 0)
  return picture
}

/** Nothing of it is there yet. */
const runOf = (paint: Painter): Run => ({
  paint,
  solids: goings(),
  lights: goings(),
  shown: { solids: [], arcs: [], light: null, busy: false, named: false },
  crowd: crowdOn(),
  hall: hallOn(),
  leaves: [],
  lamp: null,
  look: null,
  view: null,
  way: null,
  frame: 0,
  covered: false,
  drawn: 0,
  looked: 0,
  met: performance.now(),
  sharp: SHARP,
  part: 1,
  tell: null,
  eye: null,
  seen: null,
  swings: false,
  often: true,
  night: 0,
  answer: null,
  sky: { falls: null, party: null },
  mind: new Mind(),
  finish: finishOf(levelNow(), false),
  gives: still([finishOf(levelNow(), false).gives]),
  air: still([0]),
  tint: still(NO_TINT),
  watch: WATCH,
  isTold: false,
  time: 0,
  moved: true,
  more: false,
})

/** Chosen otherwise, it is seen at once (app/graphics.ts). */
const asChosen = (run: Run) =>
  onGraphics(() => {
    run.moved = true
    // How it went was with another amount of it.
    Object.assign(run, { sharp: SHARP, watch: WATCH })
    wake(run)
  })

/** Null where it can't be drawn. */
export function sceneOn(canvas: HTMLCanvasElement, palette: Palette): Scene | null {
  const paint = painter(canvas, palette)
  if (!paint) return null
  const run = runOf(paint)
  const quiet = onStrike(() => wake(run))
  const other = asChosen(run)
  const alone = onHand(() => {
    run.met = performance.now()
    if (lives(run, run.met)) wake(run)
  })
  return {
    look: (c, v, drifts = false) => lookAt(run, c, v, drifts),
    show: (next) => showIt(run, next),
    lamp: (to, how) => lampTo(run, to, how),
    people: (all) => {
      run.crowd.seat(all, performance.now(), calm())
      wake(run)
    },
    heard: () => wake(run),
    still: () => pictureOf(run, canvas),
    night: (to) => {
      run.night = to
      wake(run)
    },
    answers: (is) => {
      run.answer = is && { is, at: performance.now() }
      wake(run)
    },
    feels: (feeling, runs, pale) => {
      run.mind.feels(feeling, runs, calm())
      run.mind.wants.pale = pale
      wake(run)
    },
    seesSky: () => paint.seesSky(),
    falls: () => {
      // Somewhere over the windows (sky.ts), and never twice from the same place.
      run.sky.falls = { at: performance.now(), round: -2.5 + Math.random() * 0.24, up: 0.16 + Math.random() * 0.05 }
      wake(run)
    },
    parties: (on) => {
      if (on === (run.sky.party !== null)) return
      run.sky.party = on ? (run.sky.party ?? performance.now()) : null
      wake(run)
    },
    dyes: (next) => {
      paint.dyes(next)
      wake(run)
    },
    ...inRoom3(run),
    ...marks3(run),
    stop: () => {
      quiet()
      other()
      alone()
      cancelAnimationFrame(run.frame)
      paint.release()
    },
  }
}
