// Draws the room and who sits in it (docs/plans/studio-room.md): its shape once with its four pictures, by the map's camera,
// and each person as a picture of them on their seat, from the farthest to the nearest. What is before what is the card's to
// say, so the table and a chair hide of someone what they would.
import { tintOf, type Building, type Office, type Tint } from '../set/office.ts'
import { beside, matrixOf, type Lie } from '../set/lie.ts'
import { HERS, TABLE, type Place3 } from '../set/place.ts'
import type { Part, Solid3 } from '../set/solid.ts'
import type { Program } from './gl.ts'
import { VOICES, type HallShown, type Seated3 } from './hall.ts'
import { shellOn } from './shell.ts'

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

type Layer = 'building' | 'table' | 'chairs' | 'ceiling'
interface Made {
  pictures: readonly WebGLTexture[]
  draw: (part: Layer) => void
}

/** Its points and faces on the card; and each part of it drawn. */
function shapeOn(gl: Gl, { points, faces, ends }: Solid3): Made['draw'] {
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
  const [building, table, chairs, ceiling] = ends
  const parts: Record<Layer, readonly [number, number]> = {
    building: [0, building],
    table: [building, table],
    chairs: [table, chairs],
    ceiling: [chairs, ceiling],
  }
  return (part) => {
    const [from, to] = parts[part]
    gl.bindVertexArray(shape)
    gl.drawElements(gl.TRIANGLES, to - from, gl.UNSIGNED_SHORT, from * 2)
    gl.bindVertexArray(null)
  }
}

/** What is written on the board, on the card: given again when it is another. */
function pageOn(gl: Gl) {
  const on = gl.createTexture()
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic')
  let [given, page]: [HTMLCanvasElement | null, HTMLCanvasElement | null] = [null, null]
  let bar = 0
  return {
    writes: (next: HTMLCanvasElement, from: number) => {
      page = next
      bar = from
    },
    lend: (room: Program) => {
      gl.activeTexture(gl.TEXTURE0 + FIRST + PARTS.length)
      gl.bindTexture(gl.TEXTURE_2D, on)
      gl.uniform1i(room.at('u_page'), FIRST + PARTS.length)
      gl.uniform1f(room.at('u_bar'), bar)
      if (page === given || !page) return
      given = page
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8)
    },
    is: () => page !== null,
  }
}

/** Of all the rooms it is the one one is in whose board is written on. */
const inkOn = ({ x, y }: OneSeen, { ink, soft }: HallShown) => (x === 0 && y === 0 ? ink * (1 - soft) : 0)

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

/** Seen from outside: where nobody is there is a little less of the day; and with someone in it its lamps are on, more so as
 * the evening comes, when the others have little of theirs. */
const OUT = { day: { rests: 0.8, lit: 0.98 }, lamps: { rests: 1.7, lit: 7.4, noon: 0.12 } }

interface OneSeen extends Pick<HallShown, 'office' | 'lie' | 'there' | 'hers' | 'voices'> {
  x: number
  y: number
  day: number
  lamps: number
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** The plaster of the walls where they are cut, by day and in the evening. */
const WALL = { day: [0.965, 0.958, 0.95], night: [0.78, 0.735, 0.7] } as const
const wallAt = (evening: number): [number, number, number] => [
  mix(WALL.day[0], WALL.night[0], evening),
  mix(WALL.day[1], WALL.night[1], evening),
  mix(WALL.day[2], WALL.night[2], evening),
]

/** Each room there is to draw: the one one is in; or all of them, that one as it would be from inside by as much as one is. */
function asSeen({ office, lie, there, hers, voices, reads, rooms }: HallShown, evening: number): readonly OneSeen[] {
  const day = mix(DAY.noon, DAY.dusk, evening)
  const lamps = mix(LAMPS.talks, LAMPS.reads, reads) * evening
  const inside = { office, lie, x: 0, y: 0, there, day, lamps, hers, voices }
  if (!rooms) return [inside]
  const { apart } = rooms
  return rooms.all.map((one): OneSeen => {
    const main = one.x === 0 && one.y === 0
    const from = main ? inside : { ...inside, there: 0 }
    const turned = mix(OUT.lamps.rests, OUT.lamps.lit, one.lit) * Math.max(evening, one.lit * OUT.lamps.noon)
    return {
      x: one.x,
      y: one.y,
      office: one.office,
      lie: main ? lie : beside(lie, one),
      there: mix(from.there, there, apart),
      day: mix(from.day, day * mix(OUT.day.rests, OUT.day.lit, one.lit), apart),
      lamps: mix(from.lamps, turned, apart),
      hers: mix(from.hers, one.hers, apart),
      voices: apart > 0.5 ? one.voices.map((n, i) => (i % 4 === 2 ? n * (apart * 2 - 1) : n)) : main ? voices : [],
    }
  })
}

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

/** What a part of it is made of, and the light on that. */
function lend(gl: Gl, room: Program, pictures: readonly WebGLTexture[]) {
  pictures.forEach((picture, i) => {
    gl.activeTexture(gl.TEXTURE0 + FIRST + i)
    gl.bindTexture(gl.TEXTURE_2D, picture)
    gl.uniform1i(room.at(`u_${PARTS[i] ?? ''}`), FIRST + i)
  })
}

/** Each part of a room, from whichever it was made for, and in what colour. */
function partsOf(office: Office, roofed: boolean): readonly { of: Building; part: Layer; tint: Tint }[] {
  const { building, table, chairs, cloth, walls } = office
  const own = { of: building, tint: tintOf('walls', building, walls) }
  const plain: Tint = [1, 1, 1]
  const study = building === 'study'
  return [
    { ...own, part: 'building' },
    { of: study ? building : table, part: 'table', tint: plain },
    ...(study ? [] : [{ of: chairs, part: 'chairs' as const, tint: tintOf('cloth', chairs, cloth) }]),
    ...(roofed ? [{ ...own, part: 'ceiling' as const, tint: plain }] : []),
  ]
}

/** What every room there is to draw has alike: her place in it, and how it is seen. */
function dress(gl: Gl, room: Program, { soft, open, rooms, points, mist }: HallShown) {
  gl.uniform1f(room.at('u_mist'), mist)
  gl.uniform3f(room.at('u_her3'), HERS.x, HERS.y, HERS.z)
  gl.uniform1f(room.at('u_table'), TABLE.z)
  gl.uniform1f(room.at('u_soft'), soft)
  gl.uniform1f(room.at('u_open'), open)
  gl.uniform1f(room.at('u_cut'), rooms?.cut ?? 0)
  gl.uniform2f(room.at('u_points'), ...points)
}

const layBy = (gl: Gl) => (p: Program, lie: Lie) => gl.uniformMatrix4fv(p.at('u_lay'), false, matrixOf(lie))

/** Who sits there: the program is in use, and knows the camera. */
function seatsOn(gl: Gl, seat: Program, square: (given: readonly number[]) => void) {
  const show = facesOn(gl)
  return ({ shown, eye }: HallNow) => {
    layBy(gl)(seat, shown.lie)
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
  }
}

export function hallPainter(gl: Gl, room: Program, seat: Program, square: (given: readonly number[]) => void) {
  const all = new Map<Building, Made>()
  const shell = shellOn(gl)
  const page = pageOn(gl)
  const lay = layBy(gl)
  return {
    furnish: (from: Solid3) => {
      if (all.has(from.building)) return
      all.set(from.building, {
        pictures: PARTS.map((part) => pictureOn(gl, from.pictures[part])),
        draw: shapeOn(gl, from),
      })
    },
    writes: page.writes,
    /** The walls of the rooms that are seen from outside; the program is in use. */
    shells: (p: Program, { shown, evening }: HallNow) => {
      if (all.size === 0 || !shown.rooms) return
      gl.uniform1f(p.at('u_cut'), shown.rooms.cut)
      gl.uniform3f(p.at('u_wall'), ...wallAt(evening))
      const rooms = asSeen(shown, evening)
      for (const part of ['shade', 'wall'] as const)
        for (const one of rooms) {
          lay(p, one.lie)
          gl.uniform2f(p.at('u_is'), one.there, evening)
          shell(part)
        }
    },
    /** The program is in use, and knows the camera and Sophia's colours. */
    room: ({ shown, evening, eye }: HallNow) => {
      page.lend(room)
      dress(gl, room, shown)
      // From over its walls, and with them down, it has no ceiling.
      const roofed = shown.open === 0 && !shown.rooms && eye.z < CEILING
      for (const one of asSeen(shown, evening)) {
        lay(room, one.lie)
        gl.uniform1f(room.at('u_ink'), page.is() ? inkOn(one, shown) : 0)
        gl.uniform4f(room.at('u_gives'), one.day, one.lamps, one.hers, one.there)
        gl.uniform3f(room.at('u_eye3'), eye.x - one.x, eye.y - one.y, eye.z)
        gl.uniform4fv(room.at('u_voices'), [...one.voices, ...Array<number>(VOICES * 4 - one.voices.length).fill(0)])
        for (const { of, part, tint } of partsOf(one.office, roofed)) {
          const made = all.get(of)
          if (!made) continue
          lend(gl, room, made.pictures)
          gl.uniform4f(room.at('u_tint'), ...tint, part === 'building' ? (of === 'study' ? 2 : 1) : 0)
          made.draw(part)
        }
      }
    },
    seats: seatsOn(gl, seat, square),
  }
}
