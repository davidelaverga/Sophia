// Draws the room and who sits in it (docs/plans/studio-room.md): its shape once with its four pictures, by the map's camera,
// and each person as a picture of them on their seat, from the farthest to the nearest. What is before what is the card's to
// say, so the table and a chair hide of someone what they would.
import { matrixOf, type Lie } from '../set/lie.ts'
import { HERS, TABLE, type Place3 } from '../set/place.ts'
import type { Part, Solid3 } from '../set/solid.ts'
import type { Program } from './gl.ts'
import { VOICES, type HallShown, type Seated3 } from './hall.ts'

type Gl = WebGL2RenderingContext
const PARTS: readonly Part[] = ['made', 'day', 'night', 'hers']
/** After the light's own (light.ts). */
const FIRST = 8

function pictureOn(gl: Gl, from: ImageBitmap): WebGLTexture {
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

/** Its points and faces on the card; and drawn. */
function shapeOn(gl: Gl, { points, faces, open }: Solid3): (whole: boolean) => void {
  const shape = gl.createVertexArray()
  gl.bindVertexArray(shape)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW)
  for (const [at, size, from] of [
    [0, 3, 0],
    [1, 2, 6],
  ] as const) {
    gl.enableVertexAttribArray(at)
    gl.vertexAttribPointer(at, size, gl.UNSIGNED_SHORT, true, 12, from)
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW)
  gl.bindVertexArray(null)
  return (whole) => {
    gl.bindVertexArray(shape)
    gl.drawElements(gl.TRIANGLES, whole ? faces.length : open, gl.UNSIGNED_SHORT, 0)
    gl.bindVertexArray(null)
  }
}

/** Everyone's picture on the card, given again only when it changed. */
function facesOn(gl: Gl) {
  const kept = new WeakMap<HTMLCanvasElement, { on: WebGLTexture; turn: number }>()
  return ({ from, is }: Seated3) => {
    const { turn } = is()
    const was = kept.get(from)
    const on = was?.on ?? gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + FIRST)
    gl.bindTexture(gl.TEXTURE_2D, on)
    if (was?.turn === turn) return
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    kept.set(from, { on, turn })
  }
}

/** How much of the day comes in at this hour: by the end of it only the lamps are left. They are turned up as it goes, and
 * more where one reads than where one talks: what is written there is read at any hour. */
const DAY = { noon: 0.93, dusk: 0.05 }
const LAMPS = { talks: 4.6, reads: 7.2 }

const far = (a: Place3, b: Place3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** Where its ceiling begins. */
const CEILING = 4.2

/** Before they come up onto their seat they are this far under it, in parts of their size. */
const DOWN = 0.7

export interface HallNow {
  shown: HallShown
  evening: number
  /** Where the eye is, in metres. */
  eye: Place3
}

export function hallPainter(gl: Gl, room: Program, seat: Program, square: (given: readonly number[]) => void) {
  let made: { from: Solid3; pictures: readonly WebGLTexture[]; draw: (whole: boolean) => void } | null = null
  const show = facesOn(gl)
  const lay = (p: Program, lie: Lie) => gl.uniformMatrix4fv(p.at('u_lay'), false, matrixOf(lie))
  return {
    furnish: (from: Solid3) => {
      if (made?.from === from) return
      made = { from, pictures: PARTS.map((part) => pictureOn(gl, from.pictures[part])), draw: shapeOn(gl, from) }
    },
    /** The program is in use, and knows the camera and Sophia's colours. */
    room: ({ shown, evening, eye }: HallNow) => {
      if (!made) return
      made.pictures.forEach((picture, i) => {
        gl.activeTexture(gl.TEXTURE0 + FIRST + i)
        gl.bindTexture(gl.TEXTURE_2D, picture)
        gl.uniform1i(room.at(`u_${PARTS[i] ?? ''}`), FIRST + i)
      })
      const { there, soft, hers, voices, reads } = shown
      lay(room, shown.lie)
      const day = DAY.noon + (DAY.dusk - DAY.noon) * evening
      const lamps = (LAMPS.talks + (LAMPS.reads - LAMPS.talks) * reads) * evening
      gl.uniform4f(room.at('u_gives'), day, lamps, hers, there)
      gl.uniform1f(room.at('u_soft'), soft)
      gl.uniform3f(room.at('u_eye3'), eye.x, eye.y, eye.z)
      gl.uniform3f(room.at('u_her3'), HERS.x, HERS.y, HERS.z)
      gl.uniform1f(room.at('u_table'), TABLE.z)
      gl.uniform4fv(room.at('u_voices'), [...voices, ...Array<number>(VOICES * 4 - voices.length).fill(0)])
      gl.uniform1f(room.at('u_open'), shown.open)
      // From over its walls, and with them down, it has no ceiling.
      made.draw(shown.open === 0 && eye.z < CEILING)
    },
    /** The same, for who sits there. */
    seats: ({ shown, eye }: HallNow) => {
      if (!made) return
      lay(seat, shown.lie)
      gl.uniform1i(seat.at('u_face'), FIRST)
      gl.uniform3f(seat.at('u_eye3'), eye.x, eye.y, eye.z)
      gl.depthMask(false)
      for (const who of shown.seats.toSorted((a, b) => far(b.at, eye) - far(a.at, eye))) {
        const { up, tall } = who.is()
        show(who)
        gl.uniform3f(seat.at('u_foot'), who.at.x, who.at.y, who.at.z)
        gl.uniform3f(
          seat.at('u_who'),
          who.size * (1 - tall * 0.6),
          who.size * (1 + tall),
          who.size * (up - (1 - who.there) * DOWN),
        )
        gl.uniform1f(seat.at('u_there'), shown.there * Math.min(1, who.there * 2.5))
        square([0, 0, 0, 0])
      }
      gl.depthMask(true)
    },
  }
}
