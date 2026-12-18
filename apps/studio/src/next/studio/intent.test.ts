import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pressed, sameSaid, type Said } from './intent.ts'

const version = (id: string, sum: string) => ({ id, number: 1, entrySha256: sum, manifestSha256: 'm' })
const first: Said = { words: 'Make the note required', elementId: 'note', version: version('b2', 'aaa'), viewId: 'v2' }
const later: Said = { words: 'Shorter title', elementId: 'title', version: version('b1', 'bbb'), viewId: 'v1' }

test('after no reply, a press carries the open intent, not what the form holds now', () => {
  assert.equal(pressed({ status: 'unknown', args: first }, later), first)
})

test('with no outcome open, a press carries what is said now', () => {
  assert.equal(pressed({ status: 'idle' }, later), later)
  assert.equal(pressed({ status: 'done', args: first, result: null }, later), later)
})

test('the same comment is the same words about the same element of the same render', () => {
  assert.equal(sameSaid(first, { ...first, words: ' Make the note required ' }), true)
  assert.equal(sameSaid(first, later), false)
  assert.equal(sameSaid(first, { ...first, version: version('b2', 'ccc') }), false)
  assert.equal(sameSaid(first, { ...first, elementId: 'title' }), false)
})
