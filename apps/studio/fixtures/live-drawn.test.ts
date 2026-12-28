import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isDrawnAsked, isWeekTold } from './live-drawn.ts'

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
test('a week that is told all at once belongs on the table', () => {
  for (const one of [
    'My week: gym Monday, dinner on Wednesday',
    'Here’s my week: work every day',
    'Mi semana: gimnasio el lunes',
  ])
    assert.equal(isWeekTold(one), true, one)
  for (const one of ['My week was awful', 'How is my week?', 'my week:', 'Show me my week'])
    assert.equal(isWeekTold(one), false, one)
})
