import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { BEATS, LAST, SCENE, TOLD, type Shown } from './scene.ts'

const first = (piece: Shown) => BEATS.findIndex((b) => b.shows.includes(piece))
const words = Object.values(SCENE)

describe('how Sophia works, for whoever asks to see it', () => {
  it('is told in order: they meet, she is asked, she writes, and what is decided stays', () => {
    const order = (['meets', 'asks', 'report', 'decided'] as const).map(first)
    assert.ok(order.every((at) => at > 0))
    assert.deepEqual(
      order,
      order.toSorted((a, b) => a - b),
    )
  })

  it('has her at it from when she is asked until the report is there', () => {
    const at = BEATS.flatMap((beat, i) => (beat.works ? [i] : []))
    assert.deepEqual(at, [first('asks') + 1, first('report')])
  })

  it('gives each beat long enough to be read, and is over in under twelve seconds', () => {
    for (const beat of BEATS.slice(0, LAST)) if (beat.shows.length > 0 && !beat.works) assert.ok(beat.ms >= 1500)
    assert.ok(BEATS.reduce((all, { ms }) => all + ms, 0) < 12_000)
  })

  it('says it is an example, and never that it is about whoever sees it', () => {
    assert.match(SCENE.how, /example/iu)
    for (const said of [...TOLD, SCENE.going]) assert.doesNotMatch(said, /\b(you|your|today|tomorrow|now)\b|\d/iu)
  })

  it('names nobody but Sophia', () => {
    for (const said of words) {
      const names = [...said.matchAll(/(?<=\s)\p{Lu}\p{L}+/gu)].map(([name]) => name)
      assert.deepEqual(
        [...new Set(names)].filter((name) => name !== 'Sophia' && name !== 'AI'),
        [],
        said,
      )
    }
  })
})
