import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { dueWords, scopeLabel, scopeWords, stateWords } from './scope-view.ts'

describe('the ScopeLine words', () => {
  it('says a private card is private to you', () => {
    assert.equal(scopeWords({ kind: 'private' }), 'private to you')
    assert.equal(scopeLabel({ kind: 'private' }), 'Only you can see this')
  })

  it('names the project and how many people, with one and none said plainly', () => {
    assert.equal(scopeWords({ kind: 'project', title: 'Finch', sharedWith: 3 }), 'Finch · 3 people')
    assert.equal(scopeWords({ kind: 'project', title: 'Finch', sharedWith: 1 }), 'Finch · 1 person')
    assert.equal(scopeWords({ kind: 'project', title: 'Finch', sharedWith: 0 }), 'Finch · just you')
    assert.equal(scopeLabel({ kind: 'project', title: 'Finch', sharedWith: 3 }), 'Seen in Finch · 3 people')
  })

  it('passes the state and due words, and nothing when there are none', () => {
    assert.equal(stateWords({ tone: 'wait', words: 'Waiting on you' }), 'Waiting on you')
    assert.equal(stateWords(null), null)
    assert.equal(dueWords('2 h left'), '2 h left')
    assert.equal(dueWords(null), null)
    assert.equal(dueWords(''), null)
  })
})
