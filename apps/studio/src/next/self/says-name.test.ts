import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isSurely, named } from './says-name.ts'

const DAY = ['Drive to Camogli', 'Walk along Passeggiata Garibaldi', 'La Trattoria del Pesce', 'Way home']

test('she is at what she names, by its whole name or by a word only it has', () => {
  assert.equal(named('Then you eat at La Trattoria del Pesce', DAY), 2)
  assert.equal(named('You can walk along the Passeggiata', DAY), 1)
  assert.equal(named('and then you drive to Camogli', DAY), 0)
})

test('of two that were named it is the last, and what was said a while ago is over', () => {
  assert.equal(named('from the trattoria to the passeggiata', DAY), 1)
  assert.equal(named('La Trattoria del Pesce is open until two and you have plenty of time after that', DAY), null)
})

test('a word that several have, or that is said of anything, names none', () => {
  assert.equal(named('one of the restaurants', ['Restaurant Nord', 'Restaurant Sud']), null)
  assert.equal(named('there is something else', ['Something else entirely', 'Way home']), null)
  assert.equal(named('I think it is right there', DAY), null)
  assert.equal(named('', DAY), null)
})

test('what belongs to it is still it, and a short name is one too', () => {
  const list = ['Swimwear for both', 'Two beach towels', 'His red kite']
  assert.equal(named('Towels are off, and his red kite’s on the list', list), 2)
  assert.equal(named('there you see the sun', ['kite', 'sun', 'sea']), 1)
})

test('what is only said by the way names nothing, and one word of a name isn’t enough to go elsewhere for it', () => {
  const WORK = ['Move the welcome call to local hours', 'Check the translations with a local team', 'Pricing']
  assert.equal(named('You’re welcome', WORK), null)
  assert.equal(named('The translations are with Lucía', WORK), 1)
  assert.equal(isSurely('The translations are with Lucía', WORK[1] ?? ''), false)
  assert.equal(isSurely('Lucía has to check the translations', WORK[1] ?? ''), true)
  assert.equal(isSurely('Then there is pricing', WORK[2] ?? ''), true)
})
