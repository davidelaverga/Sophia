import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isNewList, isNewPicture } from './live-list-said.ts'

test('a list that is asked for is one of its own, beside whatever lies there', () => {
  for (const one of [
    'Make a list: milk, eggs',
    'Make another list for the garden',
    'Can you write me a packing list?',
    'I need a list of books',
    'and a separate list for work',
    'Hazme una lista de la compra',
    'otra lista para el jardín',
  ])
    assert.equal(isNewList(one), true, one)
  for (const one of [
    'Add seeds',
    'Make the list shorter',
    'make it a list',
    'Put soil on the list',
    'What is on my list?',
    'Make a cake',
    'Take milk off the list',
    'quita la leche de la lista',
  ])
    assert.equal(isNewList(one), false, one)
})
test('a picture of something else is another picture', () => {
  for (const one of ['Paint me a red bicycle', 'Can you draw another picture of the sea?', 'píntame un gato'])
    assert.equal(isNewPicture(one), true, one)
  for (const one of [
    'Paint the tree without the lights',
    'Paint it darker',
    'I don’t like that, paint another one',
    'Make a little more snow',
    'draw a bit more sky',
  ])
    assert.equal(isNewPicture(one), false, one)
})
