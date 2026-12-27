import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { herAt, land, leftAt, openWay, take, whereLeft } from './passage.ts'

const rect = { x: 10, y: 20, width: 100, height: 40 } as DOMRect
const frames: (() => void)[] = []
globalThis.requestAnimationFrame = (then) => frames.push(() => then(0))

function way() {
  const said: string[] = []
  const close = openWay({
    rects: () => new Map([['lead', rect]]),
    her: () => ({ x: 1, y: 2, size: 3 }),
    taken: () => said.push('taken'),
    land: () => said.push('land'),
    gives: () => said.push('gives'),
    does: (mode) => said.push(mode),
  })
  return { said, close }
}

describe('from the way in to what it leads to', () => {
  afterEach(() => frames.splice(0).forEach((f) => f()))

  it('gives nothing where nobody came that way', () => {
    assert.equal(take(), null)
    assert.equal(herAt(), null)
    assert.doesNotThrow(land)
  })

  it('gives each piece from where it stands, and is told once', () => {
    const { said, close } = way()
    assert.equal(take()?.get('lead'), rect)
    // Asked again as it is drawn: the same, and nothing is taken twice.
    assert.equal(take()?.get('lead'), rect)
    assert.deepEqual(said, ['taken'])
    // Gone with the way in, also where no frame was drawn since.
    close()
    assert.equal(take(), null)
  })

  it('is told that another place is there', () => {
    const { said, close } = way()
    land()
    assert.deepEqual(said, ['land'])
    close()
    land()
    assert.deepEqual(said, ['land'])
  })

  it('has her from where Home left her, once', () => {
    leftAt({ x: 5, y: 6, size: 46 })
    assert.deepEqual(whereLeft(), { x: 5, y: 6, size: 46 })
    assert.equal(whereLeft(), null)
  })
})
