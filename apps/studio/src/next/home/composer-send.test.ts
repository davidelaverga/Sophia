import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ApiError } from '../../api/client.ts'
import { draftOf, NOTHING_KEPT } from '../../features/personal/draft.ts'
import { sendWords, settle } from './composer-send.ts'

const unknown = () => new ApiError(0, 'outcome_unknown', 'No answer came back', 'same_admission_key')
const refused = () => new ApiError(400, 'invalid', 'No', 'never')
const erased = () => new ApiError(409, 'request_erased', 'Erased', 'never')

describe('sending the composer’s words', () => {
  it('sends once under the draft’s own key', async () => {
    const seen: string[] = []
    const words = draftOf('Hello Sophia', 'key-1')
    const send = (key: string, text: string) => {
      seen.push(`${key}|${text}`)
      return Promise.resolve()
    }
    const outcome = await sendWords({ send }, words)
    assert.equal(outcome, 'sent')
    assert.deepEqual(seen, ['key-1|Hello Sophia'])
  })

  it('goes once more under the SAME key when no answer came back, and is sent when that one answers', async () => {
    const keys: string[] = []
    let calls = 0
    const outcome = await sendWords(
      {
        send: (key) => {
          keys.push(key)
          calls += 1
          return calls === 1 ? Promise.reject(unknown()) : Promise.resolve()
        },
      },
      draftOf('Hi', 'key-2'),
    )
    assert.equal(outcome, 'sent')
    assert.deepEqual(keys, ['key-2', 'key-2'])
  })

  it('is unconfirmed when no answer comes twice, and the key is the one to try again with', async () => {
    const keys: string[] = []
    const outcome = await sendWords(
      {
        send: (key) => {
          keys.push(key)
          return Promise.reject(unknown())
        },
      },
      draftOf('Hi', 'key-3'),
    )
    assert.equal(outcome, 'unconfirmed')
    assert.deepEqual(keys, ['key-3', 'key-3'])
  })

  it('does not go again after a refusal, and says not sent', async () => {
    let calls = 0
    const send = () => {
      calls += 1
      return Promise.reject(refused())
    }
    const outcome = await sendWords({ send }, draftOf('Hi', 'k'))
    assert.equal(outcome, 'unsent')
    assert.equal(calls, 1)
  })

  it('says an erased space, and anything that is not an API error is not sent', async () => {
    assert.equal(await sendWords({ send: () => Promise.reject(erased()) }, draftOf('Hi')), 'erased')
    assert.equal(
      await sendWords({ send: () => Promise.reject(new TypeError('Failed to fetch')) }, draftOf('Hi')),
      'unsent',
    )
  })

  it('does not retry a write whose first attempt is old (the person saw it fail long ago)', async () => {
    let now = 0
    let calls = 0
    const outcome = await sendWords(
      {
        clock: () => now,
        send: () => {
          calls += 1
          now += 200_000
          return Promise.reject(unknown())
        },
      },
      draftOf('Hi', 'k'),
    )
    assert.equal(outcome, 'unconfirmed')
    assert.equal(calls, 1)
  })
})

describe('the draft after a send', () => {
  const words = draftOf('Hello', 'key-a')
  const going = { draft: null, sending: { ...words, until: 10 } }

  it('lets the words go when sent, leaving what was typed meanwhile', () => {
    const typed = draftOf('next thing', 'key-b')
    const done = settle({ ...going, draft: typed }, words, 'sent', 'next thing')
    assert.equal(done.kept.sending, null)
    assert.deepEqual(done.draft, typed)
  })

  it('brings the words back under their own key when nothing was typed, so Try again is the same key', () => {
    const done = settle(going, words, 'unconfirmed', '')
    assert.equal(done.kept.sending, null)
    assert.deepEqual(done.draft, words)
    assert.deepEqual(done.kept.draft, words)
  })

  it('puts the words ahead of what was typed meanwhile, as new words with a key of their own', () => {
    const done = settle(going, words, 'unsent', 'and also')
    assert.equal(done.draft?.text, 'Hello\nand also')
    assert.notEqual(done.draft?.key, words.key)
  })

  it('lets go of the words of an erased space and keeps nothing for them', () => {
    const done = settle(going, words, 'erased', '')
    assert.equal(done.kept.sending, null)
    assert.equal(done.draft, null)
  })

  it('leaves another tab’s words on their way alone', () => {
    const theirs = { text: 'theirs', key: 'key-t', until: 50 }
    const done = settle({ draft: null, sending: theirs }, words, 'sent', '')
    assert.deepEqual(done.kept.sending, theirs)
    assert.deepEqual(settle(NOTHING_KEPT, words, 'sent', '').kept, NOTHING_KEPT)
  })
})
