import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PersonalForgetPreview } from '@sophia/contracts'
import { confirmable, forgetWords } from './forget-view.ts'

const REACH = 'a'.repeat(64)
const preview = (over: Partial<PersonalForgetPreview> = {}): PersonalForgetPreview => ({
  noteId: 'note-1',
  reach: REACH,
  writing: false,
  total: 2,
  messages: [
    { turnId: 't1', author: 'person', text: 'I am allergic to nuts.', createdAt: '2026-12-23T10:00:00.000Z' },
    { turnId: 't2', author: 'sophia', text: 'Noted. I will keep it in mind.', createdAt: '2026-12-23T10:00:05.000Z' },
  ],
  ...over,
})
const ready = (over?: Partial<PersonalForgetPreview>) => ({ status: 'ready' as const, preview: preview(over) })

describe('what Forget says first', () => {
  it('shows every message that goes, whose it is, and what stays', () => {
    const words = forgetWords(ready())
    assert.equal(words.says, 'Her copy of this note is erased, and these messages go with it, for good:')
    assert.deepEqual(
      words.messages.map((m) => [m.who, m.text]),
      [
        ['You', 'I am allergic to nuts.'],
        ['Sophia', 'Noted. I will keep it in mind.'],
      ],
    )
    assert.equal(words.closing, 'A message that says it in other words stays.')
    assert.equal(words.again, false)
  })

  it('says one message as one, and how many more go than are listed', () => {
    const one = preview().messages.slice(0, 1)
    assert.match(forgetWords(ready({ total: 1, messages: one })).says, /this message goes with it/)
    assert.equal(
      forgetWords(ready({ total: 130 })).closing,
      'And 128 more. A message that says it in other words stays.',
    )
  })

  it('says when no message goes', () => {
    const words = forgetWords(ready({ total: 0, messages: [] }))
    assert.equal(words.says, 'Her copy of this note is erased. No message of yours or hers repeats it.')
    assert.deepEqual([words.messages, words.closing, words.again], [[], null, false])
  })

  it('can be confirmed only once the list is read and she is not writing', () => {
    assert.equal(confirmable(ready()), REACH)
    assert.equal(confirmable(ready({ total: 0, messages: [] })), REACH)
    assert.equal(confirmable({ status: 'checking' }), null)
    assert.equal(confirmable({ status: 'failed' }), null)
    assert.equal(confirmable(ready({ writing: true })), null)
    assert.deepEqual(
      [forgetWords({ status: 'checking' }).again, forgetWords({ status: 'failed' }).again],
      [false, true],
    )
    const writing = forgetWords(ready({ writing: true }))
    assert.deepEqual([writing.again, writing.messages], [true, []])
  })
})
