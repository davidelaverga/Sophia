// The room itself (docs/plans/studio-room.md): its shape, what each thing in it is made of, and the light on it worked out
// beforehand, each light by itself: the day that comes in, the lamps of the evening, and Sophia's. They are added up as it is
// drawn (scene/hall-shader.ts), so it can be any hour in it, and she can light it as she speaks. Asked for once; kept while
// the app is open. tools/room-set/ makes all of it.
import { shapeOf, type Shape } from './shape.ts'

const PARTS = ['made', 'day', 'night', 'hers'] as const
export type Part = (typeof PARTS)[number]

export interface Solid3 extends Shape {
  pictures: Record<Part, ImageBitmap>
}
/** Each by its name, as the build has it: never inlined in the code. */
const URLS = import.meta.glob<string>('./solid/*.webp', { eager: true, query: '?url&no-inline', import: 'default' })

async function picture(part: Part): Promise<ImageBitmap> {
  const is = new Image()
  is.src = URLS[`./solid/${part}.webp`] ?? ''
  await is.decode()
  // As they are: they hold light, not colours.
  return createImageBitmap(is, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
}

let asked: Promise<Solid3> | null = null

export function solidRoom(): Promise<Solid3> {
  asked ??= Promise.all([
    import('./solid/shape.txt?raw').then(({ default: text }) => shapeOf(text)),
    ...PARTS.map(async (part) => [part, await picture(part)] as const),
  ]).then(([shape, ...pictures]) => ({
    ...shape,
    pictures: Object.fromEntries(pictures) as Solid3['pictures'], // oxlint-disable-line typescript/no-unsafe-type-assertion
  }))
  const is = asked
  // Asked for again the next time, if the network failed.
  is.catch(() => {
    if (asked === is) asked = null
  })
  return is
}
