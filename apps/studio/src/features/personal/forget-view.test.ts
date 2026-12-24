import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PersonalForgetPreview } from '@sophia/contracts'
import { confirmable, forgetWords } from './forget-view.ts'

const at = '2026-12-23T10:00:00.000Z'
const MESSAGES: PersonalForgetPreview['messages'] = [
  { id: 't1', kind: 'message', author: 'person', text: 'I am allergic to nuts.', createdAt: at },
  { id: 't2', kind: 'message', author: 'sophia', text: 'Noted. I will keep it in mind.', createdAt: at },
]
const preview = (over: Partial<PersonalForgetPreview> = {}): PersonalForgetPreview => ({
  noteId: 'note-1',
  reach: 'a'.repeat(64),
  writing: false,
  unseen: 0,
  messages: MESSAGES,
  ...over,
})
const ready = (over?: Partial<PersonalForgetPreview>) => ({ status: 'ready' as const, preview: preview(over) })

describe('what Forget says first', () => {
  it('shows every message that goes, whose it is, how many, and that others may stay', () => {
    const words = forgetWords(ready())
    assert.equal(words.says, 'This note is erased for good, and so are these 2 messages:')
    assert.deepEqual(
      words.messages.map((m) => [m.who, m.text]),
      [
        ['You', 'I am allergic to nuts.'],
        ['Sophia', 'Noted. I will keep it in mind.'],
      ],
    )
    assert.equal(words.closing, 'Other messages that mention it may stay.')
    assert.equal(words.again, false)
    assert.match(forgetWords(ready({ messages: MESSAGES.slice(0, 1) })).says, /and so is this message:$/)
  })

  it('cuts nothing short, however many go', () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ ...MESSAGES[0]!, id: `t${String(i)}` }))
    const words = forgetWords(ready({ messages: many }))
    assert.equal(words.messages.length, 300)
    assert.match(words.says, /these 300 messages/)
  })

  it('names a suggestion and an answer kept aside, counts the answers never shown, and says a twin note stays', () => {
    const more: PersonalForgetPreview['messages'] = [
      ...MESSAGES,
      { id: 's1', kind: 'suggestion', author: 'sophia', text: 'Allergic to nuts', createdAt: at },
      { id: 'c1', kind: 'aside', author: 'sophia', text: 'No nuts, then.', createdAt: at },
    ]
    const words = forgetWords(ready({ messages: more, unseen: 1 }), true)
    assert.equal(words.says, 'This note is erased for good, and so is all of this:')
    assert.deepEqual(
      words.messages.map((m) => m.who),
      ['You', 'Sophia', 'Sophia suggested', 'Sophia, kept aside'],
    )
    assert.equal(
      words.closing,
      'An answer of hers that never reached you goes too. Your other note that says the same stays. Other messages that mention it may stay.',
    )
    assert.match(forgetWords(ready({ unseen: 2 })).closing ?? '', /^2 answers of hers that never reached you go too\./)
  })

  it('says when no message goes, and that talk of it in other words stays', () => {
    const words = forgetWords(ready({ messages: [] }))
    assert.equal(words.says, 'This note is erased for good. No message repeats it.')
    assert.equal(words.closing, 'If you talked about it in other words, those messages stay.')
    assert.deepEqual([words.messages, words.again], [[], false])
  })

  it('can be confirmed only once the list is read and she is not writing, and confirms what was shown', () => {
    assert.deepEqual(confirmable(ready()), preview())
    assert.deepEqual(confirmable(ready({ messages: [] })), preview({ messages: [] }))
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
