// What the maps of the table are made of (land.ts, relief.ts): the wood of the ground and of its hills, the water, the way in the colour of what goes there,
// and what one goes by.
import { NO_COATS, rgb } from '../gears/finish.ts'
import { board, plate, type Mesh } from '../gears/mesh.ts'
import type { Made } from '../gears/painter.ts'

export const made = (colour: string, more: Partial<Made> & { dark?: string } = {}): Made => {
  const { dark = colour, ...others } = more
  const plain = { grain: 1, wood: 0, gloss: 0.06, clear: 0, flat: 0, ...NO_COATS }
  return { colour: rgb(colour), deep: rgb(dark), ...plain, ...others }
}
const wood = (colour: string, dark: string, grain: number): Made => made(colour, { dark, grain, wood: 1, gloss: 0.1 })
export const GROUND = wood('#e6c496', '#cda06a', 0.62)
export const HILLS = [wood('#d3a672', '#b98a55', 0.9), wood('#b98253', '#9a663c', 1), wood('#9c6a45', '#7d5132', 1.1)]
export const SNOW = made('#f6f3ee')
export const WATER = made('#7fb2d6', { gloss: 0.7 })
export const TREE = made('#7c9a6c')
/** The way itself, by what one goes by on it. */
export const WAY_MADE: Readonly<Record<'train' | 'car' | 'bus', Made>> = {
  train: made('#d8432f'),
  car: made('#3f4b63'),
  bus: made('#e8a52c'),
}
export const HERE = made('#d8432f', { gloss: 0.4 })

const tile = (key: string, wide: number, tall: number, r: number): Mesh => ({
  key,
  points: () => plate(board(wide, tall, r)),
})
export const DASH = tile('dash', 0.2, 0.1, 0.045)
export const CAR = tile('car', 0.38, 0.2, 0.08)
export const BUS = tile('bus', 0.62, 0.21, 0.07)
/** From one piece of a way to the next. */
export const EACH = 0.29
