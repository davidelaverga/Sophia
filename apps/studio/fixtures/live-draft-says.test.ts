import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stepOf } from './live-draft-says.ts'

const says = (asked: string) => stepOf(`is searching for “${asked}”`)?.says
test('what is searched for is told as anyone would say it', () => {
  assert.equal(says('quiet cafes Genoa'), 'Searched for quiet cafes Genoa')
  assert.equal(says('site:pizzeria.it 500 gradi genova'), 'Searched for 500 gradi genova')
  assert.equal(says('"open now" pizza -chain OR focaccia a b c d e'), 'Searched for open now pizza focaccia a b c')
  assert.equal(says('site:pizzeria.it'), undefined)
})

test('what she is at is a line of its own only where it tells something', () => {
  assert.deepEqual(stepOf('is reading mentelocale.it'), { is: 'goes', says: 'Read mentelocale.it' })
  assert.deepEqual(stepOf('has found Spazio Circuito'), { is: 'found', says: 'Spazio Circuito' })
  assert.equal(stepOf('is finding some to compare'), null)
  assert.equal(stepOf('is listening'), null)
  assert.equal(stepOf('is looking for real photos'), null)
})
