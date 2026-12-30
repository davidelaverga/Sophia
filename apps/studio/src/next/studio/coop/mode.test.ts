import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FIRST, LEAD_MS, replyTo, saidIn, shown, TYPED_MOST, typedWords, WORD_MS, wordsOf } from './mode.ts'

test('a session starts by voice', () => {
  assert.equal(FIRST, 'voice')
})

test('her words come one at a time on the session clock, after a short quiet, and never more than the line has', () => {
  assert.equal(shown(5, -100), 0)
  assert.equal(shown(5, 0), 0)
  assert.equal(shown(5, LEAD_MS - 1), 0)
  assert.equal(shown(5, LEAD_MS), 1)
  assert.equal(shown(5, LEAD_MS + WORD_MS - 1), 1)
  assert.equal(shown(5, LEAD_MS + WORD_MS), 2)
  assert.equal(shown(5, LEAD_MS + 4 * WORD_MS), 5)
  assert.equal(shown(5, 60_000), 5)
  assert.equal(shown(0, 60_000), 0)
  assert.equal(shown(5, Number.NaN), 0)
})

test('a line is its words, whatever the space between them', () => {
  assert.deepEqual(wordsOf('  Pin it\n here?  '), ['Pin', 'it', 'here?'])
  assert.deepEqual(wordsOf('   '), [])
})

test('what is typed is sent without the space around it; nothing, or more than a message holds, is not sent', () => {
  assert.equal(typedWords('  Make it blue \n'), 'Make it blue')
  assert.equal(typedWords('two\nlines'), 'two\nlines')
  assert.equal(typedWords(''), null)
  assert.equal(typedWords(' \n\t '), null)
  assert.equal(typedWords('a'.repeat(TYPED_MOST)), 'a'.repeat(TYPED_MOST))
  assert.equal(typedWords('a'.repeat(TYPED_MOST + 1)), null)
})

test('the recording answers with its answers in order, each once, then says it has no more', () => {
  const replies = ['First.', 'Second.']
  assert.equal(replyTo(replies, 0, 'No more.'), 'First.')
  assert.equal(replyTo(replies, 1, 'No more.'), 'Second.')
  assert.equal(replyTo(replies, 2, 'No more.'), 'No more.')
  assert.equal(replyTo([], 0, 'No more.'), 'No more.')
})

test('a line is said by the moment its last word is shown, and not before', () => {
  const line = 'I can see B2 and your comments.'
  const count = wordsOf(line).length
  assert.equal(shown(count, saidIn(line)), count)
  assert.equal(shown(count, saidIn(line) - 1), count - 1)
  assert.equal(saidIn('One'), LEAD_MS)
  assert.equal(saidIn(''), LEAD_MS)
})
