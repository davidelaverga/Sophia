import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  dragBy,
  LET_GO,
  msOf,
  releaseOf,
  restMs,
  SPEED_WINDOW_MS,
  speedAt,
  speedOf,
  startFrom,
  tabTarget,
} from './focus-motion.ts'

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

describe('dragging the larger view down', () => {
  it('follows the finger down, and resists it up', () => {
    assert.equal(dragBy(0), 0)
    assert.equal(dragBy(120), 120)
    assert.equal(dragBy(-100), -30)
    assert.ok(dragBy(-400) > -100, 'four times the pull is nowhere near four times the give')
  })

  it('lets go when dragged far enough, whatever the speed', () => {
    assert.equal(releaseOf(120, 0, 400), 'dismiss')
    assert.equal(releaseOf(119, 0, 400), 'settle')
  })

  it('lets go on a flick from a real drag, and not on a twitch', () => {
    assert.equal(releaseOf(40, LET_GO.speed, 400), 'dismiss')
    assert.equal(releaseOf(40, LET_GO.speed - 0.01, 400), 'settle')
    assert.equal(releaseOf(LET_GO.least - 1, 3, 400), 'settle')
  })

  it('never lets go upward, nor for a view with no height', () => {
    assert.equal(releaseOf(-200, 3, 400), 'settle')
    assert.equal(releaseOf(0, 3, 400), 'settle')
    assert.equal(releaseOf(200, 3, 0), 'settle')
  })

  it('leaves at the speed it was thrown, within its bounds', () => {
    assert.equal(restMs(400, 2, 160, 320), 200)
    assert.equal(restMs(400, 10, 160, 320), 160, 'never faster than the least')
    assert.equal(restMs(400, 0.5, 160, 320), 320, 'never slower than the most')
    assert.equal(restMs(400, 0, 160, 320), 320, 'a finger that had stopped takes the most')
  })

  it('reads the finger’s speed from two moments', () => {
    assert.equal(speedOf({ y: 100, t: 0 }, { y: 160, t: 100 }), 0.6)
    assert.equal(speedOf({ y: 100, t: 5 }, { y: 160, t: 5 }), 0)
    assert.equal(speedOf({ y: 160, t: 0 }, { y: 100, t: 100 }), -0.6)
  })
})

describe('the finger’s speed as it lets go', () => {
  it('is what it did in its last tenth of a second, up to the release', () => {
    const moves = [
      { y: 300, t: 1000 },
      { y: 340, t: 1040 },
      { y: 390, t: 1080 },
    ]
    assert.equal(speedAt(moves, { y: 400, t: 1090 }), 100 / 90)
  })

  it('is nothing for a finger that moved fast and then held still (Codex P2 on #669)', () => {
    const moves = [
      { y: 300, t: 0 },
      { y: 350, t: 40 },
    ]
    assert.equal(speedAt(moves, { y: 350, t: 2040 }), 0)
    assert.equal(releaseOf(50, speedAt(moves, { y: 350, t: 2040 }), 400), 'settle')
  })

  it('looks no further back than the window, and is nothing with no move in it', () => {
    const old = { y: 0, t: 0 }
    const recent = { y: 90, t: 1000 - SPEED_WINDOW_MS }
    assert.equal(speedAt([old, recent], { y: 100, t: 1000 }), 10 / SPEED_WINDOW_MS)
    assert.equal(speedAt([old], { y: 100, t: 1000 }), 0)
    assert.equal(speedAt([], { y: 100, t: 1000 }), 0)
  })
})
