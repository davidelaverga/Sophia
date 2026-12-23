// What a person's figure is changed by (docs/plans/your-figure.md): one part of it at a time, what there is to wear of that,
// and the colours it comes in. Pure.
import { GLASSES, HAIRS, headColours, SKINS, TOP_COLOURS, TOPS, type Look } from './look.ts'

const HAIR_NAMES: Record<Look['hair'], string> = {
  none: 'No hair',
  crop: 'Short',
  part: 'Side part',
  bob: 'Bob',
  curls: 'Curls',
  bun: 'Bun',
  long: 'Long',
  scarf: 'Headscarf',
}
const TOP_NAMES: Record<Look['top'], string> = { crew: 'T-shirt', roll: 'Roll neck', hood: 'Hoodie', blazer: 'Blazer' }
const GLASSES_NAMES: Record<Look['glasses'], string> = { none: 'No glasses', round: 'Round', square: 'Square' }

export const PARTS = ['skin', 'hair', 'beard', 'glasses', 'clothes'] as const
export type Part = (typeof PARTS)[number]
export const PART_NAMES: Record<Part, string> = {
  skin: 'Skin',
  hair: 'Hair',
  beard: 'Beard',
  glasses: 'Glasses',
  clothes: 'Clothes',
}

/** One of what there is of a part, as the person would be with it. */
export interface Option {
  key: string
  name: string
  /** Its name says more than the person themselves do. */
  said: boolean
  wears: Partial<Look>
}

export function optionsOf(part: Part): readonly Option[] {
  if (part === 'skin')
    return SKINS.map((colour, skin) => ({
      key: colour,
      name: `Skin ${String(skin + 1)} of ${String(SKINS.length)}`,
      said: false,
      wears: { skin },
    }))
  if (part === 'hair') return HAIRS.map((hair) => ({ key: hair, name: HAIR_NAMES[hair], said: true, wears: { hair } }))
  if (part === 'beard')
    return [false, true].map((beard) => ({
      key: String(beard),
      name: beard ? 'Beard' : 'No beard',
      said: true,
      wears: { beard },
    }))
  if (part === 'glasses')
    return GLASSES.map((glasses) => ({
      key: glasses,
      name: GLASSES_NAMES[glasses],
      said: true,
      wears: { glasses },
    }))
  return TOPS.map((top) => ({ key: top, name: TOP_NAMES[top], said: true, wears: { top } }))
}

const wearsIt = (look: Look, wears: Partial<Look>) =>
  Object.entries(wears).every(([key, value]) => look[key as keyof Look] === value) // oxlint-disable-line typescript/no-unsafe-type-assertion

/** Which of them the person has. */
export const onOf = (part: Part, look: Look): number =>
  Math.max(
    0,
    optionsOf(part).findIndex(({ wears }) => wearsIt(look, wears)),
  )

export interface Colours {
  name: string
  of: 'hairColour' | 'colour'
  all: readonly string[]
}
/** The colours of what they have of it; null where it has none of its own. */
export function coloursOf(part: Part, { hair }: Look): Colours | null {
  if (part === 'clothes') return { name: 'Clothes color', of: 'colour', all: TOP_COLOURS }
  if (part !== 'hair' || hair === 'none') return null
  return { name: hair === 'scarf' ? 'Headscarf color' : 'Hair color', of: 'hairColour', all: headColours(hair) }
}
