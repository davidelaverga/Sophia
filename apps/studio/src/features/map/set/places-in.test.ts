// What of the room is under a pointer (places-in.ts), and the way from the eye through it (lie.ts).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { onStage } from '../camera.ts'
import { eyeIn, onMapFrom, onTable, rayIn } from './lie.ts'
import { NAMED, placeAt, PLACES } from './places-in.ts'
import { layFor, lookOf, placeIn, SEATED, TABLE, type Place3 } from './place.ts'

type Three = readonly [number, number, number]
const to = (from: Place3, at: Place3) => {
  const [x, y, z] = [at.x - from.x, at.y - from.y, at.z - from.z]
  const long = Math.hypot(x, y, z)
  return { from: [from.x, from.y, from.z] as Three, way: [x / long, y / long, z / long] as Three }
}

describe('a place of the room', () => {
  const middle = { x: 0, y: -1, z: 1.9 }
  it('is the one that is before the eye', () => {
    for (const place of PLACES) assert.equal(placeAt(to(middle, NAMED[place])), place)
  })

  it('is none on a bare wall, nor on the floor', () => {
    assert.equal(placeAt(to(middle, { x: 5.4, y: 1, z: 1.8 })), null)
    assert.equal(placeAt(to(middle, { x: 3.4, y: 2.4, z: 0 })), null)
  })

  it('is what hides it, where something does', () => {
    // Low over the table, from its far side, the wood is before the windows.
    assert.equal(placeAt(to({ x: 1.5, y: 1.5, z: 1 }, { x: -1.2, y: -1.6, z: TABLE.z - 0.1 })), 'table')
  })
})

describe('the way from the eye through a place of the window', () => {
  it('goes to what is seen there', () => {
    const window = { w: 1280, h: 720 }
    const place = placeIn({ x: 0, y: 64, w: 1280, h: 656 })
    const lay = layFor({ left: 0, top: 0, right: 900, bottom: 400 })
    const { c, view } = lookOf(place, SEATED.wide, lay, window)
    const lie = onTable(lay)
    const eye = eyeIn(lie, c, view)
    for (const at of [NAMED.board, NAMED.table, { x: 1, y: 3, z: 1.2 }]) {
      const { z, ...on } = onMapFrom(lie, at)
      const ray = rayIn(lie, c, view, onStage(c, view, on, z))
      const want = to(eye, at)
      ray.way.forEach((n, i) => assert.ok(Math.abs(n - (want.way[i] ?? 0)) < 1e-3))
    }
  })
})
