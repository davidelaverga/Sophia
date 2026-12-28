import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FLOATS } from '../gears/mesh.ts'
import { highAt, leafAt, onTable, stepsOf, type Ground } from './cut.ts'

const size = { x: 8, y: 4 }
const ground = (wide: number, tall: number, of: (x: number, y: number) => number): Ground => ({
  wide,
  tall,
  size,
  high: Array.from({ length: wide * tall }, (_, i) => of(i % wide, Math.floor(i / wide))),
})
const crosses = ([a, b, c]: readonly Float32Array[]): number => {
  const by = (n: 0 | 1, one: Float32Array | undefined) => (one?.[n] ?? 0) - (a?.[n] ?? 0)
  return by(0, b) * by(1, c) - by(0, c) * by(1, b)
}
/** How much of the table its faces cover, and whether every one of them looks up. */
function faces(points: Float32Array): { area: number; isUp: boolean } {
  let [area, isUp] = [0, true]
  for (let i = 0; i < points.length; i += FLOATS * 3) {
    if (points[i + 6] !== 1) continue
    const twice = crosses([0, 1, 2].map((n) => points.slice(i + n * FLOATS, i + (n + 1) * FLOATS)))
    area += twice / 2
    isUp &&= twice >= -1e-6
  }
  return { area, isUp }
}

test('a leaf ends exactly where the ground is so high', () => {
  // Evenly up from west to east, from 0 to 800 metres: over 400 is its eastern half.
  const slope = ground(9, 5, (x) => x * 100)
  const { area, isUp } = faces(leafAt(slope, 400))
  assert.ok(isUp)
  assert.ok(Math.abs(area - (size.x * size.y) / 2) < 1e-4)
  assert.ok(Math.abs(faces(leafAt(slope, 250)).area - size.x * size.y * (550 / 800)) < 1e-4)
  assert.equal(leafAt(slope, 900).length, 0)
})

test('a valley in a mountain stays open, and an island is a piece of its own', () => {
  const crater = ground(21, 11, (x, y) => (Math.hypot(x - 10, y - 5) < 2.5 ? 0 : 500))
  const whole = size.x * size.y
  const { area } = faces(leafAt(crater, 250))
  assert.ok(area < whole * 0.95 && area > whole * 0.8)
  const island = ground(21, 11, (x, y) => (Math.hypot(x - 10, y - 5) < 2.5 ? 300 : -50))
  assert.ok(faces(leafAt(island, 0.5)).area < whole * 0.2)
})

test('the steps are as anyone would draw them, few, and begin at the coast where there is a sea', () => {
  assert.deepEqual(stepsOf(ground(3, 2, (x) => [-40, 700, 1600][x] ?? 0)), [0.5, 400, 800, 1200])
  // Nearer by, the sea is only as high as nought.
  assert.deepEqual(stepsOf(ground(3, 2, (x) => [0, 200, 420][x] ?? 0)), [0.5, 100, 200, 300, 400])
  assert.deepEqual(stepsOf(ground(3, 2, (x) => [210, 300, 460][x] ?? 0)), [250, 300, 350, 400, 450])
  assert.equal(stepsOf(ground(3, 2, () => 12)).length, 0)
})

test('north is up on the table, and between two points it is as high as between them', () => {
  const slope = ground(9, 5, (x) => x * 100)
  assert.deepEqual(onTable(slope, 0, 0), { x: -4, y: 2 })
  assert.deepEqual(onTable(slope, 8, 4), { x: 4, y: -2 })
  assert.equal(highAt(slope, 0.5, 0.5), 400)
  assert.equal(highAt(slope, 1, 1), 800)
})
