// The set's light, each by itself (docs/plans/studio-room.md): the day that comes in, the lamps of the evening, and hers.
// They are added up as the room is drawn (scene/hall.ts), so it can be any hour in it, and she can light it as she speaks.
// `forms` is what of the picture is the table, and how near each thing is. Asked for once; kept while the app is open.
import type { Which } from './place.ts'

const PARTS = ['day', 'night', 'hers', 'forms'] as const
export type Part = (typeof PARTS)[number]
export type Plates = Record<Part, ImageBitmap>

/** Every picture by its name, as the build has it: never inlined in the code. */
const URLS = import.meta.glob<string>('./*/*.webp', { eager: true, query: '?url&no-inline', import: 'default' })
const urlOf = (which: Which, name: string) => URLS[`./${which}/${name}.webp`] ?? ''

async function read(url: string): Promise<ImageBitmap> {
  const picture = new Image()
  picture.src = url
  await picture.decode()
  // As they are: they hold light, not colours.
  return createImageBitmap(picture, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
}

const kept = new Map<Which, Promise<Plates>>()

export function platesOf(which: Which): Promise<Plates> {
  const known = kept.get(which)
  if (known) return known
  const asked = Promise.all(PARTS.map(async (part) => [part, await read(urlOf(which, part))] as const)).then(
    (all) => Object.fromEntries(all) as Plates, // oxlint-disable-line typescript/no-unsafe-type-assertion
  )
  kept.set(which, asked)
  // Asked for again the next time, if the network failed.
  asked.catch(() => kept.delete(which))
  return asked
}

/** What is seen of someone on a seat: all but what the table and the chair's arm have before them. */
export const maskOf = (which: Which, side: -1 | 1, seat: number) =>
  urlOf(which, `seat-${side < 0 ? 'l' : 'r'}${String(seat)}`)
