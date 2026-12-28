import assert from 'node:assert/strict'
import { test } from 'node:test'
import { named } from './live-hand-says.ts'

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
