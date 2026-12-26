import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LOUD, NOTES, soundOf, type Heard } from './sounds.ts'

const TALKS: Heard = { talks: true, muted: false, deaf: null, near: 'here', mode: 'listen' }
const goes = (is: Partial<Heard>, was: Partial<Heard> = {}) => soundOf({ ...TALKS, ...was }, { ...TALKS, ...is })
const FAR = { near: 'far', mode: 'offline' } as const

describe('what is heard of a talk, besides the two', () => {
  it('tells apart, with nothing seen, each thing that happens to it', () => {
    const all = [
      goes({}, { talks: false }),
      goes({ talks: false }),
      goes({ muted: true }),
      goes({ deaf: 'gone' }),
      goes(FAR),
    ]
    assert.deepEqual(all, ['joined', 'ended', 'letGo', 'fell', 'broke'])
    assert.equal(new Set(all).size, all.length)
  })
  it('sounds the same whenever both hear each other again, whatever had happened', () => {
    for (const was of [{ muted: true }, { deaf: 'gone' }, FAR] as const) assert.equal(goes({}, was), 'joined')
  })
  it('is silent in writing, and while nothing changes', () => {
    assert.equal(goes({ ...FAR, talks: false }, { talks: false }), null)
    assert.equal(goes({}), null)
    assert.equal(goes({ mode: 'think' }), null)
    assert.equal(goes({ mode: 'speak' }, { mode: 'think' }), null)
    // That she has done speaking is heard already.
    assert.equal(goes({}, { mode: 'speak' }), null)
    assert.equal(goes(FAR, FAR), null)
    // Weak isn't gone: it is seen, and heard in the voices.
    assert.equal(goes({ near: 'weak', mode: 'offline' }), null)
    assert.equal(goes({}, { near: 'weak', mode: 'offline' }), null)
  })
  it('is calm: soft from its first moment to its last, low, and far under her voice', () => {
    assert.ok(LOUD <= 0.03)
    for (const [name, notes] of Object.entries(NOTES))
      for (const { hz, comes, goes: ends, loud } of notes) {
        assert.ok(comes >= 0.09 && ends >= 0.9, `${name} is sudden`)
        assert.ok(hz <= 440 && loud <= 0.8, `${name} is sharp`)
      }
  })
})
