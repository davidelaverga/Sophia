// The room's shape, as the app is given it (shape.ts): whole, light enough for a modest card, and where place.ts has it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { TABLE } from './place.ts'
import { REACH, shapeOf } from './shape.ts'

const { points, faces } = shapeOf(readFileSync(new URL('./solid/shape.txt', import.meta.url), 'utf8'))
const metres = (n = 0) => (n / 65535) * 2 * REACH - REACH

describe('the room’s shape', () => {
  it('is whole: every face is of points it has', () => {
    assert.ok(faces.length > 0 && faces.length % 3 === 0 && points.length % 6 === 0)
    assert.ok(faces.every((i) => i < points.length / 6))
  })

  it('is light enough for a modest card', () => {
    assert.ok(faces.length / 3 < 30_000, String(faces.length / 3))
  })

  it('has its table where the page has it', () => {
    const top: number[] = []
    for (let i = 0; i < points.length; i += 6) {
      const out = Math.hypot(metres(points[i]), metres(points[i + 1]))
      // The backs of the chairs round it are as high.
      if (Math.abs(metres(points[i + 2]) - TABLE.z) < 0.002 && out < TABLE.r + 0.2) top.push(out)
    }
    assert.ok(top.length > 100)
    assert.ok(Math.abs(Math.max(...top) - TABLE.r) < 0.12, String(Math.max(...top)))
  })
})
