import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DRAFT_MOST } from '../../app/held-in-tab.ts'
import { carryPlan, chatOpenIn, wordsOf } from './carry-draft.ts'

const moment = { typed: 'can you send me the brief?', roomHolds: false, inCall: false, sending: false }

describe('the words typed on Home, on entering a room', () => {
  it('go with the person, whole, with no recipient: the Room asks where they go before anything is sent', () => {
    assert.deepEqual(carryPlan(moment), { kind: 'carry', draft: { text: moment.typed, target: null } })
    assert.deepEqual(carryPlan({ ...moment, typed: '  two\nlines ' }), {
      kind: 'carry',
      draft: { text: '  two\nlines ', target: null },
    })
  })

  it('stay when there are none', () => {
    assert.deepEqual(carryPlan({ ...moment, typed: '' }), { kind: 'stay', why: 'nothing' })
    assert.deepEqual(carryPlan({ ...moment, typed: ' \n ' }), { kind: 'stay', why: 'nothing' })
  })

  it('stay while a private send is on its way: if it fails, its words come back beside them', () => {
    assert.deepEqual(carryPlan({ ...moment, sending: true }), { kind: 'stay', why: 'sending' })
  })

  it('never write over words the room already holds', () => {
    assert.deepEqual(carryPlan({ ...moment, roomHolds: true }), { kind: 'stay', why: 'room-has-words' })
  })

  it('stay while a call is live, whatever the room holds', () => {
    assert.deepEqual(carryPlan({ ...moment, inCall: true }), { kind: 'stay', why: 'in-call' })
    assert.deepEqual(carryPlan({ ...moment, inCall: true, roomHolds: true }), { kind: 'stay', why: 'in-call' })
  })

  it('stay when the tab could not keep them for the room', () => {
    assert.deepEqual(carryPlan({ ...moment, typed: 'x'.repeat(DRAFT_MOST + 1) }), { kind: 'stay', why: 'too-long' })
    assert.equal(carryPlan({ ...moment, typed: 'x'.repeat(DRAFT_MOST) }).kind, 'carry')
  })
})

describe('the words a kept room draft holds', () => {
  it('are read from either shape, and anything else holds none', () => {
    assert.equal(wordsOf({ text: 'hello', target: null }), 'hello')
    assert.equal(wordsOf('hello'), 'hello')
    for (const other of [null, undefined, 3, {}, { text: 4 }, []]) assert.equal(wordsOf(other), '')
  })
})

describe('the address with the chat open', () => {
  it('names the chat, keeping what the address already says', () => {
    assert.equal(chatOpenIn('/p/abc', '', ''), '/p/abc?panel=chat')
    assert.equal(chatOpenIn('/p/abc', '?lens=explore', '#task-1'), '/p/abc?lens=explore&panel=chat#task-1')
    assert.equal(chatOpenIn('/p/abc', '?panel=brief', ''), '/p/abc?panel=chat')
  })
})
