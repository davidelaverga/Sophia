import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AWAY, sinceWords } from './last-here.ts'
import { openingSays, OPENS, SAID_ONCE } from './opening-view.ts'
import { READ_MS } from './readable.ts'
import { opening } from '../way-in/words.ts'

describe('what Home says before what waits is known', () => {
  it('is what is being read, and what was found', () => {
    assert.deepEqual(openingSays({ kind: 'loading' }, null, true), {
      where: null,
      words: 'Finding your projects',
      more: null,
      act: null,
    })
    const found = openingSays({ kind: 'loading' }, 4, true)
    assert.equal(found.where, '4 projects found')
    assert.equal(found.words, 'Checking what needs your answer')
    assert.equal(openingSays({ kind: 'loading' }, 1, true).where, '1 project found')
  })

  it('is what is missing once it is late, and what can be done meanwhile', () => {
    const [first, second] = [openingSays({ kind: 'slow' }, null, true), openingSays({ kind: 'slow' }, 4, true)]
    assert.equal(first.words, 'Still finding your projects')
    assert.match(first.more ?? '', /try again/u)
    assert.equal(second.words, 'Still checking what needs your answer')
    assert.match(second.more ?? '', /open your projects/u)
    assert.equal(second.act?.does, 'again')
  })

  it('says what didn’t load, whose door is closed and that there is no connection, each with its way out', () => {
    assert.equal(openingSays({ kind: 'failed' }, null, true).words, 'Your projects didn’t load')
    assert.equal(openingSays({ kind: 'failed' }, 4, true).words, 'What needs your answer didn’t load')
    assert.equal(openingSays({ kind: 'loading' }, null, false).words, 'You’re offline')
    assert.equal(openingSays({ kind: 'refused', status: 401 }, 4, false).act?.does, 'signin')
    for (const kind of ['slow', 'failed', 'stopped'] as const) assert.ok(openingSays({ kind }, 4, true).act)
  })

  it('never says how much of it is done', () => {
    for (const kind of ['loading', 'slow'] as const)
      for (const found of [null, 0, 4]) assert.doesNotMatch(JSON.stringify(openingSays({ kind }, found, true)), /%/u)
  })
})

describe('how it is said', () => {
  it('goes on with the very words the way in ended with, for long enough to be read', () => {
    assert.equal(OPENS.words, opening('signed_in', 'home'))
    assert.ok(SAID_ONCE >= READ_MS && READ_MS >= 1000)
  })
})

describe('what came while they were away', () => {
  const now = Date.parse('2026-12-23T10:00:00')
  const ago = (hours: number) => new Date(now - hours * 3_600_000).toISOString()

  it('is said only after hours away, and only if something did', () => {
    assert.equal(sinceWords([ago(1)], null, now), null)
    assert.equal(sinceWords([ago(30)], now - 20 * 3_600_000, now), null)
    assert.ok(AWAY >= 3_600_000)
  })

  it('says how much, since when and where to begin', () => {
    const yesterday = now - 20 * 3_600_000
    assert.equal(
      sinceWords([ago(1), ago(2), ago(40)], yesterday, now),
      '2 new things need you since yesterday. Start with this one.',
    )
    assert.equal(
      sinceWords([ago(1)], now - 5 * 3_600_000, now),
      '1 new thing needs you since 05:00. Start with this one.',
    )
  })
})
