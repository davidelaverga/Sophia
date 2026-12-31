import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { frontOf } from './carousel.ts'

const row = { left: 0, right: 390 }
const card = (left: number) => ({ left, right: left + 312 })

describe('the card in front of the phone’s row', () => {
  it('is the one whose middle is nearest the row’s middle', () => {
    assert.equal(frontOf([card(39), card(363), card(687)], row), 0)
    assert.equal(frontOf([card(-285), card(39), card(363)], row), 1)
    assert.equal(frontOf([card(-609), card(-285), card(39)], row), 2)
  })

  it('changes only once the next card is nearer, and the first of two equally near keeps it', () => {
    assert.equal(frontOf([card(-100), card(224)], row), 0)
    assert.equal(frontOf([card(-123), card(201)], row), 0)
    assert.equal(frontOf([card(-140), card(184)], row), 1)
  })

  it('is none when there are no cards', () => {
    assert.equal(frontOf([], row), -1)
  })
})
