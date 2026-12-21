// Draws one look at the model (docs/plans/project-map.md): the table and what the lamps throw on it, the bases with their
// shadows, what stands on each with its own, and Sophia's light over them. Everything it draws is given; what moves, and
// when to draw again, is scene.ts's.
import type { Camera, View } from '../camera.ts'
import { middle, planeOf } from '../camera.ts'
import { copies, program, type Program } from './gl.ts'
import { block, SQUARE, strip } from './mesh.ts'
import * as shaders from './shaders.ts'
import type { Colour, Palette } from './solids.ts'

export interface Lamp {
  x: number
  y: number
  z: number
  reach: number
  colour: Colour
  strength: number
}

export interface Frame {
  look: Camera
  view: View
  /** Seconds, for what flows. */
  time: number
  /** How far the room has darkened around Sophia's light, 0…1. */
  dusk: number
  lamps: readonly Lamp[]
  /** Solids as SOLID_FOURS vectors each: the bases, then what stands on them. */
  bases: readonly number[]
  pieces: readonly number[]
  /** Shadows and outlines as FLOOR_FOURS vectors each. */
  under: readonly number[]
  over: readonly number[]
  arcs: readonly number[]
  flow: number
  orb: { x: number; y: number; z: number; round: number; there: number } | null
}

export const SOLID_FOURS = 6
export const FLOOR_FOURS = 4
export const ARC_FOURS = 2
export const MOST_LAMPS = 12

type Gl = WebGL2RenderingContext

function shared(gl: Gl, p: Program, f: Frame, px: number) {
  const { look, view } = f
  const plane = planeOf(look.k, view)
  const mid = middle(view)
  p.use()
  gl.uniform2f(p.at('u_size'), view.w, view.h)
  gl.uniform2f(p.at('u_mid'), mid.x, mid.y)
  gl.uniform2f(p.at('u_look'), look.x, look.y)
  gl.uniform1f(p.at('u_k'), look.k)
  gl.uniformMatrix2fv(p.at('u_plane'), false, [plane.a, plane.b, plane.c, plane.d])
  gl.uniform1f(p.at('u_up'), plane.lift)
  gl.uniform1f(p.at('u_px'), px)
  gl.uniform1f(p.at('u_dusk'), f.dusk)
  gl.uniform1f(p.at('u_time'), f.time)
  const lamps = f.lamps.slice(0, MOST_LAMPS)
  gl.uniform1i(p.at('u_lamps'), lamps.length)
  if (lamps.length === 0) return
  gl.uniform4fv(
    p.at('u_lamp'),
    lamps.flatMap((l) => [l.x, l.y, l.z, l.reach]),
  )
  gl.uniform4fv(
    p.at('u_tint'),
    lamps.flatMap((l) => [...l.colour, l.strength]),
  )
}

/** The camera's ground turned back into the map's. */
function back(gl: Gl, p: Program, f: Frame) {
  const { a, b, c, d } = planeOf(f.look.k, f.view)
  const size = a * d - b * c
  gl.uniformMatrix2fv(p.at('u_back'), false, [d / size, -b / size, -c / size, a / size])
}

function parts(gl: Gl) {
  const { points, order } = block()
  return {
    table: program(gl, shaders.TABLE_VERTEX, shaders.TABLE_FRAGMENT),
    solid: program(gl, shaders.SOLID_VERTEX, shaders.SOLID_FRAGMENT),
    floor: program(gl, shaders.FLOOR_VERTEX, shaders.FLOOR_FRAGMENT),
    arc: program(gl, shaders.ARC_VERTEX, shaders.ARC_FRAGMENT),
    orb: program(gl, shaders.ORB_VERTEX, shaders.ORB_FRAGMENT),
    square: copies(gl, { points: SQUARE, sizes: [2] }, 1),
    solids: copies(gl, { points, sizes: [4, 4], order }, SOLID_FOURS),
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

/** The table, then the bases on it: nothing is behind a base, so what is on the table needs no depth. */
function drawBases(d: Drawing) {
  const { gl, on, f, px, palette } = d
  gl.disable(gl.DEPTH_TEST)
  shared(gl, on.table, f, px)
  back(gl, on.table, f)
  colour(gl, on.table, 'u_shade', palette.shade)
  colour(gl, on.table, 'u_line', palette.sophia)
  on.square([0, 0, 0, 0])
  drawFloor(d, f.under)
  gl.enable(gl.DEPTH_TEST)
  shared(gl, on.solid, f, px)
  on.solids(f.bases)
}

function drawFloor({ gl, on, f, px, palette }: Drawing, given: readonly number[]) {
  gl.depthMask(false)
  shared(gl, on.floor, f, px)
  colour(gl, on.floor, 'u_shade', palette.shade)
  colour(gl, on.floor, 'u_line', palette.sophia)
  on.floors(given)
  gl.depthMask(true)
}

function drawLight({ gl, on, f, px, palette }: Drawing) {
  gl.disable(gl.DEPTH_TEST)
  if (f.arcs.length > 0) {
    shared(gl, on.arc, f, px)
    colour(gl, on.arc, 'u_sophia', palette.sophia)
    gl.uniform1f(on.arc.at('u_flow'), f.flow)
    on.arcs(f.arcs)
  }
  if (!f.orb || f.orb.there <= 0) return
  shared(gl, on.orb, f, px)
  colour(gl, on.orb, 'u_sophia', palette.sophia)
  gl.uniform3f(on.orb.at('u_at'), f.orb.x, f.orb.y, f.orb.z)
  gl.uniform1f(on.orb.at('u_round'), f.orb.round)
  gl.uniform1f(on.orb.at('u_there'), f.orb.there)
  on.square([0, 0, 0, 0])
}

export interface Painter {
  size: (view: View, px: number) => void
  draw: (f: Frame) => void
  /** Gives the context back: the model is never drawn again. */
  release: () => void
}

/** Null where the model can't be drawn: the map then shows its flat plan (map.css). */
export function painter(canvas: HTMLCanvasElement, palette: Palette): Painter | null {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true })
  if (!gl) return null
  const release = () => gl.getExtension('WEBGL_lose_context')?.loseContext()
  let on: Parts
  try {
    on = parts(gl)
  } catch (err: unknown) {
    console.warn('The map’s model: WebGL unavailable, showing its plan.', err)
    release()
    return null
  }
  let px = 1
  return {
    size: (view, ratio) => {
      px = ratio
      canvas.width = Math.max(1, Math.round(view.w * px))
      canvas.height = Math.max(1, Math.round(view.h * px))
      gl.viewport(0, 0, canvas.width, canvas.height)
    },
    draw: (f) => {
      if (gl.isContextLost()) return
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.depthFunc(gl.LEQUAL)
      const d: Drawing = { gl, on, f, px, palette }
      drawBases(d)
      drawFloor(d, f.over)
      shared(gl, on.solid, f, px)
      on.solids(f.pieces)
      drawLight(d)
    },
    release,
  }
}
