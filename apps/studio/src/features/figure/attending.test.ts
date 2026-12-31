import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { attendsNow, doesIt, doesNow, doingNow, looksTo, talksAloud } from './attending.ts'

let now = 0
beforeEach(() => {
  now = 1000
  mock.method(performance, 'now', () => now)
})
afterEach(() => {
  talksAloud(null)
  looksTo(() => null, 0)
  mock.restoreAll()
})
const door = { x: 10, y: 20 }
const her = { x: 500, y: 600 }

describe('what one’s own figure attends to on Home', () => {
  it('looks at what happens, a moment after it does, and for a while', () => {
    looksTo(() => door, 800)
    assert.equal(attendsNow(now).at, null)
    assert.deepEqual(attendsNow(now + 100).at, door)
    assert.equal(attendsNow(now + 900).at, null)
  })
  it('talks as loud as its person, and hears Sophia out with its mouth shut', () => {
    let hers = false
    talksAloud({ loud: () => 0.6, hers: () => hers, at: () => her })
    assert.deepEqual(attendsNow(now), { at: her, loud: 0.6, hears: false })
    hers = true
    assert.deepEqual(attendsNow(now), { at: her, loud: null, hears: true })
  })
  it('looks at what happens though one talks, and at her again after it', () => {
    talksAloud({ loud: () => 0, hers: () => true, at: () => her })
    looksTo(() => door, 500)
    assert.deepEqual(attendsNow(now + 200).at, door)
    assert.deepEqual(attendsNow(now + 700).at, her)
  })
  it('does one thing at a time: the last', () => {
    doesIt('nod')
    doesIt('clap', 40)
    assert.deepEqual(doingNow(), { gesture: 'clap', since: 1040 })
  })
  it('begins with the first picture of it, and not at all once that is too late', () => {
    doesIt('hello')
    // It is drawn 1.2 s after it was asked for, and all of it is seen.
    assert.equal(doesNow(2200)?.since, 2200)
    assert.equal(doesNow(2240)?.since, 2200)
    doesIt('clap')
    assert.equal(doesNow(9000), null)
  })
})
