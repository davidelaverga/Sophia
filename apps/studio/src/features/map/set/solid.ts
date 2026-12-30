// The room itself (docs/plans/studio-room.md): its shape, what each thing in it is made of, and the light on it worked out
// beforehand, each light by itself: the day that comes in, the lamps of the evening, and Sophia's. They are added up as it is
// drawn (scene/hall-shader.ts), so it can be any hour in it, and she can light it as she speaks. Asked for once; kept while
// the app is open. tools/room-set/ makes all of it.
import { neededFor, type Building, type Office } from './office.ts'
import { shapeOf, type Shape } from './shape.ts'
import { LEAST, sunNow, type Low } from './sun.ts'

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

/** One over the other, by so much: it is light, and is mixed as that. */
function over(noon: ImageBitmap, low: ImageBitmap, much: number): Light {
  const canvas = Object.assign(document.createElement('canvas'), { width: noon.width, height: noon.height })
  const on = canvas.getContext('2d', { alpha: false })
  if (!on) return noon
  on.drawImage(noon, 0, 0)
  on.globalAlpha = much
  on.imageSmoothingQuality = 'high'
  on.drawImage(low, 0, 0, noon.width, noon.height)
  return canvas
}

/** With the sun where it is by the hour (sun.ts). Where that can't be had it is noon's all day, as it was. */
async function litNow(building: Building, noon: { day: ImageBitmap; wall: ImageBitmap }): Promise<Day3> {
  const { by, much } = sunNow()
  const has = URLS[`./solid/${building}/day-${by}.webp`] !== undefined
  if (much < LEAST || !has) return { building, ...noon }
  try {
    const [day, wall] = await Promise.all([picture(building, `day-${by}`), picture(building, `wall-day-${by}`)])
    return { building, day: over(noon.day, day, much), wall: over(noon.wall, wall, much) }
  } catch {
    return { building, ...noon }
  }
}

const noons = new Map<Building, { day: ImageBitmap; wall: ImageBitmap }>()
/** The day again, for a room that is there: the sun has gone on. */
export async function dayAgain(building: Building): Promise<Day3 | null> {
  const noon = noons.get(building)
  return noon ? litNow(building, noon) : null
}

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
  noons.set(building, noon)
  // Before any of it is seen: nobody sees the sun jump to where it is.
  const lit = await litNow(building, noon)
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
