// Draws one look at the model (docs/plans/project-map.md): the room, the shadows and outlines on its floor, what stands
// there, and Sophia's light over it all. Everything it draws is given; what moves, and when to draw again, is scene.ts's, and how light gets about is light.ts's.
import type { Camera, View } from '../camera.ts'
import { middle, planeOf } from '../camera.ts'
import { copies, program, type Program } from './gl.ts'
import { HALL_FRAGMENT } from './hall-shader.ts'
import { hallPainter } from './hall-painter.ts'
import type { HallShown } from './hall.ts'
import { hourNow } from './hour.ts'
import { lightOn, type Lit } from './light.ts'
import { block, FINE, SQUARE, strip, THIN } from './mesh.ts'
import * as shaders from './shaders.ts'
import type { Colour, Palette } from './solids.ts'
import type { Which } from '../set/place.ts'
import type { Plates } from '../set/plates.ts'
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
  /** The Studio's set, over the room (hall.ts); null everywhere else. */
  hall: HallShown | null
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
  gl.uniform3f(p.at('u_sun'), ...on.hour.sun)
  gl.uniform1f(p.at('u_panes'), f.panes)
  gl.uniform2f(p.at('u_sight'), view.sight?.from ?? -EVERYWHERE, view.sight?.to ?? EVERYWHERE)
}

function parts(gl: Gl) {
  // The hour the map was opened at: the light doesn't move while it is looked at.
  const hour = hourNow()
  const square = copies(gl, { points: SQUARE, sizes: [2] }, 1)
  const hall = program(gl, shaders.ROOM_VERTEX, HALL_FRAGMENT)
  return {
    hall,
    set: hallPainter(gl, hall, square),
    hour,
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
}

const colour = (gl: Gl, p: Program, name: string, c: Colour) => gl.uniform3f(p.at(name), c[0], c[1], c[2])

/** A program that shows what the light is on. */
function inLight(d: Drawing, p: Program) {
  const { gl, on, palette } = d
  shared(d, p)
  on.light.lend(p)
  colour(gl, p, 'u_window', on.hour.window)
  colour(gl, p, 'u_sky', on.hour.sky)
  gl.uniform1f(p.at('u_lamps'), on.hour.lamps)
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
  const { gl, on, palette } = d
  shared(d, on.room)
  const { day, night } = palette.room
  for (const part of ['high', 'low', 'floor', 'sunlit'] as const)
    colour(gl, on.room, `u_${part}`, mixed(day[part], night[part], on.hour.evening))
  colour(gl, on.room, 'u_shade', palette.shade)
  colour(gl, on.room, 'u_sophia', palette.sophia)
  on.square([0, 0, 0, 0])
}

/** The Studio's set over it: once it is there, all that is seen of the room. */
function drawHall(d: Drawing, shown: HallShown) {
  const { gl, on, f, palette } = d
  shared(d, on.hall)
  colour(gl, on.hall, 'u_sophia', palette.sophia)
  colour(gl, on.hall, 'u_you', palette.you)
  on.set.draw({ shown, evening: on.hour.evening, lean: f.look.lean ?? { x: 0, y: 0 } })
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

/** The shadows and outlines on the floor, which is flat and needs no depth; then what stands on it. */
function drawPieces(d: Drawing) {
  const { gl, on, f, palette } = d
  shared(d, on.floor)
  colour(gl, on.floor, 'u_shade', palette.shade)
  colour(gl, on.floor, 'u_line', palette.sophia)
  colour(gl, on.floor, 'u_warm', palette.you)
  on.floors(f.under)
  gl.enable(gl.DEPTH_TEST)
  inLight(d, on.solid)
  gl.uniform1f(on.solid.at('u_back'), 0)
  drawSolids(d)
  gl.disable(gl.DEPTH_TEST)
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
  colour(gl, on.orb, 'u_sophia', palette.sophia)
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

/** Only the Studio's set, whole: a picture has no edges to be drawn finely, and nothing behind it is seen. */
const onlySet = ({ hall, pieces, sheets, under, arcs, people }: Frame) =>
  hall?.there === 1 && [pieces, sheets, under, arcs, people].every((all) => all.length === 0)

/** The first few are timed, once all is compiled: at more than this, in milliseconds, it is a card to be spared. */
const TIMED = { from: 3, to: 7 }
const SLOW = 14

/** Whether this card is slow at it. The answer waits for what was drawn, so it is asked only of those. */
function timing(gl: Gl) {
  const took: number[] = []
  let [n, slow] = [0, false]
  return {
    slow: () => slow,
    around: (draw: () => boolean): boolean => {
      n += 1
      const [began, asked] = [performance.now(), n > TIMED.from && n <= TIMED.to]
      const whole = draw()
      if (!asked) return whole
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
      took.push(performance.now() - began)
      if (n === TIMED.to) slow = Math.min(...took) > SLOW
      return whole
    },
  }
}

export interface Painter {
  /** This card takes too long for all of it: fewer dots, and nothing moves for its own sake. */
  slow: () => boolean
  /** With so many dots for one of the page's; and as finely as it can be, or as quickly. */
  size: (view: View, px: number, fine: boolean) => void
  /** Draws it, and says whether the light on it is still being worked out. */
  draw: (f: Frame) => boolean
  /** The set's pictures, once they are read. */
  furnish: (which: Which, plates: Plates) => void
  /** Gives the context back: the model is never drawn again. */
  release: () => void
}

/** All of it, on what it is shown from; false when the card can't show it so. */
function paint(d: Drawing, target: Target | null): boolean {
  drawRoom(d)
  if (d.f.hall) drawHall(d, d.f.hall)
  drawBack(d)
  drawPieces(d)
  drawPeople(d)
  drawLight(d)
  return target?.show() ?? true
}

/** What is there now is wiped, on what is drawn on. */
function begin(gl: Gl, { width, height }: HTMLCanvasElement) {
  gl.viewport(0, 0, width, height)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.depthFunc(gl.LEQUAL)
  gl.disable(gl.DEPTH_TEST)
}

/** Null where the room can't be drawn: the map then shows its flat plan (map.css). */
export function painter(canvas: HTMLCanvasElement, palette: Palette): Painter | null {
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'low-power' })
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
  let px = 1
  const timed = timing(gl)
  return {
    slow: timed.slow,
    size: (view, ratio, fine) => {
      const [w, h] = [view.w, view.h].map((n) => Math.max(1, Math.round(n * ratio))) as [number, number] // oxlint-disable-line typescript/no-unsafe-type-assertion
      px = ratio
      target?.size(w, h, fine && !timed.slow())
      // Given a size again a canvas is wiped: only another one is given.
      if (canvas.width === w && canvas.height === h) return
      canvas.width = w
      canvas.height = h
    },
    draw: (f) => {
      if (gl.isContextLost()) return false
      const more = f.lit.pieces.length > 0 && on.light.follow(f.lit)
      const alone = onlySet(f)
      if (alone) gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      else target?.open()
      begin(gl, canvas)
      const d: Drawing = { gl, on, f, px, palette }
      const whole = timed.around(() => {
        if (!alone || !f.hall) return paint(d, target)
        // Her orb there is the page's own, over this one (world/lamp.ts): only its light on the room is drawn.
        drawHall(d, f.hall)
        return true
      })
      // A card that can't show it so is drawn on as it is, from the next look on.
      if (!whole) target = null
      return more || !whole
    },
    furnish: (which, plates) => on.set.furnish(which, plates),
    release,
  }
}
