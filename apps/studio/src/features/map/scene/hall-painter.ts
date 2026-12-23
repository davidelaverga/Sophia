// Draws the Studio's set over the room (docs/plans/studio-room.md): four pictures once read, and one square.
import type { Which } from '../set/place.ts'
import type { Part, Plates } from '../set/plates.ts'
import type { Program } from './gl.ts'
import { TABLE_AT, VOICES, type HallShown } from './hall.ts'

type Gl = WebGL2RenderingContext
const PARTS: readonly Part[] = ['day', 'night', 'hers', 'forms']
/** After the light's own (light.ts). */
const FIRST = 8

function textureOf(gl: Gl, from: ImageBitmap): WebGLTexture {
  const made = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0 + FIRST)
  gl.bindTexture(gl.TEXTURE_2D, made)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, from)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return made
}

/** How much of the day comes in at this hour, and of the lamps: by the end of it only the lamps are left. */
const HOURS = { noon: 0.86, dusk: 0.05, lamps: 1.5 }
/** How far the eye leans with the person's, in parts of the picture. */
const LEANS = { x: 0.011, y: 0.007 }

export interface HallNow {
  shown: HallShown
  evening: number
  lean: { x: number; y: number }
}

export function hallPainter(gl: Gl, p: Program, square: (given: readonly number[]) => void) {
  const kept = new Map<Which, { from: Plates; made: readonly WebGLTexture[] }>()
  return {
    furnish: (which: Which, from: Plates) => {
      if (kept.get(which)?.from !== from)
        kept.set(which, { from, made: PARTS.map((part) => textureOf(gl, from[part])) })
    },
    /** The program is in use, and knows the window and Sophia's colours. */
    draw: ({ shown, evening, lean }: HallNow) => {
      const made = kept.get(shown.which)?.made
      if (!made) return
      made.forEach((texture, i) => {
        gl.activeTexture(gl.TEXTURE0 + FIRST + i)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.uniform1i(p.at(`u_${PARTS[i] ?? ''}`), FIRST + i)
      })
      const { box, eye, near, there, soft, hers, voices } = shown
      gl.uniform4f(p.at('u_box'), ...box)
      gl.uniform2f(p.at('u_lean'), -lean.x * LEANS.x, -lean.y * LEANS.y)
      gl.uniform1f(p.at('u_near'), near)
      gl.uniform1f(p.at('u_soft'), soft)
      const day = HOURS.noon + (HOURS.dusk - HOURS.noon) * evening
      gl.uniform4f(p.at('u_gives'), day, HOURS.lamps * evening, hers, there)
      gl.uniform3f(p.at('u_from'), eye.y, eye.z, eye.down)
      gl.uniform2f(p.at('u_sees'), eye.half, eye.across)
      gl.uniform1f(p.at('u_table'), TABLE_AT)
      gl.uniform4fv(p.at('u_voices'), [...voices, ...Array<number>(VOICES * 4 - voices.length).fill(0)])
      square([0, 0, 0, 0])
    },
  }
}
