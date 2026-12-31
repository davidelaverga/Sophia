// The colours of an artifact are found in a picture of it (hues.ts), and never make what is written on the page harder to read.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { apart, huesOf, labOf, shown, type Hue, type Hues, type Rgb } from './hues.ts'

const SIZE = 36
type Paints = (x: number, y: number) => string | null
/** `paints`: what colour there is at each place of it, 0…1; null where there is nothing. */
function picture(paints: Paints): Uint8ClampedArray {
  const all = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let i = 0; i < SIZE * SIZE; i += 1) {
    const colour = paints((i % SIZE) / SIZE, Math.floor(i / SIZE) / SIZE)
    if (colour) all.set([...[1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16)), 255], i * 4)
  }
  return all
}
const seen = (paints: Paints): Hues => {
  const is = huesOf(picture(paints), SIZE)
  if (is === null || is === 'unseen') throw new Error(`Nothing was seen: ${String(is)}`)
  return is
}
const of = (hex: string): Hue => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
  return labOf(r, g, b)
}
const [RED, BLUE, OAK, WHITE] = ['#c23b30', '#4a86c8', '#b98a5e', '#ffffff']
/** Of the colours there are, the one it is nearest to. */
const nearest = (hue: Hue, all: readonly string[]) => all.toSorted((a, b) => apart(hue, of(a)) - apart(hue, of(b)))[0]
const isIn = (x: number, y: number, at: number, r: number) => Math.hypot(x - at, y - 0.5) < r

describe('the colours of an artifact', () => {
  it('are of what is on it, and not of what it stands on', () => {
    const is = seen((x, y) => (isIn(x, y, 0.62, 0.3) ? BLUE : isIn(x, y, 0.2, 0.13) ? RED : OAK))
    assert.equal(nearest(is.up, [RED, BLUE, OAK]), BLUE)
    assert.equal(nearest(is.low, [RED, BLUE, OAK]), RED)
  })
  it('are over the page where they are at its top, and at its foot where they are there', () => {
    const is = seen((_, y) => (y < 0.4 ? '#f0a35c' : '#3f6fae'))
    assert.equal(nearest(is.up, ['#f0a35c', '#3f6fae']), '#f0a35c')
    assert.equal(nearest(is.low, ['#f0a35c', '#3f6fae']), '#3f6fae')
  })
  it('have the page in the same way however much there is of each: it doesn’t turn as a little more is seen of one', () => {
    for (const wide of [0.3, 0.45, 0.5, 0.55, 0.7]) {
      const is = seen((x) => (x < wide ? BLUE : RED))
      assert.equal(nearest(is.up, [RED, BLUE]), BLUE, String(wide))
      assert.equal(nearest(is.low, [RED, BLUE]), RED, String(wide))
    }
  })
  it('are none in what is white, grey or black, and in a dot of colour', () => {
    for (const paints of [() => WHITE, () => '#8a8a8a', () => '#0c0c10'] satisfies Paints[])
      assert.equal(huesOf(picture(paints), SIZE), null)
    assert.equal(
      huesOf(
        picture((x, y) => (x < 0.03 && y < 0.03 ? RED : WHITE)),
        SIZE,
      ),
      null,
    )
  })
  it('are little of what has little: a pale paper is told, and is less than a painted one', () => {
    const [paper, paint] = [seen(() => '#eef6f1'), seen(() => '#4c9a63')]
    assert.equal(nearest(paper.up, [RED, BLUE, '#4c9a63']), '#4c9a63')
    assert.ok(paper.much < paint.much * 0.6, `${String(paper.much)} ${String(paint.much)}`)
    assert.ok(paper.much > 0.15)
  })
  it('aren’t known where nothing of it could be seen', () => {
    assert.equal(
      huesOf(
        picture(() => null),
        SIZE,
      ),
      'unseen',
    )
  })
})

/* ── On the page ── */
const mix = (ground: Rgb, over: Rgb, k: number): Rgb => [
  ground[0] * (1 - k) + over[0] * k,
  ground[1] * (1 - k) + over[1] * k,
  ground[2] * (1 - k) + over[2] * k,
]
const line = (x: number) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4)
const light = ([r, g, b]: Rgb) => 0.2126 * line(r) + 0.7152 * line(g) + 0.0722 * line(b)
describe('any colour at all, on the page', () => {
  it('is as light as any other: a black, a neon and a white artifact leave it as easy to read', () => {
    for (const isNight of [false, true]) {
      const [ground, k]: [Rgb, number] = isNight ? [[28, 28, 32], 0.3] : [[244, 244, 247], 0.3]
      const lights = Array.from({ length: 48 }, (_, i) => {
        const turn = (i / 48) * 2 * Math.PI
        return [0.001, 0.05, 0.4].map((c) =>
          light(mix(ground, shown({ a: Math.cos(turn) * c, b: Math.sin(turn) * c }, isNight), k)),
        )
      }).flat()
      const [least, most] = [Math.min(...lights), Math.max(...lights)]
      // As told apart as two greys one can’t tell apart by themselves.
      assert.ok((most + 0.05) / (least + 0.05) < 1.12, `${String(isNight)}: ${String(least)} ${String(most)}`)
    }
  })
})
