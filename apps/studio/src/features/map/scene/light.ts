// The light on the model, worked out on the graphics card and kept (docs/plans/project-map.md): the model as heights, then
// what every place on it can see, a few ways more each time it is drawn until there is nothing left to refine. While the
// model stands still it is a picture that is only looked at; when a piece moves the light follows it within a few frames.
// One picture holds the whole model; the goal the person is at has a finer one of its own, so its shadows are as sharp there
// as the solids that cast them.
import { copies, program, type Program } from './gl.ts'
import { FIELD_FRAGMENT, FIELD_VERTEX, GATHER_FRAGMENT, HERS_FRAGMENT, PICTURE_VERTEX } from './light-shaders.ts'
import type { Hour } from './hour.ts'
import { SQUARE } from './mesh.ts'

type Gl = WebGL2RenderingContext

/** A corner of the map and a size: what the picture covers. */
export type Region = readonly [number, number, number, number]

export interface Lit {
  region: Region
  /** The part looked at from near, once there is one. */
  near: Region | null
  /** Floors and pieces as HEIGHT_FOURS vectors each: where, and (top, foot, corner, what it gives off). */
  floors: readonly number[]
  pieces: readonly number[]
  /** The highest anything stands. */
  high: number
  /** Whether anything stands otherwise than when it was last drawn. */
  moved: boolean
  /** Sophia's light, while it is there. */
  hers: readonly [number, number, number] | null
}

export const HEIGHT_FOURS = 2

/** How many places a picture has, at most, and how fine they are at the finest, in the map's units: of it all, and of one goal. */
const PLACES = 900_000
const FINEST = { whole: 1.5, near: 0.62 }
/** After how many answers what is seen from near is taken for good: until then the other picture still shows through. */
const SURE = 14
/** How many times it is refined, and the least a new answer counts. */
const TURNS = 96
const LEAST = 0.055
/** When something moves, what was known goes back to this many answers, and the next few count this much: it is old. */
const KEPT = 5
const FRESH = 10
const NEW = 0.24
/** How much of each new answer about Sophia's light is taken: it moves, so what is known of it is soon old. */
const HERS = 0.34

interface Pictures {
  field: WebGLTexture
  floor: WebGLTexture
  tops: WebGLTexture
  hers: WebGLTexture
  onField: WebGLFramebuffer
  onLight: WebGLFramebuffer
  onHers: WebGLFramebuffer
  w: number
  h: number
}

function texture(gl: Gl, w: number, h: number, { half, smooth }: { half: boolean; smooth: boolean }): WebGLTexture {
  const made = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, made)
  gl.texStorage2D(gl.TEXTURE_2D, 1, half ? gl.RGBA16F : gl.RGBA8, w, h)
  for (const at of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
    gl.texParameteri(gl.TEXTURE_2D, at, smooth ? gl.LINEAR : gl.NEAREST)
  for (const at of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, at, gl.CLAMP_TO_EDGE)
  return made
}

function onto(gl: Gl, pictures: readonly WebGLTexture[]): WebGLFramebuffer {
  const made = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, made)
  pictures.forEach((p, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, p, 0))
  gl.drawBuffers(pictures.map((_, i) => gl.COLOR_ATTACHMENT0 + i))
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
    throw new Error('No light on the model here')
  return made
}

function picturesOf(gl: Gl, w: number, h: number): Pictures {
  const field = texture(gl, w, h, { half: true, smooth: false })
  const [floor, tops] = [
    texture(gl, w, h, { half: true, smooth: true }),
    texture(gl, w, h, { half: true, smooth: true }),
  ]
  const hers = texture(gl, Math.ceil(w / 2), Math.ceil(h / 2), { half: false, smooth: true })
  const made = { field, floor, tops, hers, w, h }
  return { ...made, onField: onto(gl, [field]), onLight: onto(gl, [floor, tops]), onHers: onto(gl, [hers]) }
}

function drop(gl: Gl, p: Pictures) {
  for (const t of [p.field, p.floor, p.tops, p.hers]) gl.deleteTexture(t)
  for (const f of [p.onField, p.onLight, p.onHers]) gl.deleteFramebuffer(f)
}

const sizeOf = ([, , w, h]: Region, finest: number) => {
  const unit = Math.max(finest, Math.sqrt((w * h) / PLACES))
  return { w: Math.ceil(w / unit), h: Math.ceil(h / unit) }
}

export interface Light {
  /** Brings the light up to date, and says whether there is more of it to work out. */
  follow: (lit: Lit) => boolean
  /** Lets a program look at it, by the names its shader has for them (shaders.ts). */
  lend: (p: Program) => void
}

const same = (a: readonly number[], b: readonly number[]) => a.every((n, i) => n === b[i])

function tools(gl: Gl) {
  return {
    gl,
    field: program(gl, FIELD_VERTEX, FIELD_FRAGMENT),
    gather: program(gl, PICTURE_VERTEX, GATHER_FRAGMENT),
    reach: program(gl, PICTURE_VERTEX, HERS_FRAGMENT),
    heights: copies(gl, { points: SQUARE, sizes: [2] }, HEIGHT_FOURS),
    all: copies(gl, { points: SQUARE, sizes: [2] }, 1),
  }
}

type Tools = ReturnType<typeof tools>

/** The model as heights: its floors in one channel, what stands on them in the others. */
function shape({ gl, field, heights }: Tools, p: Pictures, lit: Lit) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, p.onField)
  gl.viewport(0, 0, p.w, p.h)
  gl.disable(gl.BLEND)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  field.use()
  gl.uniform4f(field.at('u_region'), ...lit.region)
  gl.uniform1f(field.at('u_floor'), 1)
  gl.colorMask(false, false, true, false)
  heights(lit.floors)
  gl.uniform1f(field.at('u_floor'), 0)
  gl.colorMask(true, true, false, true)
  heights(lit.pieces)
  gl.colorMask(true, true, true, true)
}

interface Question {
  lit: Lit
  sun: Hour['sun']
  /** Which ways are asked, and how much of what is known the answer becomes. */
  turn: number
  part: number
}

/** Each answer is one more in the mean of the last there were, so nothing is left of how things stood before. */
function ask({ gl, all }: Tools, on: Program, p: Pictures, { lit, sun, turn, part }: Question) {
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, p.field)
  gl.uniform1i(on.at('u_field'), 0)
  gl.uniform4f(on.at('u_region'), ...lit.region)
  gl.uniform1f(on.at('u_high'), lit.high)
  gl.uniform1f(on.at('u_turn'), turn)
  gl.uniform3f(on.at('u_sun'), ...sun)
  gl.enable(gl.BLEND)
  gl.blendColor(0, 0, 0, part)
  gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA)
  all([0, 0, 0, 0])
}

/** The pictures for a part of the map, made again when it needs others. */
function gallery(gl: Gl, finest: number) {
  let made: Pictures | null = null
  let region: Region | null = null
  return {
    now: () => made,
    region: () => region ?? ([0, 0, 1, 1] as const),
    /** Whether they are another part's than before. */
    turnTo: (next: Region): { pictures: Pictures; other: boolean } => {
      if (made && region && same(region, next)) return { pictures: made, other: false }
      region = next
      const size = sizeOf(next, finest)
      if (made?.w !== size.w || made.h !== size.h) {
        if (made) drop(gl, made)
        made = picturesOf(gl, size.w, size.h)
      }
      return { pictures: made, other: true }
    },
  }
}

/** The light on one part of the model. */
function lightOf(kit: Tools, sun: Hour['sun'], finest: number) {
  const { gl, gather, reach } = kit
  const pictures = gallery(gl, finest)
  let turns = 0
  let fresh = 0
  let hersTurns = 0

  const gathered = (p: Pictures, lit: Lit) => {
    if (turns >= TURNS) return
    gl.bindFramebuffer(gl.FRAMEBUFFER, p.onLight)
    gl.viewport(0, 0, p.w, p.h)
    gather.use()
    ask(kit, gather, p, { lit, sun, turn: seed(), part: Math.max(fresh > 0 ? NEW : LEAST, 1 / (turns + 1)) })
    turns += 1
    fresh -= 1
  }
  const hers = (p: Pictures, lit: Lit) => {
    if (!lit.hers) {
      hersTurns = 0
      return
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, p.onHers)
    gl.viewport(0, 0, Math.ceil(p.w / 2), Math.ceil(p.h / 2))
    reach.use()
    gl.uniform3f(reach.at('u_at'), ...lit.hers)
    ask(kit, reach, p, { lit, sun, turn: hersTurns % 64, part: hersTurns === 0 ? 1 : HERS })
    hersTurns += 1
  }
  return {
    follow: (lit: Lit) => {
      const { pictures: p, other } = pictures.turnTo(lit.region)
      if (other) {
        turns = 0
        hersTurns = 0
      }
      if (lit.moved || turns === 0) shape(kit, p, lit)
      if (lit.moved) {
        turns = Math.min(turns, KEPT)
        fresh = FRESH
      }
      gathered(p, lit)
      hers(p, lit)
      return turns < TURNS
    },
    /** What is known of it, and how surely. */
    known: () => ({ made: pictures.now(), region: pictures.region(), sure: Math.min(1, turns / SURE) }),
  }
}

/** Throws where the graphics card can't keep light finer than a screen's: the map then shows its plan. */
export function lightOn(gl: Gl, { sun }: Hour): Light {
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float'))
    throw new Error('No light on the model here')
  const kit = tools(gl)
  const whole = lightOf(kit, sun, FINEST.whole)
  const near = lightOf(kit, sun, FINEST.near)
  let isNear = false
  return {
    follow: (lit) => {
      gl.disable(gl.DEPTH_TEST)
      isNear = lit.near !== null
      const more = [whole.follow(lit), lit.near !== null && near.follow({ ...lit, region: lit.near })]
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      return more.includes(true)
    },
    lend: (p) => {
      const [all, close] = [whole.known(), near.known()]
      const at = isNear ? close : all
      const lent = [all.made?.floor, all.made?.tops, all.made?.hers, at.made?.floor, at.made?.tops, at.made?.hers]
      const names = ['u_floors', 'u_tops', 'u_hers', 'u_nearFloors', 'u_nearTops', 'u_nearHers']
      names.forEach((name, i) => {
        gl.activeTexture(gl.TEXTURE1 + i)
        gl.bindTexture(gl.TEXTURE_2D, lent[i] ?? null)
        gl.uniform1i(p.at(name), 1 + i)
      })
      gl.uniform4f(p.at('u_region'), ...all.region)
      gl.uniform4f(p.at('u_near'), ...at.region)
      gl.uniform1f(p.at('u_sure'), isNear ? close.sure : 0)
    },
  }
}

/** Which ways are asked next: never the same ones twice in a row, whatever moved. */
let asked = 0
const seed = () => {
  asked = (asked + 1) % 4096
  return asked
}
