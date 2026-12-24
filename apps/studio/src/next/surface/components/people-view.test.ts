import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { initials, moreWords, peopleLabel } from './people-view.ts'

describe('initials', () => {
  it('is the first letter of one word, upper case', () => {
    assert.equal(initials('ana'), 'A')
    assert.equal(initials('Mara'), 'M')
  })

  it('is the first and last words’ letters for two or more words', () => {
    assert.equal(initials('Marco Pereira'), 'MP')
    assert.equal(initials('ines de la cruz'), 'IC')
    assert.equal(initials('  Mara   Quinn  '), 'MQ')
  })

  it('takes a whole emoji, not half of one', () => {
    assert.equal(initials('😀'), '😀')
    assert.equal(initials('👨‍👩‍👧‍👦 Family'), '👨‍👩‍👧‍👦F')
    assert.equal(initials('éa'), 'É')
    assert.equal(initials('e\u0301a'), 'E\u0301')
  })

  it('is a dot for a name with nothing in it', () => {
    assert.equal(initials(''), '·')
    assert.equal(initials('   '), '·')
  })
})

describe('the words of the row', () => {
  it('says who is in the room, and how many more', () => {
    assert.equal(peopleLabel(['Ana', 'Marco'], 0), 'In the room: Ana, Marco')
    assert.equal(peopleLabel(['Ana', 'Marco'], 2), 'In the room: Ana, Marco and 2 more')
    assert.equal(peopleLabel(['Ana'], 1), 'In the room: Ana and 1 more')
  })

  it('shows a count only when someone is not named', () => {
    assert.equal(moreWords(0), null)
    assert.equal(moreWords(3), '+3')
    assert.equal(moreWords(-1), null)
  })
})
