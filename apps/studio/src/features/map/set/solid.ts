// The room itself (docs/plans/studio-room.md): its shape, what each thing in it is made of, and the light on it worked out
// beforehand, each light by itself: the day that comes in, the lamps of the evening, and Sophia's. They are added up as it is
// drawn (scene/hall-shader.ts), so it can be any hour in it, and she can light it as she speaks. Asked for once; kept while
// the app is open. tools/room-set/ makes all of it.
import { neededFor, type Building, type Office } from './office.ts'
import { shapeOf, type Shape } from './shape.ts'
import { sunNow, type Low, type Place, type Sun } from './sun.ts'

const PARTS = ['made', 'day', 'night', 'hers'] as const
export type Part = (typeof PARTS)[number]

/** A picture as the card takes it. */
export type Light = ImageBitmap | HTMLCanvasElement
export interface Solid3 extends Shape {
  building: Building
  pictures: Record<Part, Light>
  /** Its wall, three times as fine: what it is made of, and the day on it. */
  wall: readonly Light[]
}
/** The day in a room, with the sun where it is by now. */
export interface Day3 {
  building: Building
  day: Light
  wall: Light
}
/** Each by its name, as the build has it: never inlined in the code. */
const URLS = import.meta.glob<string>('./solid/*/*.webp', { eager: true, query: '?url&no-inline', import: 'default' })

/** Its shape, asked for by itself. */
const SHAPES = import.meta.glob<string>('./solid/*/shape.txt', { query: '?raw', import: 'default' })

const WALL = ['wall-made', 'wall-day'] as const

type Day = 'day' | 'wall-day'
async function picture(building: Building, part: Part | (typeof WALL)[number] | `${Day}-${Low}`): Promise<ImageBitmap> {
  const is = new Image()
  is.src = URLS[`./solid/${building}/${part}.webp`] ?? ''
  await is.decode()
  // As they are: they hold light, not colours.
  return createImageBitmap(is, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
}

/** What there is of the next over what there is, by so much: it is light, and is mixed as that. */
function over(is: ImageBitmap, next: ImageBitmap, much: number): Light {
  const [width, height] = [Math.max(is.width, next.width), Math.max(is.height, next.height)]
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const on = canvas.getContext('2d', { alpha: false })
  if (!on) return is
  on.imageSmoothingQuality = 'high'
  on.drawImage(is, 0, 0, width, height)
  on.globalAlpha = much
  on.drawImage(next, 0, 0, width, height)
  return canvas
}

interface Noon {
  day: ImageBitmap
  wall: ImageBitmap
}
/** The day with the sun in one place. Where that can't be had it is noon's, as it was all day. */
async function litFrom(building: Building, place: Place, noon: Noon): Promise<Noon> {
  if (place === 'noon' || URLS[`./solid/${building}/day-${place}.webp`] === undefined) return noon
  try {
    const [day, wall] = await Promise.all([picture(building, `day-${place}`), picture(building, `wall-day-${place}`)])
    return { day, wall }
  } catch {
    return noon
  }
}

/** With the sun where it is by the hour (sun.ts). */
async function litBy(building: Building, { from, to, much }: Sun, noon: Noon): Promise<Day3> {
  const is = await litFrom(building, from, noon)
  if (much === 0) return { building, ...is }
  const next = await litFrom(building, to, noon)
  return { building, day: over(is.day, next.day, much), wall: over(is.wall, next.wall, much) }
}

/** Of each room that was asked for: its noon, and where the sun is in it. */
const suns = new Map<Building, { noon: Noon; sun: Sun }>()
const isSame = (a: Sun, b: Sun) => a.from === b.from && a.to === b.to && Math.abs(a.much - b.much) < 0.01
/** The day again, for a room that is there, if the sun has gone on since. */
export async function dayAgain(building: Building): Promise<Day3 | null> {
  const [was, sun] = [suns.get(building), sunNow()]
  if (!was || isSame(was.sun, sun)) return null
  suns.set(building, { ...was, sun })
  const lit = await litBy(building, sun, was.noon)
  // Whoever asks for the room from now on has it as it is, and not as it was first seen.
  const room = await asked.get(building)
  if (room) asked.set(building, Promise.resolve(sunned(room, lit)))
  return lit
}
const sunned = (room: Solid3, { day, wall }: Day3): Solid3 => ({
  ...room,
  wall: [...room.wall.slice(0, 1), wall],
  pictures: { ...room.pictures, day },
})

async function read(building: Building): Promise<Solid3> {
  const shape = SHAPES[`./solid/${building}/shape.txt`]
  if (!shape) throw new Error(`There is no room called ${building}`)
  const [text, wall, ...pictures] = await Promise.all([
    shape(),
    Promise.all(WALL.map((part) => picture(building, part))),
    ...PARTS.map(async (part) => [part, await picture(building, part)] as const),
  ])
  const all = Object.fromEntries(pictures) as Record<Part, ImageBitmap> // oxlint-disable-line typescript/no-unsafe-type-assertion
  const [walls, wallDay] = wall
  if (!walls || !wallDay) throw new Error(`${building} has no wall`)
  const noon = { day: all.day, wall: wallDay }
  // Before any of it is seen: nobody sees the sun jump to where it is.
  const sun = sunNow()
  suns.set(building, { noon, sun })
  const lit = await litBy(building, sun, noon)
  return { building, ...shapeOf(text), wall: [walls, lit.wall], pictures: { ...all, day: lit.day } }
}

const asked = new Map<Building, Promise<Solid3>>()

export function solidRoom(building: Building): Promise<Solid3> {
  const was = asked.get(building)
  if (was) return was
  const is = read(building)
  asked.set(building, is)
  // Asked for again the next time, if the network failed.
  is.catch(() => asked.delete(building))
  return is
}

/** All that a room so furnished takes. */
export const furnitureFor = (office: Office): Promise<Solid3[]> => Promise.all(neededFor(office).map(solidRoom))
