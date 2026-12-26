import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { changed, type Change } from './changed.ts'

/** One line of it: what went between dashes, what is new between pluses. */
const told = (all: readonly Change[]) =>
  all.map(([how, word]) => (how === 'same' ? word : how === 'gone' ? `-${word}-` : `+${word}+`)).join(' ')
const without = (all: readonly Change[], how: string) =>
  all
    .filter(([is]) => is !== how)
    .map(([, word]) => word)
    .join(' ')

describe('what changed from one text to the next', () => {
  it('says nothing changed where nothing did', () => {
    assert.equal(told(changed('Come to the sea', 'Come to the sea')), 'Come to the sea')
  })

  it('tells a word that is another, what went before what came', () => {
    assert.equal(told(changed('I will book the train', 'I will take the train')), 'I will -book- +take+ the train')
  })

  it('tells what was put in, and what was taken out, and leaves the rest', () => {
    assert.equal(told(changed('book the train', 'book the 10:30 train')), 'book the +10:30+ train')
    assert.equal(told(changed('Nobody else does that.', 'Nobody does that.')), 'Nobody -else- does that.')
  })

  it('takes a part that is new whole, and one that went whole', () => {
    assert.equal(told(changed('', 'Come with me')), '+Come+ +with+ +me+')
    assert.equal(told(changed('Come with me', '')), '-Come- -with- -me-')
    assert.deepEqual(changed('', ''), [])
  })

  it('doesn’t take a space for a change', () => {
    assert.equal(told(changed('one  two\nthree', 'one two three')), 'one two three')
  })

  it('gives both texts back whole, whatever changed between them', () => {
    const was = 'I miss the way you laugh at your own jokes before you finish them. Nobody else does that.'
    const is = 'I miss the way you laugh at your own jokes. I’ve missed it every week since August.'
    const all = changed(was, is)
    assert.equal(without(all, 'new'), was)
    assert.equal(without(all, 'gone'), is)
  })
})
