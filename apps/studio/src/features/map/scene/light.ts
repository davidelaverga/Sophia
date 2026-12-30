// The light on the model, worked out on the graphics card and kept (docs/plans/project-map.md): the model as heights, then
// what every place on it can see, a few ways more each time it is drawn until there is nothing left to refine. While the
// model stands still it is a picture that is only looked at; when a piece moves the light follows it within a few frames.
import { copies, program, type Program } from './gl.ts'
import { FIELD_FRAGMENT, FIELD_VERTEX, GATHER_FRAGMENT, HERS_FRAGMENT, PICTURE_VERTEX } from './light-shaders.ts'
import type { Hour } from './hour.ts'
import { SQUARE } from './mesh.ts'

type Gl = WebGL2RenderingContext

/** A corner of the map and a size: what the picture covers. */
export type Region = readonly [number, number, number, number]

export interface Lit {
  region: Region
  /** What stands there as HEIGHT_FOURS vectors each: where, and (top, foot, corner, what it gives off). */
  pieces: readonly number[]
  /** The highest anything stands. */
  high: number
  /** Whether anything stands otherwise than when it was last drawn. */
  moved: boolean
  /** Sophia's light, while it is there. */
  hers: readonly [number, number, number] | null
}

export const HEIGHT_FOURS = 2

/** How much of it is worked out (finish.ts): how many places the picture has at most, how many times it is refined, and that while something moves only
 * every so many frames ask. On a slow card this is most of what a section with pieces on it costs. */
export interface Fineness {
  places: number
  turns: number
  each: number
}
/** How fine the places are at the finest, in the map's units. */
const FINEST = 1.5
/** The least a new answer counts. */
const LEAST = 0.055
/** When something moves, what was known goes back to this many answers, and the next few count this much: it is old. */
const KEPT = 5
const FRESH = 10
const NEW = 0.24
/** How much of each new answer about Sophia's light is taken: it moves, so what is known of it is soon old. */
const HERS = 0.34

interface Pictures {
  field: WebGLTexture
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

function onto(gl: Gl, picture: WebGLTexture): WebGLFramebuffer {
  const made = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, made)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0)
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
    throw new Error('No light on the model here')
  return made
}

function picturesOf(gl: Gl, w: number, h: number): Pictures {
  const field = texture(gl, w, h, { half: true, smooth: false })
  const tops = texture(gl, w, h, { half: true, smooth: true })
  const hers = texture(gl, Math.ceil(w / 2), Math.ceil(h / 2), { half: false, smooth: true })
  const [onField, onLight, onHers] = [onto(gl, field), onto(gl, tops), onto(gl, hers)]
  return { field, tops, hers, w, h, onField, onLight, onHers }
}

function drop(gl: Gl, p: Pictures) {
  for (const t of [p.field, p.tops, p.hers]) gl.deleteTexture(t)
  for (const f of [p.onField, p.onLight, p.onHers]) gl.deleteFramebuffer(f)
}

const sizeOf = ([, , w, h]: Region, places: number) => {
  const unit = Math.max(FINEST, Math.sqrt((w * h) / places))
  return { w: Math.ceil(w / unit), h: Math.ceil(h / unit) }
}

export interface Light {
  /** Brings the light up to date, and says whether there is more of it to work out. */
  follow: (lit: Lit, fineness: Fineness) => boolean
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

/** The model as heights. */
function shape({ gl, field, heights }: Tools, p: Pictures, lit: Lit) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, p.onField)
  gl.viewport(0, 0, p.w, p.h)
  gl.disable(gl.BLEND)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  field.use()
  gl.uniform4f(field.at('u_region'), ...lit.region)
  heights(lit.pieces)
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
function gallery(gl: Gl) {
  let made: Pictures | null = null
  let [region, had]: [Region | null, number] = [null, 0]
  return {
    now: () => made,
    region: () => region ?? ([0, 0, 1, 1] as const),
    /** Whether they are another part's than before. */
    turnTo: (next: Region, places: number): { pictures: Pictures; other: boolean } => {
      if (made && region && had === places && same(region, next)) return { pictures: made, other: false }
      region = next
      had = places
      const size = sizeOf(next, places)
      if (made?.w !== size.w || made.h !== size.h) {
        if (made) drop(gl, made)
        made = picturesOf(gl, size.w, size.h)
      }
      return { pictures: made, other: true }
    },
  }
}

function lend(gl: Gl, p: Program, made: Pictures | null, region: Region) {
  const lent = [
    ['u_tops', made?.tops],
    ['u_hers', made?.hers],
  ] as const
  lent.forEach(([name, picture], i) => {
    gl.activeTexture(gl.TEXTURE1 + i)
    gl.bindTexture(gl.TEXTURE_2D, picture ?? null)
    gl.uniform1i(p.at(name), 1 + i)
  })
  gl.uniform4f(p.at('u_region'), ...region)
}

/** Whether her light has still to be asked for: at rest it is worked out once, and is not asked again. */
function resting() {
  let at: readonly number[] = []
  let rests = 0
  return (hers: readonly number[], stirs: boolean): number => {
    rests = stirs || !same(at, hers) ? 0 : rests + 1
    at = hers
    return rests
  }
}

/** While something moves only every so many frames ask; and what moved while nothing was asked is seen the next time, at rest too. */
function skipping() {
  let skipped = 0
  return (moves: boolean, each: number): { skips: boolean; owed: boolean } => {
    const owed = skipped > 0
    skipped = moves ? (skipped + 1) % each : 0
    return { skips: skipped > 0, owed }
  }
}

function isAble(gl: Gl): void {
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float'))
    throw new Error('No light on the model here')
}

/** Throws where the graphics card can't keep light finer than a screen's: the map then shows its plan. */
export function lightOn(gl: Gl, { sun }: Hour): Light {
  isAble(gl)
  const kit = tools(gl)
  const { gather, reach } = kit
  const pictures = gallery(gl)
  let [turns, fresh, hersTurns] = [0, 0, 0]
  const rest = resting()
  const skip = skipping()

  const gathered = (p: Pictures, lit: Lit, most: number) => {
    if (turns >= most) return
    gl.bindFramebuffer(gl.FRAMEBUFFER, p.onLight)
    gl.viewport(0, 0, p.w, p.h)
    gather.use()
    ask(kit, gather, p, { lit, sun, turn: seed(), part: Math.max(fresh > 0 ? NEW : LEAST, 1 / (turns + 1)) })
    turns += 1
    fresh -= 1
  }
  const hers = (p: Pictures, lit: Lit, most: number) => {
    if (!lit.hers) {
      hersTurns = 0
      return
    }
    const rests = rest(lit.hers, lit.moved || hersTurns === 0)
    if (rests > most) return
    gl.bindFramebuffer(gl.FRAMEBUFFER, p.onHers)
    gl.viewport(0, 0, Math.ceil(p.w / 2), Math.ceil(p.h / 2))
    reach.use()
    gl.uniform3f(reach.at('u_at'), ...lit.hers)
    ask(kit, reach, p, {
      lit,
      sun,
      turn: hersTurns % 64,
      part: hersTurns === 0 ? 1 : Math.max(LEAST, HERS / (1 + rests * 0.2)),
    })
    hersTurns += 1
  }
  return {
    follow: (lit, { places, turns: most, each }) => {
      const { pictures: p, other } = pictures.turnTo(lit.region, places)
      const { skips, owed } = skip(lit.moved && !other && turns > 0, each)
      if (skips) return true
      const moved = lit.moved || owed
      gl.disable(gl.DEPTH_TEST)
      if (other) {
        turns = 0
        hersTurns = 0
      }
      if (moved || turns === 0) shape(kit, p, lit)
      if (moved) {
        turns = Math.min(turns, KEPT)
        fresh = FRESH
      }
      gathered(p, lit, most)
      hers(p, lit, most)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      return turns < most
    },
    lend: (p) => lend(gl, p, pictures.now(), pictures.region()),
  }
}

/** Which ways are asked next: never the same ones twice in a row, whatever moved. */
let asked = 0
const seed = () => {
  asked = (asked + 1) % 4096
  return asked
}
