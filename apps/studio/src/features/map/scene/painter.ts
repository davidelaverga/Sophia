// Draws one look at the model (docs/plans/project-map.md): the room, the shadows and outlines on its floor, what stands
// there, and Sophia's light over it all. Everything it draws is given; what moves, and when to draw again, is scene.ts's, and how light gets about is light.ts's.
import { graphicsNow } from '../../../app/graphics.ts'
import type { Finish } from './finish.ts'
import type { Camera, View } from '../camera.ts'
import { middle, planeOf } from '../camera.ts'
import { copies, program, type Program } from './gl.ts'
import { HALL_FRAGMENT, HALL_VERTEX, SEAT_FRAGMENT, SEAT_VERTEX, SHELL_FRAGMENT, SHELL_VERTEX } from './hall-shader.ts'
import { hallPainter } from './hall-painter.ts'
import type { HallShown } from './hall.ts'
import { lightAt, type Hour } from './hour.ts'
import { lightOn, type Fineness, type Lit } from './light.ts'
import { block, FINE, SQUARE, strip, THIN } from './mesh.ts'
import * as shaders from './shaders.ts'
import type { Colour, Palette } from './solids.ts'
import type { Drawn } from '../../light/her/orb.ts'
import { eyeIn } from '../set/lie.ts'
import type { Day3, Solid3 } from '../set/solid.ts'
import { drawSky, SKY_FRAGMENT, SKY_VERTEX, type Heavens } from './sky.ts'
import { targetOn, type Target } from './target.ts'

export interface Frame {
  look: Camera
  view: View
  /** Seconds, for what flows. */
  time: number
  /** How far the room has darkened around Sophia's light, 0…1. */
  dusk: number
  /** What stands there, as SOLID_FOURS vectors each. */
  pieces: readonly number[]
  /** And the sheets of the reports, the same way. */
  sheets: readonly number[]
  /** Shadows on the floor and outlines there, as FLOOR_FOURS vectors each. */
  under: readonly number[]
  /** The model as light meets it. */
  lit: Lit
  arcs: readonly number[]
  flow: number
  /** How much the threads over the model are there: 0 not at all. */
  threads: number
  /** Sophia's light as it is seen: where, how large, and how much of it is there. */
  orb: Place3 & { round: number; there: number }
  /** Who is in the room: where each is, how large, how much of them is there, and how much their voice lights. */
  people: readonly (Place3 & { round: number; there: number; voice: number })[]
  /** And as it lights: from where, how strongly, and how far it reaches. */
  her: Place3 & { gives: number; reach: number }
  /** How clearly the window falls on what is in the room, 0…1. */
  panes: number
  /** Her orb is the page's own now, over where this one was: it isn't drawn. */
  paged: boolean
  /** How much its table gives back, 0…2 (finish.ts): from her light outwards, as that changes. */
  gives: number
  /** How much the room's leaves stir, and the light of its window, 0…1. */
  airs: readonly [number, number]
  /** What a shared screen lights it in: red, green, blue, and how much of a colour that is. */
  tint: readonly number[]
  /** The Studio's room (hall.ts); null everywhere else. */
  hall: HallShown | null
  /** How far it is into the night, 0…1; and what is in its sky. */
  night: number
  heavens: Heavens
  /** How she is, as she is drawn; and what her light is by that. */
  mind: Drawn
  hers: Colour
}

interface Place3 {
  x: number
  y: number
  z: number
}

export const SOLID_FOURS = 7
export const FLOOR_FOURS = 3
export const ARC_FOURS = 2

/** Farther than any window goes. */
const EVERYWHERE = 1e6

type Gl = WebGL2RenderingContext

function shared({ gl, f, px, on }: Drawing, p: Program) {
  const { look, view, her } = f
  const plane = planeOf(look, view)
  const mid = middle(view)
  p.use()
  gl.uniform2f(p.at('u_size'), view.w, view.h)
  gl.uniform2f(p.at('u_mid'), mid.x, mid.y)
  gl.uniform2f(p.at('u_look'), look.x, look.y)
  gl.uniform1f(p.at('u_k'), look.k)
  gl.uniformMatrix2fv(p.at('u_plane'), false, [plane.a, plane.b, plane.c, plane.d])
  gl.uniform1f(p.at('u_up'), plane.lift)
  gl.uniform3f(p.at('u_eye'), ...plane.toEye)
  gl.uniform1f(p.at('u_lens'), look.k / plane.far)
  gl.uniform1f(p.at('u_px'), px)
  gl.uniform1f(p.at('u_dusk'), f.dusk)
  gl.uniform1f(p.at('u_time'), f.time)
  gl.uniform4f(p.at('u_her'), her.x, her.y, her.z, her.gives)
  gl.uniform1f(p.at('u_reach'), her.reach)
  gl.uniform3f(p.at('u_sun'), ...on.sun)
  gl.uniform1f(p.at('u_dark'), f.night)
  gl.uniform3f(p.at('u_herself'), ...f.hers)
  gl.uniform1f(p.at('u_panes'), f.panes)
  gl.uniform2f(p.at('u_sight'), view.sight?.from ?? -EVERYWHERE, view.sight?.to ?? EVERYWHERE)
}

function parts(gl: Gl) {
  // The hour the map was opened at: the light doesn't move while it is looked at, but for the night that comes or goes.
  const hour = lightAt(0)
  const square = copies(gl, { points: SQUARE, sizes: [2] }, 1)
  const [hall, seat] = [program(gl, HALL_VERTEX, HALL_FRAGMENT), program(gl, SEAT_VERTEX, SEAT_FRAGMENT)]
  return {
    hall,
    seat,
    shell: program(gl, SHELL_VERTEX, SHELL_FRAGMENT),
    sky: program(gl, SKY_VERTEX, SKY_FRAGMENT),
    set: hallPainter(gl, hall, seat, square),
    sun: hour.sun,
    /** Whether the windows were before the eye as it was last drawn. */
    sees: { sky: false },
    light: lightOn(gl, hour),
    room: program(gl, shaders.ROOM_VERTEX, shaders.ROOM_FRAGMENT),
    solid: program(gl, shaders.SOLID_VERTEX, shaders.SOLID_FRAGMENT),
    floor: program(gl, shaders.FLOOR_VERTEX, shaders.FLOOR_FRAGMENT),
    arc: program(gl, shaders.ARC_VERTEX, shaders.ARC_FRAGMENT),
    orb: program(gl, shaders.ORB_VERTEX, shaders.ORB_FRAGMENT),
    person: program(gl, shaders.ORB_VERTEX, shaders.PERSON_FRAGMENT),
    square,
    solids: copies(gl, { ...block(FINE), sizes: [4, 4] }, SOLID_FOURS),
    sheets: copies(gl, { ...block(THIN), sizes: [4, 4] }, SOLID_FOURS),
    floors: copies(gl, { points: SQUARE, sizes: [2] }, FLOOR_FOURS),
    arcs: copies(gl, { points: strip(), sizes: [2] }, ARC_FOURS),
  }
}

type Parts = ReturnType<typeof parts>

interface Drawing {
  gl: Gl
  on: Parts
  f: Frame
  /** The canvas's own pixels in one of the page's. */
  px: number
  palette: Palette
  hour: Hour
}

const colour = (gl: Gl, p: Program, name: string, c: Colour) => gl.uniform3f(p.at(name), c[0], c[1], c[2])

/** A program that shows what the light is on. */
function inLight(d: Drawing, p: Program) {
  const { gl, on, palette, hour } = d
  shared(d, p)
  on.light.lend(p)
  colour(gl, p, 'u_window', hour.window)
  colour(gl, p, 'u_sky', hour.sky)
  gl.uniform1f(p.at('u_lamps'), hour.lamps)
  colour(gl, p, 'u_sophia', palette.sophia)
  colour(gl, p, 'u_you', palette.you)
}

const mixed = (a: Colour, b: Colour, u: number): Colour => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
  a[2] + (b[2] - a[2]) * u,
]

/** The room at this hour: the day's colours, or the evening's, or between them. */
function drawRoom(d: Drawing) {
  const { gl, on, f, palette, hour } = d
  shared(d, on.room)
  const { day, night, dark } = palette.room
  for (const part of ['high', 'low', 'floor', 'sunlit'] as const)
    colour(gl, on.room, `u_${part}`, mixed(mixed(day[part], night[part], hour.evening), dark[part], f.night))
  colour(gl, on.room, 'u_shade', palette.shade)
  colour(gl, on.room, 'u_sophia', palette.sophia)
  on.square([0, 0, 0, 0])
}

/** What is seen through the windows of the room, and over its walls. */
const OUTSIDE: Record<'day' | 'night' | 'dark', Colour> = {
  day: [0.9, 0.93, 0.98],
  night: [0.32, 0.33, 0.44],
  dark: [0.05, 0.055, 0.09],
}

/** The Studio's room, and once it is there nothing of the floor under it. */
function drawHall(d: Drawing, shown: HallShown) {
  const { gl, on, f, palette } = d
  const now = {
    shown,
    evening: d.hour.evening,
    dark: f.night,
    eye: eyeIn(shown.lie, f.look, f.view),
    gives: f.gives,
    airs: f.airs,
    tint: f.tint,
  }
  gl.enable(gl.DEPTH_TEST)
  if (shown.rooms) {
    shared(d, on.shell)
    on.set.shells(on.shell, now)
  }
  shared(d, on.hall)
  colour(gl, on.hall, 'u_sophia', palette.sophia)
  colour(gl, on.hall, 'u_you', palette.you)
  on.set.room(now)
  shared(d, on.seat)
  on.set.seats(now)
  gl.disable(gl.DEPTH_TEST)
}

function drawSolids({ on, f }: Drawing) {
  on.solids(f.pieces)
  on.sheets(f.sheets)
}

/** What stands on the floor as the floor gives it back: only what is nearest of it, so first how near that is. */
function drawBack(d: Drawing) {
  const { gl, on } = d
  gl.enable(gl.DEPTH_TEST)
  inLight(d, on.solid)
  gl.uniform1f(on.solid.at('u_back'), 1)
  gl.colorMask(false, false, false, false)
  drawSolids(d)
  gl.colorMask(true, true, true, true)
  drawSolids(d)
  gl.clear(gl.DEPTH_BUFFER_BIT)
  gl.disable(gl.DEPTH_TEST)
}

/** The shadows and outlines on the floor, which is flat and needs no depth; then what stands on it, as much of it as is there. */
function drawPieces(d: Drawing, there: number) {
  const { gl, on, f, palette } = d
  if (there <= 0) return
  shared(d, on.floor)
  colour(gl, on.floor, 'u_shade', palette.shade)
  colour(gl, on.floor, 'u_line', palette.sophia)
  colour(gl, on.floor, 'u_warm', palette.you)
  // In the room what is on the table is behind who and what is before it.
  if (f.hall) {
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.POLYGON_OFFSET_FILL)
    gl.polygonOffset(-2, -4)
    // One shadow lies over another, and hides nothing of it.
    gl.depthMask(false)
  }
  if (there === 1) on.floors(f.under)
  gl.depthMask(true)
  gl.disable(gl.POLYGON_OFFSET_FILL)
  gl.enable(gl.DEPTH_TEST)
  inLight(d, on.solid)
  gl.uniform1f(on.solid.at('u_back'), 0)
  if (there < 1) {
    gl.blendColor(0, 0, 0, there)
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA)
  }
  drawSolids(d)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.disable(gl.DEPTH_TEST)
}

function drawHer(gl: Gl, p: Program, { one, look, from, was, is }: Drawn) {
  for (const [name, value] of Object.entries(one)) gl.uniform1f(p.at(`h_${name}`), value)
  gl.uniform2f(p.at('h_look'), ...look)
  gl.uniform3f(p.at('h_from'), ...from)
  gl.uniform3fv(p.at('h_was'), was)
  gl.uniform3fv(p.at('h_is'), is)
}

function drawLight(d: Drawing) {
  const { gl, on, f, palette } = d
  if (f.arcs.length > 0 && f.threads > 0) {
    shared(d, on.arc)
    colour(gl, on.arc, 'u_sophia', palette.sophia)
    gl.uniform1f(on.arc.at('u_flow'), f.flow)
    gl.uniform1f(on.arc.at('u_there'), f.threads)
    on.arcs(f.arcs)
  }
  if (f.orb.there <= 0) return
  shared(d, on.orb)
  gl.uniform3f(on.orb.at('u_orb'), f.orb.x, f.orb.y, f.orb.z)
  drawHer(gl, on.orb, f.mind)
  gl.uniform1f(on.orb.at('u_round'), f.orb.round)
  gl.uniform1f(on.orb.at('u_there'), f.orb.there)
  on.square([0, 0, 0, 0])
}

/** The people on this side of the table, before all that stands on it. */
function drawPeople(d: Drawing) {
  const { gl, on, f, palette } = d
  if (f.people.length === 0) return
  shared(d, on.person)
  colour(gl, on.person, 'u_you', palette.you)
  for (const { x, y, z, round, there, voice } of f.people) {
    gl.uniform3f(on.person.at('u_orb'), x, y, z)
    gl.uniform1f(on.person.at('u_round'), round)
    gl.uniform1f(on.person.at('u_there'), there)
    gl.uniform1f(on.person.at('u_voice'), voice)
    on.square([0, 0, 0, 0])
  }
}

/** The first few are timed, once all is compiled: at more than this, in milliseconds, it is a card to be spared. */
const TIMED = { from: 3, to: 7 }
const SLOW = 14
/** And at less than this it can take all there is (finish.ts). */
const QUICK = 3.5

/** How this card is at it, once that is known. The answer waits for what was drawn, so it is asked only of those. */
function timing(gl: Gl) {
  const took: number[] = []
  let n = 0
  let card: 'slow' | 'even' | 'quick' | null = null
  return {
    card: () => card,
    around: (draw: () => boolean): boolean => {
      n += 1
      const [began, asked] = [performance.now(), n > TIMED.from && n <= TIMED.to]
      const whole = draw()
      if (!asked) return whole
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
      took.push(performance.now() - began)
      if (n === TIMED.to) {
        const least = Math.min(...took)
        card = least > SLOW ? 'slow' : least < QUICK ? 'quick' : 'even'
      }
      return whole
    },
  }
}

export interface Painter {
  /** How this card was with the first few of them; null until that is known. */
  card: () => 'slow' | 'even' | 'quick' | null
  /** With so many dots for one of the page's; what of it is drawn; and whether it is at rest, or has to be quick. */
  size: (view: View, px: number, finish: Finish, rests: boolean) => void
  /** Draws it, and says whether the light on it is still being worked out. */
  draw: (f: Frame) => boolean
  /** The room's shape and pictures, once they are read. */
  furnish: (room: Solid3) => void
  /** The day in it with the sun where it is by now. */
  suns: (day: Day3) => void
  /** What is written on the room's board; it is read from under the app's bar on. */
  writes: (page: HTMLCanvasElement, bar: number) => void
  /** Whether the sky is seen through the windows. */
  seesSky: () => boolean
  /** In these colours from now on. */
  dyes: (palette: Palette) => void
  /** Gives the context back: the model is never drawn again. */
  release: () => void
}

/** The floor every section has is seen by it, or through it. */
const overFloor = ({ there, open, rooms }: HallShown) => there < 1 || open > 0 || rooms !== null

/** All of it, on what it is shown from; false when the card can't show it so. */
function paint(d: Drawing, target: Target | null): boolean {
  const { hall } = d.f
  d.on.sees.sky = false
  if (!hall || overFloor(hall)) drawRoom(d)
  else d.on.sees.sky = drawSky(d.gl, d.on.sky, d.on.square, { ...d.f, hall, evening: d.hour.evening })
  if (hall) drawHall(d, hall)
  else drawBack(d)
  if (hall?.swings) d.gl.clear(d.gl.DEPTH_BUFFER_BIT)
  drawPieces(d, hall?.pieces ?? 1)
  drawPeople(d)
  if (!d.f.paged) drawLight(d)
  return target?.show() ?? true
}

/** What is there now is wiped, on what is drawn on. */
function begin(gl: Gl, { width, height }: HTMLCanvasElement, behind: Colour | null) {
  gl.viewport(0, 0, width, height)
  if (behind) gl.clearColor(...behind, 1)
  else gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.depthFunc(gl.LEQUAL)
  gl.disable(gl.DEPTH_TEST)
}

/** Null where the room can't be drawn: the map then shows its flat plan (map.css). */
export function painter(canvas: HTMLCanvasElement, palette: Palette): Painter | null {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    // Where a device has two cards, the strong one only for whoever asked for all of it.
    powerPreference: graphicsNow() === 'high' ? 'high-performance' : 'low-power',
  })
  if (!gl) return null
  const release = () => gl.getExtension('WEBGL_lose_context')?.loseContext()
  let on: Parts
  let target = targetOn(gl)
  try {
    on = parts(gl)
  } catch (err: unknown) {
    console.warn('The room can’t be drawn here: every section keeps its own ground.', err)
    release()
    return null
  }
  let [px, colours] = [1, palette]
  let light: Fineness | null = null
  const timed = timing(gl)
  return {
    card: timed.card,
    size: (view, ratio, finish, rests) => {
      const [w, h] = [view.w, view.h].map((n) => Math.max(1, Math.round(n * ratio))) as [number, number] // oxlint-disable-line typescript/no-unsafe-type-assertion
      px = ratio
      light = finish.light
      target?.size(w, h, finish.fine && rests)
      // Given a size again a canvas is wiped: only another one is given.
      if (canvas.width === w && canvas.height === h) return
      canvas.width = w
      canvas.height = h
    },
    draw: (f) => {
      if (gl.isContextLost()) return false
      const more = f.lit.pieces.length > 0 && light !== null && on.light.follow(f.lit, light)
      target?.open()
      const hour = lightAt(f.night)
      const through = mixed(mixed(OUTSIDE.day, OUTSIDE.night, hour.evening), OUTSIDE.dark, f.night)
      begin(gl, canvas, f.hall?.there === 1 && !f.hall.rooms ? through : null)
      const whole = timed.around(() => paint({ gl, on, f, px, palette: colours, hour }, target))
      // A card that can't show it so is drawn on as it is, from the next look on.
      if (!whole) target = null
      return more || !whole
    },
    furnish: (room) => on.set.furnish(room),
    suns: (day) => on.set.suns(day),
    writes: (page, bar) => on.set.writes(page, bar),
    seesSky: () => on.sees.sky,
    dyes: (next) => (colours = next),
    release,
  }
}
