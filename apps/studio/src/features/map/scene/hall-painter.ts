// Draws the room and who sits in it (docs/plans/studio-room.md): its shape once with its four pictures, by the map's camera,
// and each person as a picture of them on their seat, from the farthest to the nearest. What is before what is the card's to
// say, so the table and a chair hide of someone what they would.
import { tintOf, type Building, type Office, type Tint } from '../set/office.ts'
import { beside, matrixOf, type Lie } from '../set/lie.ts'
import { CHAIR_WAYS, HERS, SEATED, TABLE, type Place3 } from '../set/place.ts'
import type { Day3, Light, Part, Solid3 } from '../set/solid.ts'
import type { Program } from './gl.ts'
import { VOICES, type HallShown, type Sat3, type Seated3 } from './hall.ts'
import { CHAIRS_AT } from './hall-shader.ts'
import { shellOn } from './shell.ts'

type Gl = WebGL2RenderingContext
const PARTS: readonly Part[] = ['made', 'day', 'night', 'hers']
/** After the light's own (light.ts). */
const FIRST = 8

function pictureOn(gl: Gl, from: Light): WebGLTexture {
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

/** Its wall is seen along itself as the eye turns: it is kept sharp there too. */
function wallsOn(gl: Gl, { wall }: Solid3): WebGLTexture[] {
  if (wall.some(({ width }) => width > Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)))) return []
  return wall.map((picture) => wallOn(gl, picture))
}
function wallOn(gl: Gl, picture: Light): WebGLTexture {
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic')
  const on = pictureOn(gl, picture)
  if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4)
  return on
}

type Layer = 'building' | 'table' | 'chairs' | 'ceiling'
interface Made {
  pictures: readonly WebGLTexture[]
  /** The wall's own, finer: what it is made of and the day on it; none where the card can't have one so wide. */
  wall: readonly WebGLTexture[]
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
  let page: HTMLCanvasElement | null = null
  // It is written on the same canvas each time: it is given to the card once for each time it was.
  let isNew = false
  let bar = 0
  return {
    writes: (next: HTMLCanvasElement, from: number) => {
      page = next
      bar = from
      isNew = true
    },
    lend: (room: Program) => {
      gl.activeTexture(gl.TEXTURE0 + FIRST + PARTS.length)
      gl.bindTexture(gl.TEXTURE_2D, on)
      gl.uniform1i(room.at('u_page'), FIRST + PARTS.length)
      gl.uniform1f(room.at('u_bar'), bar)
      if (!isNew || !page) return
      isNew = false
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
/** At night the day is gone, and the lamps aren't turned up for it: what is written there is light by itself. */
const DARK = { day: 0.01, lamps: { talks: 1.2, reads: 1.35 } }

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
const WALL = { day: [0.965, 0.958, 0.95], night: [0.78, 0.735, 0.7], dark: [0.155, 0.153, 0.175] } as const
const wallAt = (evening: number, dark: number): [number, number, number] => {
  const at = (i: 0 | 1 | 2) => mix(mix(WALL.day[i], WALL.night[i], evening), WALL.dark[i], dark)
  return [at(0), at(1), at(2)]
}

/** Each room there is to draw: the one one is in; or all of them, that one as it would be from inside by as much as one is. */
function asSeen(
  { office, lie, there, hers, voices, reads, rooms }: HallShown,
  evening: number,
  dark: number,
): readonly OneSeen[] {
  const day = mix(mix(DAY.noon, DAY.dusk, evening), DARK.day, dark)
  const lamps = mix(
    mix(LAMPS.talks, LAMPS.reads, reads) * evening,
    mix(DARK.lamps.talks, DARK.lamps.reads, reads),
    dark,
  )
  const inside = { office, lie, x: 0, y: 0, there, day, lamps, hers, voices }
  if (!rooms) return [inside]
  const { apart } = rooms
  return rooms.all.map((one): OneSeen => {
    const main = one.x === 0 && one.y === 0
    const from = main ? inside : { ...inside, there: 0 }
    const turned =
      mix(OUT.lamps.rests, OUT.lamps.lit, one.lit) * Math.max(evening, one.lit * OUT.lamps.noon) * (1 - 0.6 * dark)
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

/** Where its ceiling begins. */
const CEILING = 4.2
/** From under this height one sees who sits there in the table. */
const GIVES_BACK = 2.8

/** Before they come up onto their seat they are this far under it, in parts of their size. */
const DOWN = 0.7

export interface HallNow {
  shown: HallShown
  evening: number
  /** How far into the night, 0…1. */
  dark: number
  /** Where the eye is, in metres. */
  eye: Place3
  /** How much the table gives back, 0…2 (finish.ts). */
  gives: number
  /** How much its leaves stir, and the light of its window (finish.ts). */
  airs: readonly [number, number]
  /** What a shared screen lights it in (call/tint.ts). */
  tint: readonly number[]
}

/** After the room's own pictures and the page on its board. */
const WALLS = ['u_wall_made', 'u_wall_day'] as const
function lendWall(gl: Gl, room: Program, wall: readonly WebGLTexture[], is: boolean) {
  const first = FIRST + PARTS.length + 1
  WALLS.forEach((name, i) => {
    gl.uniform1i(room.at(name), first + i)
    gl.activeTexture(gl.TEXTURE0 + first + i)
    gl.bindTexture(gl.TEXTURE_2D, wall[i] ?? null)
  })
  gl.uniform1f(room.at('u_fine'), is && wall.length > 0 ? 1 : 0)
}

const far = (a: Place3, b: Place3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** From one's own seat the two chairs beside it are only in the way: they aren't there until one looks from elsewhere. */
const BESIDE = { first: 8, near: 0.5, far: 1.5 }
function awayFrom(eye: Place3): number {
  const t = (far(eye, SEATED.wide) - BESIDE.near) / (BESIDE.far - BESIDE.near)
  const by = Math.min(1, Math.max(0, t))
  return 1 - by * by * (3 - 2 * by)
}

/** Where each chair is, and how far in to the table: all the way with nobody on it, and out before they are up on it. */
function chairsOf(seats: HallShown['seats'], away: number): Float32Array {
  const all = new Float32Array(CHAIRS_AT * 4)
  CHAIR_WAYS.forEach(({ x, y }, i) => {
    const on = seats.reduce((n, { at, there }) => {
      const off = Math.hypot(at.x, at.y)
      return (at.x * x + at.y * y) / off > 0.995 ? Math.max(n, Math.min(1, there * 2.2)) : n
    }, 0)
    all.set([x, y, 1 - on * on * (3 - 2 * on), i >= BESIDE.first && on === 0 ? away : 0], i * 4)
  })
  return all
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
  return [
    { ...own, part: 'building' },
    { of: table, part: 'table', tint: plain },
    { of: chairs, part: 'chairs', tint: tintOf('cloth', chairs, cloth) },
    ...(roofed ? [{ ...own, part: 'ceiling' as const, tint: plain }] : []),
  ]
}

/** Of all the rooms the garden has leaves, and they are part of its building. */
const stirs = (of: Building, part: Layer, [leaves, light]: HallNow['airs']): [number, number] => [
  of === 'garden' && part === 'building' ? leaves : 0,
  light,
]

/** How far from her light the paper has come, in metres, and how much light is on its edge: none once all of it is one or other. */
const edgeAt = (n: number) => Math.min(1, Math.max(0, n / 0.05))
const frontOf = ({ bare, front }: HallShown): [number, number] => [front, edgeAt(bare) * edgeAt(1 - bare)]
/** A ring goes out as far and is spent on the way. */
const ringOf = ({ ring, rings }: HallShown): [number, number] => [
  rings,
  ring > 0 ? edgeAt(ring) * (1 - ring) ** 1.4 : 0,
]
/** Whoever one of them passes is lifted by it a little, and whoever the hand is on, in metres. */
const LIFTS = { high: 0.085, wide: 0.55, near: 0.045 }
function liftOf(shown: HallShown, { at, near }: Sat3): number {
  const { from } = shown
  const over = [frontOf(shown), ringOf(shown)].reduce((sum, [front, lit]) => {
    const off = (front - far(at, from)) / LIFTS.wide
    return sum + lit * Math.exp(-off * off)
  }, 0)
  return LIFTS.high * Math.min(1, over) + LIFTS.near * near
}

const WHOLE = { x: 0, y: 0, w: 1, h: 1 }
/** Where she is in it, and what of its board her light is on while she works there. */
function dressHer(gl: Gl, room: Program, { her, works }: HallShown) {
  gl.uniform3f(room.at('u_her3'), her.x, her.y, her.z)
  gl.uniform1f(room.at('u_away'), Math.min(1, far(her, HERS) / 4))
  gl.uniform1f(room.at('u_makes'), works?.gives ?? 0)
  gl.uniform1f(room.at('u_time3'), (performance.now() / 1000) % 3600)
  const { step, sheet } = works?.on ?? { step: WHOLE, sheet: WHOLE }
  gl.uniform4f(room.at('u_step'), step.x, step.y, step.w, step.h)
  gl.uniform4f(room.at('u_sheet'), sheet.x, sheet.y, sheet.w, sheet.h)
}

/** What every room there is to draw has alike, and how it is seen. */
function dress(gl: Gl, room: Program, shown: HallShown) {
  const { soft, open, rooms, points, mist, reads, from } = shown
  dressHer(gl, room, shown)
  gl.uniform1f(room.at('u_mist'), mist)
  gl.uniform2f(room.at('u_bare'), ...frontOf(shown))
  gl.uniform2f(room.at('u_ring'), ...ringOf(shown))
  gl.uniform3f(room.at('u_from'), from.x, from.y, from.z)
  gl.uniform1f(room.at('u_table'), TABLE.z)
  // From over it nothing is read on its table: it is as dark as it is.
  gl.uniform1f(room.at('u_reads'), reads * (1 - Math.max(rooms?.apart ?? 0, rooms?.cut ?? 0)))
  gl.uniform1f(room.at('u_soft'), soft)
  gl.uniform1f(room.at('u_open'), open)
  gl.uniform1f(room.at('u_cut'), rooms?.cut ?? 0)
  gl.uniform2f(room.at('u_points'), ...points)
}

const layBy = (gl: Gl) => (p: Program, lie: Lie) => gl.uniformMatrix4fv(p.at('u_lay'), false, matrixOf(lie))

/** Who sits there: the program is in use, and knows the camera. */
function seatsOn(gl: Gl, seat: Program, square: (given: readonly number[]) => void) {
  const show = facesOn(gl)
  return ({ shown, eye, gives, evening, dark, tint }: HallNow) => {
    layBy(gl)(seat, shown.lie)
    gl.uniform4fv(seat.at('u_screen'), tint)
    gl.uniform3f(seat.at('u_her_light'), 0.62 * shown.hers, 0.46 * shown.hers, 1.0 * shown.hers)
    gl.uniform1f(seat.at('u_day_in'), (1 - evening) * (1 - dark))
    gl.uniform1f(seat.at('u_gives_back'), gives)
    gl.uniform1i(seat.at('u_face'), FIRST)
    gl.uniform3f(seat.at('u_eye3'), eye.x, eye.y, eye.z)
    gl.depthMask(false)
    const all = shown.seats.toSorted((a, b) => far(b.at, eye) - far(a.at, eye))
    // The table gives them back first; not to an eye that is as high over it as the map's.
    const given = gives > 0 && eye.z < GIVES_BACK && shown.open === 0 ? [TABLE.z, -1] : [-1]
    for (const [back, who] of given.flatMap((b) => all.map((one) => [b, one] as const))) {
      gl.uniform1f(seat.at('u_back'), back)
      const { up, tall } = who.is()
      show(who)
      gl.uniform3f(seat.at('u_foot'), who.at.x, who.at.y, who.at.z)
      gl.uniform3f(
        seat.at('u_who'),
        who.size * (1 - tall * 0.6),
        who.size * (1 + tall),
        who.size * (up - (1 - who.there) * DOWN) + liftOf(shown, who),
      )
      gl.uniform1f(seat.at('u_there'), shown.there * Math.min(1, who.there * 2.5))
      square([0, 0, 0, 0])
    }
    gl.depthMask(true)
  }
}

/** The same with another day on it; what it was is let go. */
function sunned(gl: Gl, made: Made, { day, wall }: Day3): Made {
  const at = PARTS.indexOf('day')
  const [walls, wallDay] = made.wall
  for (const gone of [made.pictures[at], wallDay]) if (gone) gl.deleteTexture(gone)
  return {
    ...made,
    pictures: made.pictures.map((one, i) => (i === at ? pictureOn(gl, day) : one)),
    wall: walls && wallDay ? [walls, wallOn(gl, wall)] : made.wall,
  }
}

/** One part of a room, from whichever it was made for: what it is made of, in what colour, and what of it stirs. */
function drawPart(gl: Gl, room: Program, made: Made, { of, part, tint, airs }: PartNow) {
  lend(gl, room, made.pictures)
  lendWall(gl, room, made.wall, part === 'building')
  gl.uniform1f(room.at('u_seats'), part === 'chairs' ? 1 : 0)
  gl.uniform2f(room.at('u_airs'), ...stirs(of, part, airs))
  gl.uniform1f(room.at('u_leafy'), of === 'garden' && part === 'building' ? 1 : 0)
  gl.uniform4f(room.at('u_tint'), ...tint, part === 'building' ? 1 : 0)
  made.draw(part)
}
type PartNow = ReturnType<typeof partsOf>[number] & Pick<HallNow, 'airs'>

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
        wall: wallsOn(gl, from),
        draw: shapeOn(gl, from),
      })
    },
    /** The sun has gone on: the day in that room is another. */
    suns: (day: Day3) => {
      const made = all.get(day.building)
      if (made) all.set(day.building, sunned(gl, made, day))
    },
    writes: page.writes,
    /** The walls of the rooms that are seen from outside; the program is in use. */
    shells: (p: Program, { shown, evening, dark }: HallNow) => {
      if (all.size === 0 || !shown.rooms) return
      gl.uniform1f(p.at('u_cut'), shown.rooms.cut)
      gl.uniform3f(p.at('u_wall'), ...wallAt(evening, dark))
      const rooms = asSeen(shown, evening, dark)
      for (const part of ['shade', 'wall'] as const)
        for (const one of rooms) {
          lay(p, one.lie)
          gl.uniform2f(p.at('u_is'), one.there, evening)
          shell(part)
        }
    },
    /** The program is in use, and knows the camera and Sophia's colours. */
    room: ({ shown, evening, dark, eye, gives, airs, tint }: HallNow) => {
      gl.uniform4fv(room.at('u_screen'), tint)
      page.lend(room)
      gl.uniform1f(room.at('u_gives_back'), gives)
      dress(gl, room, shown)
      // From over its walls, and with them down, it has no ceiling.
      const roofed = shown.open === 0 && !shown.rooms && eye.z < CEILING
      for (const one of asSeen(shown, evening, dark)) {
        lay(room, one.lie)
        gl.uniform1f(room.at('u_ink'), page.is() ? inkOn(one, shown) : 0)
        gl.uniform4f(room.at('u_gives'), one.day, one.lamps, one.hers, one.there)
        gl.uniform3f(room.at('u_eye3'), eye.x - one.x, eye.y - one.y, eye.z)
        gl.uniform4fv(
          room.at('u_chairs'),
          one.x === 0 && one.y === 0 ? chairsOf(shown.seats, shown.rooms ? 0 : awayFrom(eye)) : chairsOf([], 0),
        )
        gl.uniform4fv(room.at('u_voices'), [...one.voices, ...Array<number>(VOICES * 4 - one.voices.length).fill(0)])
        for (const of of partsOf(one.office, roofed)) {
          const made = all.get(of.of)
          if (made) drawPart(gl, room, made, { ...of, airs })
        }
      }
    },
    seats: seatsOn(gl, seat, square),
  }
}
