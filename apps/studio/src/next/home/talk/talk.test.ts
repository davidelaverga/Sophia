import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PersonalTurn } from '@sophia/contracts'
import type { Live } from '../../self/store.ts'
import { IDLE } from '../composer-view.ts'
import { lastTurn, linesOf } from './lines.ts'
import { saysOf, type Goes } from './says.ts'

const turn = (
  seq: number,
  author: 'person' | 'sophia',
  text: string,
  more: Partial<PersonalTurn> = {},
): PersonalTurn => ({
  id: `t${String(seq)}`,
  seq,
  author,
  text,
  createdAt: new Date(Date.UTC(2026, 11, 26, 10, seq)).toISOString(),
  replyTo: author === 'sophia' ? `t${String(seq - 1)}` : null,
  reply: null,
  suggestion: null,
  ...more,
})
const said = (key: string, who: Live['who'], text: string, minute: number): Live => {
  const words = text.split(' ')
  const at = new Date(Date.UTC(2026, 11, 26, 10, minute))
  return { key, who, words, shown: words.length, at, line: null, doubt: null, put: null }
}

describe('what is seen of a talk on Home', () => {
  const before = [turn(1, 'person', 'Long ago'), turn(2, 'sophia', 'Yes')]
  const since = { turn: 2, lines: 0 }
  it('is nothing of what was said before it', () => {
    assert.equal(lastTurn(before), 2)
    assert.deepEqual(linesOf(before, [], since, null), { yours: null, hers: null })
  })
  it('is the last thing that was said, and what she answered to that', () => {
    const turns = [...before, turn(3, 'person', 'And now?'), turn(4, 'sophia', 'Now this')]
    const { yours, hers } = linesOf(turns, [], since, null)
    assert.deepEqual([yours?.text, hers?.text], ['And now?', 'Now this'])
    // Asked again, her answer to the one before isn't the answer to this one.
    const again = linesOf([...turns, turn(5, 'person', 'Then?')], [], since, null)
    assert.deepEqual([again.yours?.text, again.hers], ['Then?', null])
  })
  it('is by when it was said, aloud or in writing', () => {
    const live = [said('a', 'you', 'Aloud', 6), said('b', 'sophia', 'Heard', 7)]
    const { yours, hers } = linesOf([...before, turn(3, 'person', 'Written')], live, since, null)
    assert.deepEqual([yours?.text, hers?.text], ['Aloud', 'Heard'])
  })
  it('is what is on its way to her, before any of it', () => {
    const { yours, hers } = linesOf([...before, turn(3, 'person', 'One')], [], since, 'Two')
    assert.deepEqual([yours?.text, hers], ['Two', null])
  })
})

const act = (label: string) => ({ label, run: () => undefined })
describe('what is said by her name of it', () => {
  const says = (more: Partial<Goes>) =>
    saysOf({
      turns: [],
      phase: IDLE,
      sending: null,
      online: true,
      written: false,
      at: Date.UTC(2026, 11, 26, 10, 30),
      send: act('Send it again'),
      open: act('Open Personal'),
      ...more,
    })
  it('is how it goes with the message, in the words of the person’s own space', () => {
    assert.equal(says({}).says, 'is here')
    assert.equal(says({ turns: [turn(1, 'person', 'Hello', { reply: 'pending' })] }).is, 'think')
    const { says: words, acts } = says({ phase: { kind: 'failed', why: 'unsent' } })
    assert.equal(words, 'didn’t get your message')
    assert.deepEqual(
      acts.map(({ label }) => label),
      ['Send it again'],
    )
  })
  it('has one way on, where she couldn’t answer', () => {
    const { is, acts } = says({ turns: [turn(1, 'person', 'Hello', { reply: 'failed' })] })
    assert.equal(is, 'stuck')
    assert.deepEqual(
      acts.map(({ label }) => label),
      ['Open Personal'],
    )
  })
  it('is far with no connection, and says who has what was asked', () => {
    const {
      near,
      name,
      says: words,
    } = says({ online: false, turns: [turn(1, 'person', 'Hello', { reply: 'pending' })] })
    assert.equal(near, 'far')
    assert.equal(`${name} ${words}`, 'You’re offline, but Sophia has your message')
  })
})
