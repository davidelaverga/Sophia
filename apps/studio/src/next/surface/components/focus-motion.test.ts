import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { msOf, startFrom, tabTarget } from './focus-motion.ts'

const view = { left: 100, top: 50, width: 600, height: 400 }

describe('where a focus view starts', () => {
  it('moves the view’s centre onto the card’s and shrinks it to the card’s width', () => {
    const card = { left: 0, top: 0, width: 300, height: 200 }
    // card centre (150,100), view centre (400,250)
    assert.equal(startFrom(card, view), 'translate(-250.0px, -150.0px) scale(0.500)')
  })

  it('never grows the view past itself', () => {
    const card = { left: 0, top: 0, width: 900, height: 200 }
    assert.match(startFrom(card, view) ?? '', /scale\(1\.000\)$/)
  })

  it('has no move to make when the card has no place, or a box has no size', () => {
    assert.equal(startFrom(null, view), null)
    assert.equal(startFrom({ left: 0, top: 0, width: 0, height: 10 }, view), null)
    assert.equal(startFrom({ left: 0, top: 0, width: 10, height: 10 }, { ...view, width: 0 }), null)
    assert.equal(startFrom({ left: 0, top: 0, width: 10, height: 10 }, { ...view, height: 0 }), null)
  })

  it('has no move to make when the card already stands where the view does', () => {
    assert.equal(startFrom(view, view), null)
    assert.equal(startFrom({ left: 100.4, top: 50.3, width: 600, height: 400 }, view), null)
  })
})

describe('a CSS time in milliseconds', () => {
  it('reads ms and s, with a fraction', () => {
    assert.equal(msOf('320ms'), 320)
    assert.equal(msOf('0.3s'), 300)
    assert.equal(msOf(' 2s '), 2000)
    assert.equal(msOf('1.5ms'), 1.5)
  })

  it('is zero for anything else, so a missing token means no motion', () => {
    for (const value of ['', 'none', '12', 'ms', '-5ms', '1m', 'calc(1s)', '1e3ms', '.s'])
      assert.equal(msOf(value), 0, value)
  })
})

describe('where Tab goes inside the view', () => {
  const items = ['a', 'b', 'c']

  it('goes round: forward from the last to the first, back from the first to the last', () => {
    assert.equal(tabTarget(items, 'c', false), 'a')
    assert.equal(tabTarget(items, 'a', true), 'c')
  })

  it('leaves Tab alone in the middle, and at the ends going inward', () => {
    assert.equal(tabTarget(items, 'b', false), null)
    assert.equal(tabTarget(items, 'b', true), null)
    assert.equal(tabTarget(items, 'a', false), null)
    assert.equal(tabTarget(items, 'c', true), null)
  })

  it('brings the focus in when it is outside the view or nowhere', () => {
    assert.equal(tabTarget(items, 'x', false), 'a')
    assert.equal(tabTarget(items, 'x', true), 'c')
    assert.equal(tabTarget(items, null, true), 'c')
    assert.equal(tabTarget(items, null, false), null)
  })

  it('holds still with a single item: it is both first and last', () => {
    assert.equal(tabTarget(['a'], 'a', false), 'a')
    assert.equal(tabTarget(['a'], 'a', true), 'a')
  })

  it('leaves Tab alone when nothing can take the focus', () => {
    assert.equal(tabTarget([], null, false), null)
    assert.equal(tabTarget([], 'a', true), null)
  })
})
