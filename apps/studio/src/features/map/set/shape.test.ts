// The room's shape, as the app is given it (shape.ts): whole, light enough for a modest card, and where place.ts has it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { TABLE } from './place.ts'
import { MEETING } from './office.ts'
import { REACH, shapeOf } from './shape.ts'

const read = (of: string) => shapeOf(readFileSync(new URL(`./solid/${of}/shape.txt`, import.meta.url), 'utf8'))
const metres = (n = 0) => (n / 65535) * 2 * REACH - REACH

for (const of of [...MEETING, 'study'])
  describe(`the room’s shape: ${of}`, () => {
    const { points, faces, ends } = read(of)
    it('is whole: every face is of points it has', () => {
      assert.ok(faces.length > 0 && faces.length % 3 === 0 && points.length % 6 === 0)
      assert.ok(faces.every((i) => i < points.length / 6))
    })

    it('is light enough for a modest card', () => {
      assert.ok(faces.length / 3 < 46_000, String(faces.length / 3))
    })

    it('has every part of it, one after another', () => {
      assert.equal(ends[3], faces.length)
      assert.ok(ends.every((n, i) => n % 3 === 0 && n >= (ends[i - 1] ?? 1)))
      if (of !== 'study') assert.ok(ends[1] > ends[0] && ends[2] > ends[1])
    })

    it('has its table where the page has it', () => {
      const top: number[] = []
      if (of === 'study') return
      for (let i = 0; i < points.length; i += 6) {
        const out = Math.hypot(metres(points[i]), metres(points[i + 1]))
        // The backs of the chairs round it are as high.
        if (Math.abs(metres(points[i + 2]) - TABLE.z) < 0.002 && out < TABLE.r + 0.2) top.push(out)
      }
      assert.ok(top.length > 100)
      assert.ok(Math.abs(Math.max(...top) - TABLE.r) < 0.12, String(Math.max(...top)))
    })
  })
