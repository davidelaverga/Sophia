import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { called, meant } from './named.ts'
import type { Act } from './store.ts'

const of = (labels: readonly string[], equal = true): Act[] =>
  labels.map((label) => ({ label, equal, run: () => undefined }))
const LOOKS = of(['The white one', 'The peach one', 'Either is fine'])
const says = (text: string, choices = LOOKS) => meant(text, choices)?.label ?? null

describe('what is said is one of the ways that are asked', () => {
  it('by its name, whole or in a word', () => {
    assert.equal(says('the peach one'), 'The peach one')
    assert.equal(says('Peach, please'), 'The peach one')
    assert.equal(says('either'), 'Either is fine')
    assert.equal(says('WHITE!'), 'The white one')
  })
  it('by its place, where they are one beside the other', () => {
    assert.equal(says('the second one'), 'The peach one')
    assert.equal(says('2'), 'The peach one')
    assert.equal(says('the first'), 'The white one')
    assert.equal(says('second', of(['Yes, write it', 'Not yet'], false)), null)
  })
  it('and nothing where it could be more than one, or something else', () => {
    assert.equal(says('yes'), null)
    assert.equal(says('that one'), null)
    assert.equal(says('white or peach?'), null)
    assert.equal(says('I had a peach for breakfast and then I went out'), null)
    assert.equal(says('', LOOKS), null)
  })
})

describe('what is put away is spoken of', () => {
  const THINGS = [
    { id: 'flat', name: 'For the flat' },
    { id: 'letter', name: 'Letter to Inés' },
    { id: 'notes', name: 'Your notes' },
    { id: 'coat', name: 'Winter coat' },
  ]
  it('by a word of its name, with or without its accent', () => {
    assert.deepEqual(called('Last time you made a list for the flat', THINGS), ['flat'])
    assert.deepEqual(called('what did I write to INES', THINGS), ['letter'])
    assert.deepEqual(called('the coat, and the letter', THINGS), ['letter', 'coat'])
  })
  it('and not by a part of a word, nor by a word that names nothing', () => {
    assert.deepEqual(called('flattering for your lettering', THINGS), [])
    assert.deepEqual(called('', THINGS), [])
  })
})
