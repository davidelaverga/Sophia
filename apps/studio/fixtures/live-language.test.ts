import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isEnglish } from './live-language.ts'

test('it is known in what language they write, by the small words', () => {
  for (const one of [
    'Find me three good pizza places in Genoa',
    'pesto pasta',
    'stop',
    '👍',
    'asdf',
    'Book a table at Il Doge for four, please',
    'What’s the weather in São Paulo tomorrow?',
    'the second one',
  ])
    assert.equal(isEnglish(one), true, one)
  for (const one of [
    'Hazme una lista de la compra para una pasta al pesto',
    'quita el queso',
    '¿va a llover mañana en Génova?',
    'Fammi una lista della spesa',
    'Cherche trois bons restaurants à Gênes pour demain',
    'Such mir drei gute Restaurants in Genua',
    'Quero uma lista de compras',
  ])
    assert.equal(isEnglish(one), false, one)
})
