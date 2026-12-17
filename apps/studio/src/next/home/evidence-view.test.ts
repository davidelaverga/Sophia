import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { evidenceFor } from './evidence-view.ts'
import { at, FIVE, NOW, need } from './test-support.ts'

const of = (kind: string, over: Parameters<typeof need>[0] extends infer T ? Partial<T> : never = {}) =>
  evidenceFor(need({ id: `${kind}:x`, kind, ...over }), NOW)

describe('the evidence on a card', () => {
  it('gives a decision the time left and when it was asked, both opening the record', () => {
    const decision = FIVE.find((n) => n.kind === 'decision')
    assert.ok(decision)
    assert.deepEqual(evidenceFor(decision, NOW), [
      { kind: 'time', label: '20 min', sub: 'left to decide', opens: 'openRecord' },
      { kind: 'asked', label: '5 min ago', sub: 'asked', opens: 'openRecord' },
    ])
  })

  it('says a permission’s time as left to answer', () => {
    const tiles = of('permission', { expiresAt: at(90) })
    assert.deepEqual(
      tiles.map((t) => [t.kind, t.sub]),
      [
        ['time', 'left to answer'],
        ['asked', 'asked'],
      ],
    )
    assert.equal(tiles[0]?.label, '2 h')
  })

  it('has no time tile when nothing expires, once it has passed, or when it cannot be read', () => {
    assert.deepEqual(
      of('decision').map((t) => t.kind),
      ['asked'],
    )
    assert.deepEqual(
      of('decision', { expiresAt: at(-1) }).map((t) => t.kind),
      ['asked'],
    )
    assert.deepEqual(
      of('decision', { expiresAt: 'soon' }).map((t) => t.kind),
      ['asked'],
    )
  })

  it('says "A moment" under a minute left', () => {
    assert.equal(of('decision', { expiresAt: new Date(NOW + 30_000).toISOString() })[0]?.label, 'A moment')
  })

  it('has no asked tile when the record’s time cannot be read, and capitalises it otherwise', () => {
    assert.deepEqual(of('permission', { at: 'never' }), [])
    assert.equal(of('permission', { at: at(0) })[0]?.label, 'Just now')
  })

  it('gives a mention its own words as a quote, closed, with when they were written', () => {
    const tiles = of('mention', { title: '  Can you check the door plan?  ' })
    assert.deepEqual(tiles, [
      { kind: 'quote', label: '“Can you check the door plan?”', sub: '5 min ago', opens: 'openRecord' },
    ])
    assert.equal(of('mention', { title: 'Hi', at: 'never' })[0]?.sub, 'Mention')
    assert.deepEqual(of('mention', { title: '   ' }), [])
  })

  it('gives a guest, a reply and a kind it does not know none', () => {
    for (const kind of ['guest', 'reply', 'poll']) assert.deepEqual(of(kind, { expiresAt: at(20) }), [], kind)
  })

  it('never gives more than two tiles', () => {
    for (const n of FIVE) assert.ok(evidenceFor(n, NOW).length <= 2)
  })
})
