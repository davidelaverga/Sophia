import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { madeOf, type Making } from './making.ts'

const at = 'Letter to Inés'
const writing: Making = { name: at, is: 'making', says: 'Sophia is writing the letter' }

describe('what she makes, as Home has it', () => {
  it('is what she is at, by its name', () => {
    assert.deepEqual(madeOf(null, { at, mode: 'write', says: 'is writing the letter' }), writing)
    assert.equal(madeOf(null, { at: null, mode: 'write', says: 'is going over it' }), null)
  })
  it('is ready once she goes on with something else, and not while she only waits for the connection, or was stopped', () => {
    assert.equal(madeOf(writing, { at, mode: 'wait', says: 'waits for your answer' })?.is, 'ready')
    for (const mode of ['offline', 'stopped']) assert.equal(madeOf(writing, { at, mode, says: '' }), writing)
  })
  it('says that she couldn’t, in her words, and that isn’t taken for ready after', () => {
    const stuck = madeOf(writing, { at, mode: 'stuck', says: 'couldn’t finish the letter' })
    assert.deepEqual(stuck, { ...writing, is: 'stuck', says: 'Sophia couldn’t finish the letter' })
    assert.equal(madeOf(stuck, { at, mode: 'rest', says: '' }), stuck)
  })
})
