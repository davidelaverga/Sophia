import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkEdit } from './marlow.mjs'
test('the specialist must change one title color and preserve everything else', () => {
  const original = { slides: [{ notes: 'A' }, { layout: { title: [1, 2, 3, 4, 50, '#ffffff', 'left'] } }] }
  const next = structuredClone(original)
  const box = next.slides[1].layout.title
  box[5] = '#FFFFFF'
  assert.throws(() => checkEdit(original, next))
  box[5] = '#123456'
  checkEdit(original, next)
  assert.equal(original.slides[1].layout.title[5], '#ffffff')
  box[0] = 42
  assert.throws(() => checkEdit(original, next))
  box[0] = 1
  next.slides[0].notes = 'B'
  assert.throws(() => checkEdit(original, next))
})
