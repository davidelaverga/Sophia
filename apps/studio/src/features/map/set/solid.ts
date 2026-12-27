// The room itself (docs/plans/studio-room.md): its shape, what each thing in it is made of, and the light on it worked out
// beforehand, each light by itself: the day that comes in, the lamps of the evening, and Sophia's. They are added up as it is
// drawn (scene/hall-shader.ts), so it can be any hour in it, and she can light it as she speaks. Asked for once; kept while
// the app is open. tools/room-set/ makes all of it.
import { neededFor, type Building, type Office } from './office.ts'
import { shapeOf, type Shape } from './shape.ts'

const PARTS = ['made', 'day', 'night', 'hers'] as const
export type Part = (typeof PARTS)[number]

export interface Solid3 extends Shape {
  building: Building
  pictures: Record<Part, ImageBitmap>
  /** Its wall, three times as fine: what it is made of, and the day on it. */
  wall: readonly ImageBitmap[]
}
/** Each by its name, as the build has it: never inlined in the code. */
const URLS = import.meta.glob<string>('./solid/*/*.webp', { eager: true, query: '?url&no-inline', import: 'default' })

/** Its shape, asked for by itself. */
const SHAPES = import.meta.glob<string>('./solid/*/shape.txt', { query: '?raw', import: 'default' })

const WALL = ['wall-made', 'wall-day'] as const

async function picture(building: Building, part: Part | (typeof WALL)[number]): Promise<ImageBitmap> {
  const is = new Image()
  is.src = URLS[`./solid/${building}/${part}.webp`] ?? ''
  await is.decode()
  // As they are: they hold light, not colours.
  return createImageBitmap(is, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
}

async function read(building: Building): Promise<Solid3> {
  const shape = SHAPES[`./solid/${building}/shape.txt`]
  if (!shape) throw new Error(`There is no room called ${building}`)
  const [text, wall, ...pictures] = await Promise.all([
    shape(),
    Promise.all(WALL.map((part) => picture(building, part))),
    ...PARTS.map(async (part) => [part, await picture(building, part)] as const),
  ])
  return {
    building,
    ...shapeOf(text),
    wall,
    pictures: Object.fromEntries(pictures) as Solid3['pictures'], // oxlint-disable-line typescript/no-unsafe-type-assertion
  }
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
