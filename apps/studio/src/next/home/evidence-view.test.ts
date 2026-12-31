import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { evidenceFor } from './evidence-view.ts'
import { at, FIVE, NOW, need } from './test-support.ts'

const of = (kind: string, over: Parameters<typeof need>[0] extends infer T ? Partial<T> : never = {}) =>
  evidenceFor(need({ id: `${kind}:x`, kind, ...over }), NOW)

describe('the evidence on a card', () => {
  it('gives a decision when it was asked, opening the record: its time left is the state line’s', () => {
    const decision = FIVE.find((n) => n.kind === 'decision')
    assert.ok(decision?.expiresAt, 'the fixture decision expires')
    assert.deepEqual(evidenceFor(decision, NOW), [
      { kind: 'asked', label: '5 min ago', sub: 'asked', opens: 'openRecord' },
    ])
  })

  it('gives no time tile, whatever the expiry: a card says its deadline once', () => {
    for (const expiresAt of [at(90), at(20), at(-1), 'soon', null]) {
      for (const kind of ['decision', 'permission']) {
        assert.deepEqual(
          of(kind, { expiresAt }).map((t) => t.kind),
          ['asked'],
          `${kind} ${String(expiresAt)}`,
        )
      }
    }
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
