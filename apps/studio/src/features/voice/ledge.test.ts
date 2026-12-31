import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { beyondOf, inLedge, resting, rests, rooted, round, rowOf, sprung, type Part, type Sprung } from './ledge.ts'

const part = (x: number, y: number, w: number, h: number): Part => ({ x, y, w, h, r: 8 })
const after = (from: Sprung, seconds: number): Sprung => {
  let is = from
  for (let t = 0; t < seconds; t += 1 / 60) is = sprung(is, 1 / 60)
  return is
}

describe('the ledge', () => {
  it('goes to its place without a jump, and rests there', () => {
    const from = { ...resting(part(0, 0, 100, 40)), to: part(200, 0, 300, 60) }
    const [first, last] = [sprung(from, 1 / 60), after(from, 2)]
    assert.ok(first.at.x > 0 && first.at.x < 20, String(first.at.x))
    assert.ok(rests(last))
    assert.ok(Math.abs(last.at.w - 300) < 0.2)
  })

  it('turns on its way with the speed it has', () => {
    const on = after({ ...resting(part(0, 0, 100, 40)), to: part(200, 0, 100, 40) }, 0.12)
    const back = sprung({ ...on, to: part(0, 0, 100, 40) }, 1 / 60)
    assert.ok(back.at.x > on.at.x)
  })

  it('stays where it can be drawn after a long wait', () => {
    const is = sprung({ ...resting(part(0, 0, 100, 40)), to: part(400, 0, 100, 40) }, 9)
    assert.ok(is.at.x > 0 && is.at.x < 500, String(is.at.x))
  })

  it('has all that is in the dock’s row on it, and what is over that apart', () => {
    const [dock, tools, up] = [part(350, 834, 700, 48), part(43, 840, 200, 36), part(43, 780, 200, 36)]
    assert.deepEqual(rowOf(dock, [tools], false).off, [])
    assert.deepEqual(rowOf(dock, [up], false).off, [up])
    // On a phone they are two rows of one.
    assert.deepEqual(rowOf(dock, [up], true).off, [])
    assert.deepEqual(round([dock, tools], 6, 30), { x: 37, y: 828, w: 1019, h: 60, r: 30 })
    assert.equal(round([], 6, 30), null)
  })

  it('shows what stands on it as far as it has come, and leaves alone what isn’t its to hold', () => {
    const goes = { at: part(400, 0, 200, 50), to: part(20, 0, 900, 50) }
    // The switch at its left is there before the surface is.
    assert.deepEqual(beyondOf(part(30, 5, 200, 40), [goes]), { left: 370, right: 0, top: 0 })
    assert.equal(beyondOf(part(410, 5, 100, 40), [goes]), null)
    assert.equal(beyondOf(part(30, 5, 200, 40), [{ ...goes, at: goes.to }]), null)
    // Over it, on another that is there already, or on none.
    const over = part(30, -80, 200, 40)
    assert.equal(beyondOf(over, [goes, { at: part(24, -86, 212, 52), to: part(24, -86, 212, 52) }]), null)
    assert.equal(beyondOf(over, [goes]), null)
  })

  it('lets a part out from its own edge, and keeps it part of it', () => {
    const [ledge, says] = [part(40, 830, 1000, 60), part(60, 760, 300, 60)]
    const out = inLedge(says, ledge)
    assert.ok(out.y > ledge.y && out.y + out.h < ledge.y + ledge.h)
    assert.ok(out.x >= ledge.x && out.x + out.w <= ledge.x + ledge.w)
    const on = rooted(says, ledge)
    assert.ok(on.y === says.y && on.y + on.h > ledge.y)
    // One far over it is on its own.
    assert.deepEqual(rooted(part(60, 300, 300, 60), ledge), part(60, 300, 300, 60))
  })
})
