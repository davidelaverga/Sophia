// Draws one look at the model (docs/plans/project-map.md): the table, the bases with what the table gives back of them and
// their shadows, the places cut in them, what stands on each, and Sophia's light over it all. Everything it draws is given;
// what moves, and when to draw again, is scene.ts's, and how light gets about is light.ts's.
import type { Camera, View } from '../camera.ts'
import { middle, planeOf } from '../camera.ts'
import { copies, program, type Program } from './gl.ts'
import { hourNow } from './hour.ts'
import { lightOn, type Lit } from './light.ts'
import { block, SQUARE, strip } from './mesh.ts'
import * as shaders from './shaders.ts'
import type { Colour, Palette } from './solids.ts'

export interface Frame {
  look: Camera
  view: View
  /** Seconds, for what flows. */
  time: number
  /** How far the room has darkened around Sophia's light, 0…1. */
  dusk: number
  /** Solids as SOLID_FOURS vectors each: the bases, then what stands on them. */
  bases: readonly number[]
  pieces: readonly number[]
  /** Shadows on the table and outlines there, as FLOOR_FOURS vectors each; and places cut in the bases, as PLACE_FOURS. */
  under: readonly number[]
  places: readonly number[]
  /** The model as light meets it. */
  lit: Lit
  arcs: readonly number[]
  flow: number
  /** How much the threads over the model are there: 0 not at all. */
  threads: number
  /** Sophia's light as it is seen: where, how large, and how much of it is there. */
  orb: Place3 & { round: number; there: number }
  /** And as it lights: from where, how strongly, and how far it reaches. */
  her: Place3 & { gives: number; reach: number }
  /** How clearly the window falls on what is in the room, 0…1. */
  panes: number
  /** The middle of what stands there. */
  centre: { x: number; y: number }
}

interface Place3 {
  x: number
  y: number
  z: number
}

export const SOLID_FOURS = 7
export const FLOOR_FOURS = 3
export const PLACE_FOURS = 2
export const ARC_FOURS = 2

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
  gl.uniform2f(p.at('u_centre'), f.centre.x, f.centre.y)
  gl.uniform1f(p.at('u_panes'), f.panes)
}

function parts(gl: Gl) {
  const { points, order } = block()
  // The hour the map was opened at: the light doesn't move while it is looked at.
  const hour = hourNow()
  return {
    hour,
    light: lightOn(gl, hour),
    room: program(gl, shaders.ROOM_VERTEX, shaders.ROOM_FRAGMENT),
    solid: program(gl, shaders.SOLID_VERTEX, shaders.SOLID_FRAGMENT),
    floor: program(gl, shaders.FLOOR_VERTEX, shaders.FLOOR_FRAGMENT),
    place: program(gl, shaders.PLACE_VERTEX, shaders.PLACE_FRAGMENT),
    arc: program(gl, shaders.ARC_VERTEX, shaders.ARC_FRAGMENT),
    orb: program(gl, shaders.ORB_VERTEX, shaders.ORB_FRAGMENT),
    square: copies(gl, { points: SQUARE, sizes: [2] }, 1),
    solids: copies(gl, { points, sizes: [4, 4], order }, SOLID_FOURS),
    floors: copies(gl, { points: SQUARE, sizes: [2] }, FLOOR_FOURS),
    places: copies(gl, { points: SQUARE, sizes: [2] }, PLACE_FOURS),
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

/** The room, then the bases on its floor: nothing is behind a base, so what is on the floor needs no depth. */
function drawBases(d: Drawing) {
  const { gl, on, f, palette } = d
  gl.disable(gl.DEPTH_TEST)
  drawRoom(d)
  if (f.bases.length === 0 && f.under.length === 0) return
  inLight(d, on.solid)
  gl.uniform1f(on.solid.at('u_under'), 1)
  gl.enable(gl.CULL_FACE)
  gl.cullFace(gl.BACK)
  on.solids(f.bases)
  gl.disable(gl.CULL_FACE)
  shared(d, on.floor)
  colour(gl, on.floor, 'u_shade', palette.shade)
  colour(gl, on.floor, 'u_line', palette.sophia)
  colour(gl, on.floor, 'u_warm', palette.you)
  on.floors(f.under)
  gl.enable(gl.DEPTH_TEST)
  inLight(d, on.solid)
  gl.uniform1f(on.solid.at('u_under'), 0)
  on.solids(f.bases)
}

/** What is cut in the bases, then what stands on them. */
function drawPieces(d: Drawing) {
  const { gl, on, f, palette } = d
  gl.depthMask(false)
  inLight(d, on.place)
  colour(gl, on.place, 'u_clay', palette.stuffs.base.top)
  on.places(f.places)
  gl.depthMask(true)
  inLight(d, on.solid)
  gl.uniform1f(on.solid.at('u_under'), 0)
  on.solids(f.pieces)
}

function drawLight(d: Drawing) {
  const { gl, on, f, palette } = d
  gl.disable(gl.DEPTH_TEST)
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

export interface Painter {
  size: (view: View, px: number) => void
  /** Draws it, and says whether the light on it is still being worked out. */
  draw: (f: Frame) => boolean
  /** Gives the context back: the model is never drawn again. */
  release: () => void
}

/** Null where the room can't be drawn: the map then shows its flat plan (map.css). */
export function painter(canvas: HTMLCanvasElement, palette: Palette): Painter | null {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' })
  if (!gl) return null
  const release = () => gl.getExtension('WEBGL_lose_context')?.loseContext()
  let on: Parts
  try {
    on = parts(gl)
  } catch (err: unknown) {
    console.warn('The room can’t be drawn here: every section keeps its own ground.', err)
    release()
    return null
  }
  let px = 1
  return {
    size: (view, ratio) => {
      const [w, h] = [view.w, view.h].map((n) => Math.max(1, Math.round(n * ratio))) as [number, number] // oxlint-disable-line typescript/no-unsafe-type-assertion
      px = ratio
      // Given a size again a canvas is wiped: only another one is given.
      if (canvas.width === w && canvas.height === h) return
      canvas.width = w
      canvas.height = h
    },
    draw: (f) => {
      if (gl.isContextLost()) return false
      const more = f.lit.floors.length + f.lit.pieces.length > 0 && on.light.follow(f.lit)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.depthFunc(gl.LEQUAL)
      const d: Drawing = { gl, on, f, px, palette }
      drawBases(d)
      drawPieces(d)
      drawLight(d)
      return more
    },
    release,
  }
}
