import assert from 'node:assert/strict'
import { test } from 'node:test'
import { awayOf } from './live-away-said.ts'

const LIE = [
  { id: 'letter-1', name: 'Birthday note for Ada' },
  { id: 'list-kept-1', name: 'Pesto pasta' },
  { id: 'board-7', name: 'Gears working together' },
]
const said = (latest: string, open: string | null = 'letter-1') => awayOf(latest, LIE, open)

test('a whole thing is thrown away by plain words, the one that is open or the one they name', () => {
  for (const one of [
    'delete it',
    'Delete this.',
    'please throw it away',
    'get rid of that',
    'bórralo',
    'borra esto',
    'elimina la nota',
  ])
    assert.equal(said(one), 'letter-1', one)
  assert.equal(said('delete the list'), 'list-kept-1')
  assert.equal(said('Throw the prototype away, please'), 'board-7')
  assert.equal(said('delete the pesto pasta'), 'list-kept-1')
})
test('what is said of a part of it, or of nothing that lies there, is something else', () => {
  for (const one of [
    'remove the cheese',
    'delete the second line',
    'quita el queso',
    'remove it from the list',
    'don’t delete it',
    'delete the map',
  ])
    assert.equal(said(one), null, one)
  assert.equal(said('delete it', null), null)
})
