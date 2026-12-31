import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { comesBack, goesBack, isReturn, taken, wayBack } from './way-back.ts'

afterEach(() => {
  taken()
  mock.timers.reset()
})

/** The page's own clock, moved by hand. */
function clock() {
  let at = 10_000
  mock.method(performance, 'now', () => at)
  return (ms: number) => {
    at += ms
  }
}

const back = () => undefined

describe('the way back from one panel to another', () => {
  it('is for the one that opens next, and for no other', () => {
    clock()
    assert.equal(wayBack(), null)
    comesBack(back)
    assert.equal(wayBack(), back)
    // Asked twice as it is drawn, it is the same; once it is here, whatever opens after it has none.
    assert.equal(wayBack(), back)
    taken()
    assert.equal(wayBack(), null)
  })
  it('is none for what opens much later, by another press', () => {
    const goes = clock()
    comesBack(back)
    goes(1100)
    assert.notEqual(wayBack(), null)
    goes(200)
    assert.equal(wayBack(), null)
  })
  it('knows one that comes back from one that goes on', () => {
    const goes = clock()
    assert.equal(isReturn(), false)
    goesBack()
    assert.equal(isReturn(), true)
    goes(400)
    assert.equal(isReturn(), false)
  })
})
