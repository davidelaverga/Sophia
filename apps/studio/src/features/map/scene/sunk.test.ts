// What leaves the table goes under it with its shadow (scene.ts): nothing dark is left where a pile stood.
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { floorFours, sunk } from './scene.ts'
import { AT, type Solid } from './solids.ts'

/** How dark the shadow of a solid is where it stands: the last of its second vector. */
const dark = (s: Solid) => floorFours(s, s.to, 0)[7] ?? 0

function footOfPile(): Solid {
  const to = Array.from({ length: Math.max(...Object.values(AT)) + 4 }, () => 0)
  to[AT.w] = 120
  to[AT.h] = 80
  to[AT.tall] = 20
  to[AT.grown] = 1
  return {
    id: 'foot',
    kind: 0,
    to,
    round: 4,
    bevel: 1,
    outline: false,
    warm: false,
    order: 0,
    casts: 60,
  } as never
}
const partly = (from: readonly number[], to: readonly number[], t: number) =>
  to.map((n, i) => (from[i] ?? 0) * (1 - t) + n * t)

it('the shadow of a pile goes under the floor with the pile', () => {
  const foot = footOfPile()
  const gone = sunk(foot)
  assert.ok(dark(foot) > 0.5)
  assert.equal(dark(gone), 0)
  assert.ok((floorFours(gone, partly(foot.to, gone.to, 0.5), 0)[7] ?? 0) < dark(foot))
})

it('there is none before anything of the pile is over the floor', () => {
  const foot = footOfPile()
  const under = foot.to.map((n, i) => (i === AT.z ? -48 : n))
  assert.equal(floorFours(foot, partly(under, foot.to, 0.2), 0)[7], 0)
})
