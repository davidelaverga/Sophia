import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { after, BEATS, LAST, oneOf, ROUNDS, SCENE, type Shown } from './scene.ts'

const first = (piece: Shown) => BEATS.findIndex((b) => b.shows.includes(piece))

describe('what someone new sees beside the sign-in', () => {
  it('is played twice and then stays as it ends', () => {
    let is = { beat: 0, round: 1 }
    const seen = [is.beat]
    for (let i = 0; i < 40; i += 1) {
      const next = after(is.beat, is.round)
      if (next.beat === is.beat) break
      is = next
      seen.push(is.beat)
    }
    assert.equal(seen.length, BEATS.length * ROUNDS)
    assert.equal(is.beat, LAST)
  })

  it('has what was asked before it is to be decided, and that before it is on the day', () => {
    const order = (['live', 'asks', 'decision', 'day'] as const).map(first)
    assert.deepEqual(
      order,
      order.toSorted((a, b) => a - b),
    )
    assert.ok(BEATS[LAST]?.chosen)
  })

  it('has one piece at a time where there is room for one', () => {
    for (const beat of BEATS) assert.ok(oneOf(beat).length <= 1)
  })

  it('says it is an example', () => {
    assert.match(SCENE.project, /example/iu)
    assert.match(SCENE.day.where, /example/iu)
  })
})
