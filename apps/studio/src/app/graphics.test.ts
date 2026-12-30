import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { dotsOf, finishOf } from '../features/map/scene/finish.ts'
import { WATCH, watched, type Watch } from '../features/map/scene/watch.ts'
import { hears, mindOf, type Graphics, type Heard, type Mind } from './graphics-mind.ts'
import { pressOf, saidOf } from './graphics-said.ts'

/** All of it heard one after another: how it is then, and what was said of it. */
function after(choice: Graphics, ...all: Heard[]) {
  const said: string[] = []
  let mind: Mind = mindOf(choice)
  for (const heard of all) {
    const next = hears(mind, heard)
    mind = next.mind
    if (next.says) said.push(next.says.is)
  }
  return { mind, level: mind.level, said }
}
const quick: Heard = { is: 'starts', card: 'quick' }
const slow = (took = 40): Heard => ({ is: 'went', slow: true, took })
const well: Heard = { is: 'went', slow: false, took: 16 }
const wells = (n: number) => Array.from({ length: n }, () => well)

describe('how much is drawn, by itself', () => {
  it('begins with what the device can take, and says nothing of that', () => {
    assert.deepEqual([after('auto', quick).level, after('auto', quick).said], ['high', []])
    assert.equal(after('auto', { is: 'starts', card: 'slow' }).level, 'low')
    assert.equal(after('low', quick).level, 'low')
  })

  it('goes to less when it is slow, says so, and comes back once', () => {
    const less = after('auto', quick, slow())
    assert.deepEqual([less.level, less.said], ['medium', ['lowered']])
    const back = after('auto', quick, slow(), ...wells(8))
    assert.deepEqual([back.level, back.said], ['high', ['lowered', 'raised']])
    // What was too much twice isn't tried again.
    const twice = after('auto', quick, slow(), ...wells(8), slow(), ...wells(30))
    assert.deepEqual([twice.level, twice.said], ['medium', ['lowered', 'raised', 'lowered']])
  })

  it('puts it back where less made no difference, and leaves it', () => {
    const same = after('auto', quick, slow(40), slow(39), slow(40), slow(40))
    assert.deepEqual([same.level, same.said], ['high', ['lowered', 'same']])
  })

  it('has less while the battery is low, and what there was once it charges', () => {
    const low: Heard = { is: 'battery', low: true }
    assert.deepEqual(after('auto', quick, low, low, ...wells(20)).said, ['saves'])
    const charged = after('auto', quick, low, { is: 'battery', low: false })
    assert.deepEqual([charged.level, charged.said], ['high', ['saves', 'charges']])
  })
})

describe('how much is drawn, as someone chose', () => {
  it('is never changed for them: less is offered, and once', () => {
    const { level, said } = after('high', quick, slow(), slow(), slow(), { is: 'battery', low: true })
    assert.deepEqual([level, said], ['high', ['offers']])
    assert.deepEqual(after('low', slow()).said, [])
  })

  it('goes by the device again as soon as they leave it to it', () => {
    assert.equal(after('low', quick, { is: 'chose', choice: 'auto' }).level, 'high')
  })

  it('says in one line what it did, with the way back or what is offered beside it', () => {
    const lowered = { is: 'lowered', level: 'medium', was: 'high' } as const
    assert.deepEqual(pressOf(lowered), { act: 'Undo', to: 'high' })
    assert.equal(saidOf({ ...lowered, is: 'offers' }), 'High graphics are slow here')
    assert.deepEqual(pressOf({ ...lowered, is: 'offers' }), { act: 'Use Medium', to: 'medium' })
    assert.equal(pressOf({ ...lowered, is: 'same' }), null)
  })
})

const run = (gaps: number[], steps = 0) => {
  let watch: Watch = WATCH
  return gaps.flatMap((gap) => {
    const next = watched(watch, gap, steps)
    watch = next.watch
    return next.went ? [next.went] : []
  })
}

describe('how it goes while something moves', () => {
  it('is told only after a good while of it, and not for one hitch', () => {
    assert.deepEqual(run(Array<number>(95).fill(40)), [])
    assert.deepEqual(run(Array<number>(96).fill(40)), [{ slow: true, took: 40 }])
    assert.deepEqual(run([...Array<number>(95).fill(16), 200]), [{ slow: false, took: 16 }])
    // Half of it slow and half of it not is neither.
    assert.deepEqual(run([...Array<number>(48).fill(40), ...Array<number>(48).fill(16)]), [])
  })
  it('isn’t well where only fewer dots keep it so, and a tab that was away isn’t slow', () => {
    assert.deepEqual(run(Array<number>(96).fill(16), 2), [{ slow: true, took: 16 }])
    assert.deepEqual(run(Array<number>(200).fill(5000)), [])
  })
})

describe('what each comes to in the room', () => {
  it('gives back nothing, softly and clearly, from less to more', () => {
    assert.deepEqual(
      (['low', 'medium', 'high'] as const).map((one) => finishOf(one, false).gives),
      [0, 1, 2],
    )
  })
  it('is as sharp at rest in each, but on a card that was slow from the first', () => {
    for (const one of ['low', 'medium', 'high'] as const) assert.equal(dotsOf(1, finishOf(one, false), 2), 2, one)
    assert.equal(dotsOf(finishOf('low', false).moves, finishOf('low', false), 2), 1)
    assert.equal(dotsOf(1, finishOf('low', true), 2), 1)
    assert.equal(dotsOf(1, finishOf('high', false), 1), 2)
  })
})
