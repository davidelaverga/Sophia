import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { keyOf, type Keys } from './keys.ts'
import { zoomed } from './under.ts'

const NONE = { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }
const said = (pressed: Partial<typeof NONE> & { key: string }): string => {
  const all: string[] = []
  const does: Keys = {
    finds: () => all.push('find'),
    writes: () => all.push('address'),
    steps: (by) => all.push(`step ${String(by)}`),
    zooms: (by) => all.push(`zoom ${String(by)}`),
    rests: () => all.push('rest'),
  }
  keyOf({ ...NONE, ...pressed })?.(does)
  return all.join(' ')
}
describe('the keys of the browser', () => {
  it('are those of any other', () => {
    assert.equal(said({ key: 'f', ctrlKey: true }), 'find')
    assert.equal(said({ key: 'L', metaKey: true }), 'address')
    assert.equal(said({ key: 'ArrowLeft', altKey: true }), 'step -1')
    assert.equal(said({ key: '+', ctrlKey: true, shiftKey: true }), 'zoom 1')
    assert.equal(said({ key: 'Escape' }), 'rest')
  })
  it('leave the app its own: its light, its search, and what is written', () => {
    assert.equal(said({ key: 'l', ctrlKey: true, shiftKey: true }), '')
    assert.equal(said({ key: 'k', ctrlKey: true }), '')
    assert.equal(said({ key: 'f' }), '')
  })
})
describe('how large a page is', () => {
  it('goes a step at a time, no further than it can be read, and back to how it was made', () => {
    assert.equal(zoomed(1, 1), 1.1)
    assert.equal(zoomed(0.5, -1), 0.5)
    assert.equal(zoomed(2, 1), 2)
    assert.equal(zoomed(1.7, 0), 1)
  })
})
