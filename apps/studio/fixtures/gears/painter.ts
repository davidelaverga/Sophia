// Draws what is on the table as it is asked, once for every picture that wants it (figure.ts): one canvas that nobody sees has it, and each
// picture takes its own from there. So there are as many pictures of the two gears as one likes, and one thing that draws them.
import { program, type Program } from '../../src/features/map/scene/gl.ts'
import { DARK, FRAGMENT, GROUND, VERTEX } from './shader.ts'
import { board, disc, FLOATS, gear, plate, type Mesh } from './mesh.ts'
import type { Coat } from './finish.ts'
import { cutOf } from './shape.ts'

/** What it is made of, by the numbers its light is worked out with. */
export interface Made {
  colour: readonly [number, number, number]
  /** The dark of its grain. */
  deep: readonly [number, number, number]
  grain: number
  /** How much of it is wood, how it shines, how much light comes through it, and how much of it is only a drawing. */
  wood: number
  gloss: number
  clear: number
  flat: number
  /** The paint on it, and what it was painted before under that: each from its middle, up to there. */
  top: Coat
  under: Coat
}
export interface Solid {
  what: 'gear' | 'board' | 'peg' | 'dot' | 'mesh'
  teeth?: number
  /** Another shape than those, where it is a `mesh`. */
  mesh?: Mesh
  x: number
  y: number
  turn: number
  scale: number
  /** How high it is, and over what. */
  tall: number
  over: number
  there: number
  /** How much it is pointed at. */
  lit: number
  made: Made
}
/** From where it is looked at: how far from straight above, and how much of the table is seen across. */
export interface Eye {
  tilt: number
  wide: number
  x: number
  y: number
}
export interface Scene {
  eye: Eye
  solids: readonly Solid[]
  /** The page takes their shadow, so much of it. */
  shadow: number
}

type M4 = readonly number[]
const times = (a: M4, b: M4): M4 =>
  Array.from({ length: 16 }, (_, i) => {
    const [col, row] = [Math.floor(i / 4), i % 4]
    return [0, 1, 2, 3].reduce((n, k) => n + (a[k * 4 + row] ?? 0) * (b[col * 4 + k] ?? 0), 0)
  })
type V3 = readonly [number, number, number]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => {
  const far = Math.hypot(...a)
  return [a[0] / far, a[1] / far, a[2] / far]
}
function lookFrom(from: V3, to: V3, up: V3): M4 {
  const z = unit([from[0] - to[0], from[1] - to[1], from[2] - to[2]])
  const x = unit(cross(up, z))
  const y = cross(z, x)
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, from), -dot(y, from), -dot(z, from), 1]
}
/** As far away as makes what is near hardly larger than what is far. */
const FAR = 26
const eyeAt = ({ tilt, x, y }: Eye): V3 => [x, y - Math.sin(tilt) * FAR, Math.cos(tilt) * FAR]
export function seenFrom(eye: Eye, ratio: number): M4 {
  const [near, far, f] = [FAR - 12, FAR + 12, (2 * FAR) / eye.wide]
  const lens = [
    f,
    0,
    0,
    0,
    0,
    f * ratio,
    0,
    0,
    0,
    0,
    (far + near) / (near - far),
    -1,
    0,
    0,
    (2 * far * near) / (near - far),
    0,
  ]
  return times(lens, lookFrom(eyeAt(eye), [eye.x, eye.y, 0], [0, Math.cos(eye.tilt), Math.sin(eye.tilt)]))
}
/** Where that is in the picture, 0…1 from its left and its top. */
export function placeIn(see: M4, x: number, y: number, z: number): { x: number; y: number } {
  const on = (row: number) =>
    (see[row] ?? 0) * x + (see[4 + row] ?? 0) * y + (see[8 + row] ?? 0) * z + (see[12 + row] ?? 0)
  return { x: (on(0) / on(3) + 1) / 2, y: (1 - on(1) / on(3)) / 2 }
}

const KEY = unit([-0.52, 0.62, 0.78])
/** All of the table is in its light. */
const LIT: M4 = times(
  [1 / 7.5, 0, 0, 0, 0, 1 / 7.5, 0, 0, 0, 0, -1 / 14, 0, 0, 0, -1, 1],
  lookFrom([KEY[0] * 14, KEY[1] * 14, KEY[2] * 14], [0, 0, 0], [0, 1, 0]),
)
const DARKS = 1536

interface Shape {
  vao: WebGLVertexArrayObject
  many: number
}
function points(what: Solid['what'] | 'ground', teeth: number): Float32Array {
  if (what === 'gear') return gear(cutOf(teeth))
  if (what === 'board') return plate(board(8.9, 5.55, 0.42))
  if (what === 'ground') return plate(board(18, 14, 1))
  return plate(disc(what === 'peg' ? 0.24 : 0.09))
}
function shapes(gl: WebGL2RenderingContext) {
  const made = new Map<string, Shape>()
  return (what: Solid['what'] | 'ground', teeth = 0, mesh?: Mesh): Shape => {
    const key = mesh?.key ?? `${what}${String(teeth)}`
    const is = made.get(key)
    if (is) return is
    const [all, vao] = [mesh?.points() ?? points(what, teeth), gl.createVertexArray()]
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW)
    for (const [at, size, from] of [
      [0, 3, 0],
      [1, 1, 3],
      [2, 3, 4],
    ] as const) {
      gl.enableVertexAttribArray(at)
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, FLOATS * 4, from * 4)
    }
    const shape = { vao, many: all.length / FLOATS }
    made.set(key, shape)
    return shape
  }
}
function darkness(gl: WebGL2RenderingContext) {
  const [map, into] = [gl.createTexture(), gl.createFramebuffer()]
  gl.bindTexture(gl.TEXTURE_2D, map)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, DARKS, DARKS)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.bindFramebuffer(gl.FRAMEBUFFER, into)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0)
  gl.drawBuffers([gl.NONE])
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  return { map, into }
}

class Painter {
  readonly canvas = document.createElement('canvas')
  private readonly gl: WebGL2RenderingContext
  private readonly dark: ReturnType<typeof darkness>
  private readonly shape: ReturnType<typeof shapes>
  private readonly on: Readonly<Record<'dark' | 'solid' | 'ground', Program>>

  constructor(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement) {
    this.gl = gl
    this.canvas = canvas
    this.dark = darkness(gl)
    this.shape = shapes(gl)
    this.on = {
      dark: program(gl, VERTEX, DARK),
      solid: program(gl, VERTEX, FRAGMENT),
      ground: program(gl, VERTEX, GROUND),
    }
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  }

  /** The scene, so wide and so high, at the canvas's lower left. */
  draws({ eye, solids, shadow }: Scene, wide: number, tall: number): void {
    const { gl, canvas } = this
    if (canvas.width < wide || canvas.height < tall) {
      canvas.width = Math.max(canvas.width, wide)
      canvas.height = Math.max(canvas.height, tall)
    }
    const seen = solids.filter(({ there }) => there > 0.004)
    this.darkens(seen)
    gl.viewport(0, 0, wide, tall)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const see = seenFrom(eye, wide / tall)
    if (shadow > 0.004) this.shades(see, shadow, [wide, tall])
    const { solid } = this.on
    solid.use()
    this.sees(solid, see)
    gl.uniform3fv(solid.at('u_eye'), eyeAt(eye))
    gl.uniform3fv(solid.at('u_key'), KEY)
    for (const one of seen) this.puts(solid, one)
  }
  private darkens(seen: readonly Solid[]): void {
    const { gl, dark, on } = this
    gl.bindFramebuffer(gl.FRAMEBUFFER, dark.into)
    gl.viewport(0, 0, DARKS, DARKS)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    on.dark.use()
    gl.uniformMatrix4fv(on.dark.at('u_see'), false, LIT)
    gl.uniformMatrix4fv(on.dark.at('u_lit'), false, LIT)
    for (const one of seen) {
      gl.uniform1f(on.dark.at('u_there'), one.there)
      this.stands(on.dark, one)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }
  private shades(see: M4, much: number, size: readonly [number, number]): void {
    const { gl, on } = this
    on.ground.use()
    this.sees(on.ground, see)
    gl.uniform4f(on.ground.at('u_tint'), 0.17, 0.14, 0.32, 0.46)
    gl.uniform1f(on.ground.at('u_there'), much)
    gl.uniform2f(on.ground.at('u_size'), ...size)
    gl.uniform4f(on.ground.at('u_put'), 0, 0, 0, 1)
    gl.uniform2f(on.ground.at('u_tall'), 0, 0)
    this.draw(this.shape('ground'))
  }
  private sees(on: Program, see: M4): void {
    const { gl } = this
    gl.uniformMatrix4fv(on.at('u_see'), false, see)
    gl.uniformMatrix4fv(on.at('u_lit'), false, LIT)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.dark.map)
    gl.uniform1i(on.at('u_dark'), 0)
  }
  private stands(on: Program, one: Solid): void {
    const { gl } = this
    gl.uniform4f(on.at('u_put'), one.x, one.y, one.turn, one.scale)
    gl.uniform2f(on.at('u_tall'), one.tall, one.over)
    this.draw(this.shape(one.what, one.teeth, one.mesh))
  }
  private puts(on: Program, one: Solid): void {
    const { gl } = this
    const { colour, deep, grain, wood, gloss, clear, flat, top, under } = one.made
    gl.uniform3fv(on.at('u_colour'), colour)
    gl.uniform3fv(on.at('u_deep'), deep)
    gl.uniform1f(on.at('u_grain'), grain)
    gl.uniform4f(on.at('u_is'), wood, gloss, clear, flat)
    gl.uniform4f(on.at('u_top'), ...top.colour, top.upTo)
    gl.uniform4f(on.at('u_under'), ...under.colour, under.upTo)
    gl.uniform1f(on.at('u_up'), one.lit)
    gl.uniform1f(on.at('u_there'), one.there)
    this.stands(on, one)
  }
  private draw({ vao, many }: Shape): void {
    this.gl.bindVertexArray(vao)
    this.gl.drawArrays(this.gl.TRIANGLES, 0, many)
  }
}

let painter: Painter | null = null
/** The one there is; none where the page has nothing to draw it with. A context that was lost is begun again. */
export function painterNow(): Painter | null {
  if (painter) return painter
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true })
  if (!gl) return null
  canvas.addEventListener('webglcontextlost', () => (painter = null), { once: true })
  painter = new Painter(gl, canvas)
  return painter
}
export type { Painter }
