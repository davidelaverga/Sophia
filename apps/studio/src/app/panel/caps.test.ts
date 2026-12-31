import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { capsOf, nameOf } from './caps.ts'

describe('a key’s label', () => {
  it('is told key by key', () => {
    assert.deepEqual(capsOf('Ctrl+K'), ['Ctrl', 'K'])
    assert.deepEqual(capsOf('Ctrl+Shift+L'), ['Ctrl', 'Shift', 'L'])
    assert.deepEqual(capsOf('⌘⇧K'), ['⌘', '⇧', 'K'])
    for (const one of ['C', '/', '?', '+', 'Esc']) assert.deepEqual(capsOf(one), [one])
  })
  it('is the one that was pressed, by whatever name the browser has for it', () => {
    assert.equal(nameOf('Control'), 'ctrl')
    assert.equal(nameOf('k'), nameOf('K'))
    assert.equal(nameOf('Escape'), 'esc')
  })
})
