import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isDrawnAsked } from './live-drawn.ts'

test('an explanation asked for with a drawing is drawn', () => {
  for (const one of [
    'Explain with a drawing how a doorbell works',
    'Can you explain gears using a diagram?',
    'Draw me how a lock works',
    'explícame con un dibujo cómo funciona un timbre',
  ])
    assert.equal(isDrawnAsked(one), true, one)
  for (const one of [
    'Explain how a doorbell works',
    'Paint me a picture of the sea',
    'Write a card with a picture of a boat',
    'Explain it once more',
    'Show me pictures of Camogli',
  ])
    assert.equal(isDrawnAsked(one), false, one)
})
