// A page over a place of the room is where that is, corner by corner (quad.ts).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { at, onto, type Quad } from './quad.ts'

const PAGE = { w: 1280, h: 800 }
const CORNERS = [
  { x: 0, y: 0 },
  { x: PAGE.w, y: 0 },
  { x: PAGE.w, y: PAGE.h },
  { x: 0, y: PAGE.h },
]
const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6

describe('a page over a place of the room', () => {
  it('has its four corners there, square or narrower at one end', () => {
    const square: Quad = [
      { x: 100, y: 50 },
      { x: 740, y: 50 },
      { x: 740, y: 450 },
      { x: 100, y: 450 },
    ]
    const leans: Quad = [
      { x: 100, y: 50 },
      { x: 740, y: 48 },
      { x: 722, y: 440 },
      { x: 118, y: 444 },
    ]
    for (const quad of [square, leans]) {
      const by = onto(quad, PAGE.w, PAGE.h)
      CORNERS.forEach((corner, i) => {
        const is = quad[i]
        assert.ok(is && near(at(by, corner), is))
      })
    }
    assert.ok(near(at(onto(square, PAGE.w, PAGE.h), { x: 640, y: 400 }), { x: 420, y: 250 }))
  })
})
