import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { FLOOR, PILOT, TODAY } from './floor-words.ts'

const marco = { name: 'Marco', mine: false, present: true }

describe('what is said of the floor where it isn’t pressed', () => {
  it('is as ever in today’s app', () => {
    assert.equal(FLOOR, TODAY)
    assert.equal(TODAY.line({ name: null, mine: false, present: false }), 'The floor is open')
    assert.equal(TODAY.line({ ...marco, mine: true }), 'You have the floor')
    assert.equal(TODAY.note(marco), 'Marco has the floor')
    assert.equal(TODAY.line({ ...marco, present: false }), 'Marco has the floor but isn’t here')
  })

  it('names no floor on the pilot', () => {
    const { line, note, ...rest } = PILOT
    for (const said of [...Object.values(rest), line(marco), note(marco)]) assert.doesNotMatch(said ?? '', /floor/i)
  })
})
