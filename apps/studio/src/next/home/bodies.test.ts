import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { bodyOf, drawBody, restBody, stepBody } from './bodies.ts'
import type { Body, Heading } from './bodies.ts'
import { LIES_MS } from './travel.ts'

const PLACE = { left: 40, top: 60, right: 340, bottom: 260 }
const HOME: Heading = { x: 0, y: 0, size: 1, away: 0, held: false }
const LIE = { x: 400, y: 600, along: [90, 0] as const, down: [0, 30] as const }

/** An element as far as a body writes on it. */
function element() {
  const own: Record<string, string> = {}
  const style = {
    transform: '',
    opacity: '',
    setProperty: (name: string, value: string) => {
      own[name] = value
    },
  }
  return { el: { style } as unknown as HTMLElement, style, own }
}

function run(body: Body, to: Heading, seconds: number): boolean {
  let on = true
  for (let t = 0; t < seconds; t += 1 / 60) on = stepBody(body, to, 1 / 60)
  return on
}

describe('one thing on Home', () => {
  it('waits on its piece, comes up when its turn is, and rests standing', () => {
    const body = bodyOf('a', element().el, PLACE, 100)
    run(body, HOME, 1)
    assert.equal(body.up.at, 0)
    body.waits = null
    assert.equal(run(body, HOME, 4), false)
    assert.ok(Math.abs(body.up.at - 1) < 0.01)
  })

  it('goes back down to its piece once its press settled it', () => {
    const body = bodyOf('a', element().el, PLACE, null)
    body.going = true
    assert.equal(run(body, HOME, 4), false)
    assert.ok(body.up.at < 0.01)
  })

  it('lies down on its piece as Home is left, in the time the room gives it, and comes back up if it stays', () => {
    const body = bodyOf('a', element().el, PLACE, null)
    body.leaves = true
    run(body, HOME, LIES_MS / 1000)
    assert.ok(body.up.at < 0.12, String(body.up.at))
    body.leaves = false
    run(body, HOME, 4)
    assert.ok(Math.abs(body.up.at - 1) < 0.01)
  })

  it('leans into the way it is carried, and never far', () => {
    const body = bodyOf('a', element().el, PLACE, null)
    let most = 0
    for (let i = 0; i < 40; i += 1) {
      stepBody(body, { ...HOME, x: i * 60, held: true }, 1 / 60)
      most = Math.max(most, Math.abs(body.tilt.at))
    }
    assert.ok(most > 1 && most < 12, String(most))
  })

  it('stands on whole pixels with nothing turned once it rests, and its words are there', () => {
    const { el, style, own } = element()
    const body = bodyOf('a', el, PLACE, null)
    restBody(body, { ...HOME, x: 3.4, y: -2.6 })
    drawBody(body, HOME, null, { left: 0, top: 0 }, true)
    assert.equal(style.transform, 'matrix(1,0,0,1,3,-3)')
    assert.equal(style.opacity, '')
    assert.equal(own['--seen'], '1')
  })

  it('is not seen before its turn, and is gone when it is back on its piece', () => {
    const { el, style } = element()
    const body = bodyOf('a', el, PLACE, 100)
    drawBody(body, HOME, LIE, { left: 0, top: 0 }, false)
    assert.equal(style.opacity, '0')
    const gone = bodyOf('b', el, PLACE, null)
    gone.going = true
    restBody(gone, HOME)
    drawBody(gone, HOME, LIE, { left: 0, top: 0 }, true)
    assert.equal(style.opacity, '0')
  })
})
