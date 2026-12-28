// How the page goes from colour to colour (dye.ts), whatever is done to what is open: it is never quick, and it isn’t in the wrong one for long.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Dye } from './dye.ts'
import { apart, type Hue, type Hues, type Seen } from './hues.ts'

const [RED, BLUE, GOLD]: readonly Hue[] = [
  { a: 0.17, b: 0.09 },
  { a: -0.04, b: -0.12 },
  { a: 0.02, b: 0.13 },
] as const
const of = (up: Hue | undefined, low = up, much = 0.8): Hues => {
  if (!up || !low) throw new Error('No colour')
  return { up, low, much }
}
const LOOKS = 0.22
/** It is played at 60 a second and looked at as the page does. `open`: what is open at each moment, and what is seen of it. */
interface Played {
  dye: Dye
  /** By when it was left: its clock goes on. */
  at: number
}
function plays(
  seconds: number,
  open: (t: number) => { of: string | null; seen: Seen },
  { dye, at }: Played = { dye: new Dye(), at: 0 },
) {
  let next = 0
  let was = ''
  const all: Hues[] = []
  for (let t = 0; t < seconds; t += 1 / 60) {
    const now = open(t)
    if (t >= next || String(now.of) !== was) {
      dye.sees(now.of, now.seen, at + t)
      next = t + LOOKS
      was = String(now.of)
    }
    dye.step(1 / 60)
    all.push(dye.is)
  }
  /** As it is seen: its colour, by how much of it there is. */
  const shown = all.map(({ up, much }) => ({ a: up.a * much, b: up.b * much }))
  const quickest = Math.max(...shown.slice(1).map((one, i) => apart(one, shown[i] ?? one) * 60))
  const last = all.at(-1)
  if (!last) throw new Error('Nothing was played')
  return { all, last, quickest, dye, at: at + seconds }
}
const isAt = (hue: Hue, to: Hue | undefined, by = 0.01) => assert.ok(to && apart(hue, to) < by, JSON.stringify(hue))

describe('the page goes to the colours of what is open', () => {
  it('little by little, and gets there', () => {
    const { last, all, quickest } = plays(3, () => ({ of: 'toy', seen: of(BLUE) }))
    isAt(last.up, BLUE)
    assert.ok(last.much > 0.75)
    assert.ok((all[20]?.much ?? 1) < 0.02, 'It waits until it stays')
    assert.ok(quickest < 0.2, String(quickest))
  })
  it('from one to another without being gone in between', () => {
    const { last, all } = plays(6, (t) => (t < 3 ? { of: 'a', seen: of(BLUE) } : { of: 'b', seen: of(GOLD) }))
    isAt(last.up, GOLD)
    assert.ok(Math.min(...all.slice(180).map(({ much }) => much)) > 0.7)
  })
  it('and lets go of them once nothing is open, or what is has none', () => {
    for (const next of [
      { of: null, seen: null },
      { of: 'letter', seen: null },
    ] as const) {
      const { last, quickest } = plays(7, (t) => (t < 3 ? { of: 'a', seen: of(RED) } : next))
      assert.ok(last.much < 0.02, String(last.much))
      assert.ok(quickest < 0.4, String(quickest))
    }
  })
})
describe('whatever is done to it', () => {
  const COLOURS = [RED, BLUE, GOLD]
  it('many opened one after the other: it goes to the one that stays', () => {
    const settled = plays(3, () => ({ of: 'first', seen: of(BLUE) }))
    const flips = (t: number) => ({ of: String(Math.floor(t / 0.25)), seen: of(COLOURS[Math.floor(t / 0.25) % 3]) })
    const flipped = plays(2.4, flips, settled)
    isAt(flipped.last.up, BLUE, 0.02)
    assert.ok(flipped.quickest < 0.06, String(flipped.quickest))
    const { last: then } = plays(3, () => ({ of: 'last', seen: of(GOLD) }), flipped)
    isAt(then.up, GOLD)
  })
  it('closed and opened again at once: nothing is seen of it', () => {
    const before = plays(3, () => ({ of: 'a', seen: of(BLUE) }))
    const { all } = plays(1.5, (t) => (t < 0.3 ? { of: null, seen: null } : { of: 'a', seen: of(BLUE) }), before)
    assert.ok(Math.min(...all.map(({ much }) => much)) > 0.7)
  })
  it('one that blinks from red to blue: the page stays at what is between them', () => {
    const before = plays(4.4, (t) => ({ of: 'game', seen: of(t % 0.44 < 0.22 ? RED : BLUE) }))
    const { all, quickest } = plays(3, (t) => ({ of: 'game', seen: of(t % 0.44 < 0.22 ? RED : BLUE) }), before)
    const ups = all.map(({ up }) => up)
    const wide = Math.max(...ups.map((one) => Math.max(...ups.slice(0, 40).map((other) => apart(one, other)))))
    assert.ok(wide < 0.03, String(wide))
    assert.ok(quickest < 0.1, String(quickest))
  })
  it('one that is painted another colour at once: the page follows after it, and slower', () => {
    const before = plays(3, () => ({ of: 'toy', seen: of(GOLD) }))
    const { all, last, quickest } = plays(4, () => ({ of: 'toy', seen: of(BLUE) }), before)
    isAt(last.up, BLUE, 0.02)
    assert.ok(quickest < 0.25, String(quickest))
    const half = all.findIndex(({ up }) => BLUE && GOLD && apart(up, BLUE) < apart(GOLD, BLUE) / 2) / 60
    assert.ok(half > 0.5 && half < 1.8, String(half))
  })
  it('one that can’t be seen keeps what was seen of it, and never has the one before’s for long', () => {
    const before = plays(3, () => ({ of: 'toy', seen: of(BLUE) }))
    const blank = plays(3, () => ({ of: 'toy', seen: 'unseen' }), before)
    isAt(blank.last.up, BLUE)
    assert.ok(blank.last.much > 0.75)
    const { all, last } = plays(8, () => ({ of: 'page', seen: 'unseen' }), blank)
    assert.ok((all[60]?.much ?? 0) > 0.7, 'It may be on its way')
    assert.ok(last.much < 0.03, String(last.much))
  })
  it('a page that was asleep, or is slow, isn’t thrown by it', () => {
    const { dye } = plays(3, () => ({ of: 'a', seen: of(BLUE) }))
    dye.sees('b', of(RED), 100)
    dye.sees('b', of(RED), 160)
    dye.step(5)
    const { up, much } = dye.is
    isAt(up, RED)
    assert.ok(much <= 0.81 && much > 0.7)
  })
})
