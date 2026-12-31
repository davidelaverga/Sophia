import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PersonalTurn } from '@sophia/contracts'
import { seenOf, sees, standsOf, whenOf } from './answered.ts'

const turn = (seq: number, author: 'person' | 'sophia', reply: PersonalTurn['reply'] = null): PersonalTurn => ({
  id: String(seq),
  seq,
  author,
  text: `${author} ${String(seq)}`,
  createdAt: '2026-12-25T20:00:00.000Z',
  replyTo: author === 'sophia' ? String(seq - 1) : null,
  reply,
  suggestion: null,
})
const shelf = () => {
  const kept = new Map<string, string>()
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, is: string) => void kept.set(key, is),
  }
}

describe('how her answers stand for whoever isn’t looking', () => {
  it('is that she thinks, that she couldn’t, or that she answered what wasn’t seen', () => {
    const asked = [turn(1, 'person', 'answered'), turn(2, 'sophia')]
    assert.deepEqual(standsOf({ epoch: 1, turns: [...asked, turn(3, 'person', 'pending')] }, 2), { is: 'thinking' })
    assert.deepEqual(standsOf({ epoch: 1, turns: [...asked, turn(3, 'person', 'failed')] }, 2), { is: 'failed' })
    const answered = [...asked, turn(3, 'person', 'answered'), turn(4, 'sophia')]
    assert.equal(standsOf({ epoch: 1, turns: answered }, 2)?.is, 'answered')
    assert.equal(standsOf({ epoch: 1, turns: answered }, 4), null)
    const welcome = { ...turn(5, 'sophia'), replyTo: null }
    assert.equal(standsOf({ epoch: 1, turns: [...answered, welcome] }, 4), null)
  })

  it('is told by its hour that day, and by its day after that', () => {
    const at = new Date(2026, 11, 25, 14, 32).toISOString()
    assert.equal(whenOf(at, new Date(2026, 11, 25, 20, 0)), 'at 14:32')
    assert.equal(whenOf(at, new Date(2026, 11, 27, 9, 0)), 'on December 25')
  })

  it('says nothing is new where it isn’t known what was seen, nor of a space that was emptied since', () => {
    const [store, space] = [shelf(), { epoch: 1, turns: [turn(1, 'person', 'answered'), turn(2, 'sophia')] }]
    assert.equal(standsOf(space, seenOf(store, 'a', 1)), null)
    sees(store, 'a', space)
    assert.equal(seenOf(store, 'a', 1), 2)
    assert.equal(seenOf(store, 'a', 2), null)
    assert.equal(seenOf(store, 'b', 1), null)
    assert.equal(seenOf(null, 'a', 1), null)
  })
})
