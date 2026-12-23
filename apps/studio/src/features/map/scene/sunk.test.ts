// What leaves the table goes under it with its shadow (scene.ts): nothing dark is left where a pile stood.
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { floorFours, sunk } from './scene.ts'
import { AT, type Solid } from './solids.ts'

/** How dark the shadow of a solid is where it stands: the last of its second vector. */
const dark = (s: Solid) => floorFours(s, s.to, 0)[7] ?? 0

it('the shadow of a pile goes under the floor with the pile', () => {
  const to = Array.from({ length: Math.max(...Object.values(AT)) + 4 }, () => 0)
  to[AT.w] = 120
  to[AT.h] = 80
  to[AT.tall] = 20
  to[AT.grown] = 1
  const foot: Solid = {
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
  assert.ok(dark(foot) > 0.5)
  assert.equal(dark(sunk(foot)), 0)
})
