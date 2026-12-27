// A person's figure (look.ts, alive.ts): only a whole one is ever drawn, and it moves for a reason or not at all.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AT_REST, born, live, lookAcross, lookBeside, samePose, type Attends, type Living } from './alive.ts'
import { anyLook, GLASSES, HAIR_COLOURS, HAIRS, headColours, readLook, SKINS, TOP_COLOURS, TOPS } from './look.ts'

/** Always the same chances, one after another. */
const chances = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
const QUIET: Attends = { yaw: 0, pitch: 0, loud: null, hand: false }

/** So many milliseconds of it, a frame at a time. */
const after = (from: Living, to: Attends, ms: number, begins = 0) => {
  let is = from
  for (let t = 38; t <= ms; t += 38) is = live(is, to, begins + t, 38, () => 0.5)
  return is
}

describe('a figure whose person asks to speak', () => {
  const asks: Attends = { ...QUIET, hand: true }

  it('has one hand up for as long as they ask, and puts it down after', () => {
    const up = after(
      born(0, () => 0.5),
      asks,
      1500,
    )
    assert.ok(Math.max(up.pose.upL, up.pose.upR) > 0.95 && Math.min(up.pose.upL, up.pose.upR) < 0.05)
    const down = after(up, QUIET, 1500, 1500)
    assert.ok(Math.max(down.pose.upL, down.pose.upR) < 0.05)
  })

  it('waves as it goes up, and rests between one wave and the next', () => {
    let is = born(0, () => 0.5)
    const outs: number[] = []
    for (let t = 38; t <= 5000; t += 38) {
      is = live(is, asks, t, 38, () => 0.5)
      outs.push(Math.max(Math.abs(is.pose.outL), Math.abs(is.pose.outR)))
    }
    assert.ok(Math.max(...outs) > 0.3, 'waves')
    assert.ok(
      outs.slice(-20).every((o) => o < 0.05),
      'rests',
    )
  })
})

describe('what a figure is made of', () => {
  it('is read back as it was kept, whoever it is', () => {
    const chance = chances(7)
    for (let i = 0; i < 300; i += 1) {
      const look = anyLook(chance)
      assert.deepEqual(readLook(JSON.parse(JSON.stringify(look))), look)
    }
  })

  it('can be anyone: every choice comes up by chance', () => {
    const chance = chances(11)
    const all = Array.from({ length: 900 }, () => anyLook(chance))
    const seen = (part: (l: (typeof all)[number]) => unknown) => new Set(all.map(part)).size
    assert.deepEqual(
      [seen((l) => l.skin), seen((l) => l.hair), seen((l) => l.hairColour), seen((l) => l.top), seen((l) => l.colour)],
      [SKINS.length, HAIRS.length, HAIR_COLOURS.length, TOPS.length, TOP_COLOURS.length],
    )
    assert.equal(
      seen((l) => l.glasses),
      GLASSES.length,
    )
    assert.equal(
      seen((l) => l.beard),
      2,
    )
  })

  it('is none at all when anything of it is missing, or is nothing there is', () => {
    const look = anyLook(chances(3))
    for (const bad of [
      null,
      'x',
      {},
      { ...look, skin: 99 },
      { ...look, skin: 1.5 },
      { ...look, hair: 'mohawk' },
      { ...look, beard: 'yes' },
      { ...look, glasses: undefined },
    ])
      assert.equal(readLook(bad), null, JSON.stringify(bad))
  })

  it('keeps a colour’s place whether it is hair or a scarf', () => {
    for (const hair of HAIRS) assert.equal(headColours(hair).length, HAIR_COLOURS.length, hair)
  })
})

describe('how a figure is alive', () => {
  it('is still where nobody speaks, but for its lids', () => {
    let is = born(0, () => 0)
    let [blinks, moves] = [0, 0]
    for (let t = 38; t < 30_000; t += 38) {
      const next = live(is, QUIET, t, 38, () => 0.5)
      if (next.pose.blink > 0 && is.pose.blink === 0) blinks += 1
      if (!samePose(is.pose, next.pose) && next.pose.blink === 0 && is.pose.blink === 0) moves += 1
      is = next
    }
    assert.equal(moves, 0)
    assert.ok(blinks >= 4 && blinks <= 12, String(blinks))
  })

  it('turns to who speaks and rests there, and comes back', () => {
    const to = { ...QUIET, yaw: lookBeside(2) }
    const turned = after(
      born(0, () => 1),
      to,
      2000,
    )
    assert.equal(turned.pose.yaw, to.yaw)
    assert.equal(after(turned, QUIET, 2000, 2000).pose.yaw, 0)
  })

  it('opens its mouth and gives light only with its person’s voice', () => {
    const loud = after(
      born(0, () => 1),
      { ...QUIET, loud: 0.8 },
      400,
    )
    assert.ok(loud.pose.mouth > 0.6 && loud.pose.voice > 0.6)
    const quiet = after(loud, QUIET, 2000, 400)
    assert.deepEqual([quiet.pose.mouth, quiet.pose.voice], [AT_REST.mouth, AT_REST.voice])
  })

  it('looks to the side they are at, farther for who is farther, and never behind itself', () => {
    assert.equal(lookBeside(0), 0)
    assert.ok(lookBeside(-1) < 0 && lookBeside(1) > 0)
    assert.ok(lookBeside(3) > lookBeside(1))
    assert.ok(lookBeside(50) < 0.7)
  })

  it('looks across a room at who is there: to their side, up at her and never behind itself', () => {
    const from = { x: 700, y: 600 }
    assert.deepEqual(lookAcross(from, from, 1400), { yaw: 0, pitch: 0 })
    const [near, far] = [lookAcross(from, { x: 560, y: 600 }, 1400), lookAcross(from, { x: 0, y: 600 }, 1400)]
    assert.ok(far.yaw < near.yaw && near.yaw < 0 && far.yaw > -0.7)
    assert.ok(lookAcross(from, { x: 1400, y: 300 }, 1400).pitch < 0)
    assert.ok(lookAcross(from, { x: 900, y: -9000 }, 1400).pitch >= -0.2)
  })

  it('looks nowhere in a room that is out of sight, and is as it was when that is seen again', () => {
    const nowhere = { x: 0, y: 0 }
    assert.deepEqual(lookAcross(nowhere, nowhere, 0), { yaw: 0, pitch: 0 })
    const is = after(born(0, chances(3)), { ...QUIET, ...lookAcross(nowhere, nowhere, 0) }, 300)
    assert.ok(Object.values(is.pose).every((n: number) => Number.isFinite(n)))
  })
})
