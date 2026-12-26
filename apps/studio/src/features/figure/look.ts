// What a person's figure is made of (docs/plans/table-figures.md): a few choices, each one of a short list, and nothing
// else. They are the person's own: no photo is asked for, and nobody is given one they did not make. Pure.

export const HAIRS = ['none', 'crop', 'part', 'bob', 'curls', 'bun', 'long', 'scarf'] as const
export const TOPS = ['crew', 'roll', 'hood', 'blazer'] as const
export const GLASSES = ['none', 'round', 'square'] as const
export type Hair = (typeof HAIRS)[number]
export type Top = (typeof TOPS)[number]
export type Glasses = (typeof GLASSES)[number]

/** The colours there are, as the drawing takes them; a look says which by its place, so one can be mended for everyone. */
export const SKINS = ['#f6d5bd', '#eec3a3', '#dba27f', '#c98e68', '#a96d4b', '#7d4d38', '#573327'] as const
export const HAIR_COLOURS = [
  '#231a1c',
  '#3d2a26',
  '#6b4432',
  '#9a5a40',
  '#c98d55',
  '#dcc08e',
  '#a9a4a6',
  '#e9e6e4',
] as const
export const TOP_COLOURS = [
  '#66718f',
  '#3f4757',
  '#bdaede',
  '#8fb0a4',
  '#c98070',
  '#e3b883',
  '#ebe7e0',
  '#2f2c36',
] as const

/** What is on their head is hair, or a scarf in a cloth's colour. */
export const headColours = (hair: Hair): readonly string[] => (hair === 'scarf' ? TOP_COLOURS : HAIR_COLOURS)

export interface Look {
  /** Each colour by its place among those there are (`headColours` for `hairColour`). */
  skin: number
  hair: Hair
  hairColour: number
  top: Top
  colour: number
  glasses: Glasses
  beard: boolean
}

const oneOf = <T>(all: readonly T[], value: unknown): value is T => all.some((v) => v === value)
const placeIn = (all: readonly unknown[], n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < all.length

/** A look as it was kept, or came from elsewhere; null for anything that isn't whole. */
export function readLook(value: unknown): Look | null {
  if (typeof value !== 'object' || value === null) return null
  const { skin, hair, hairColour, top, colour, glasses, beard } = value as Partial<Record<keyof Look, unknown>>
  if (!placeIn(SKINS, skin) || !placeIn(HAIR_COLOURS, hairColour) || !placeIn(TOP_COLOURS, colour)) return null
  if (!oneOf(HAIRS, hair) || !oneOf(TOPS, top) || !oneOf(GLASSES, glasses) || typeof beard !== 'boolean') return null
  return { skin, hair, hairColour, top, colour, glasses, beard }
}

/** Someone, by chance: where making one begins, so nobody is told what they look like. `chance` gives 0…1. */
export function anyLook(chance: () => number): Look {
  const at = (all: readonly unknown[]) => Math.min(all.length - 1, Math.floor(chance() * all.length))
  const pick = <T>(all: readonly [T, ...T[]]) => all[at(all)] ?? all[0]
  return {
    skin: at(SKINS),
    hair: pick(HAIRS),
    hairColour: at(HAIR_COLOURS),
    top: pick(TOPS),
    colour: at(TOP_COLOURS),
    glasses: pick(['none', 'none', 'round', 'square']),
    beard: chance() < 0.2,
  }
}
