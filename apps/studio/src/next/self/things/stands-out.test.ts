// What stands out in a picture one brought (stands-out.ts): the thing, and not what is behind it.
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { coloursOf } from './stands-out.ts'

const SIZE = 40
type Rgb = readonly [number, number, number]
/** A picture of that colour, with something of another in it. */
function picture(behind: Rgb, thing: Rgb | null, from = 14, to = 24): Uint8ClampedArray {
  const all = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let i = 0; i < SIZE * SIZE; i++) {
    const [x, y] = [i % SIZE, Math.floor(i / SIZE)]
    const [r, g, b] = thing && x >= from && x < to && y >= from && y < to ? thing : behind
    all.set([r, g, b, 255], i * 4)
  }
  return all
}
const [SKY, RED, GREY]: readonly Rgb[] = [
  [70, 140, 220],
  [214, 60, 48],
  [128, 128, 130],
]
if (!SKY || !RED || !GREY) throw new Error('No colours')

it('is the kite, however much sky there is', () => {
  const is = coloursOf(picture(SKY, RED), SIZE)
  assert.equal(is?.thing.color, '#d63c30')
  assert.equal(is?.behind?.color, '#468cdc')
  assert.ok(Math.abs((is?.thing.x ?? 0) - 0.46) < 0.03 && Math.abs((is?.thing.y ?? 0) - 0.46) < 0.03)
})
it('is the one there is, where that goes to the edges', () => {
  assert.equal(coloursOf(picture(RED, null), SIZE)?.thing.color, '#d63c30')
})
it('is none where nothing has a colour', () => {
  assert.equal(coloursOf(picture(GREY, null), SIZE), null)
})
