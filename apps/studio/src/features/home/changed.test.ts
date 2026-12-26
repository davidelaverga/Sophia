import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { changedSince, changedWords, linesOf, type Records } from './changed.ts'
import { lastOpen, openNow } from './last-open.ts'

const LAST = Date.parse('2026-12-20T10:00:00Z')
const [BEFORE, SINCE] = ['2026-12-20T09:00:00Z', '2026-12-20T11:00:00Z']
const records = (more: object = {}): Records => ({
  snapshot: { artifacts: [], discussion: [] },
  brief: { decided: [] },
  tasks: [],
  ...more,
})
const report = (title: string, createdAt: string, versionNumber = 1) => ({ title, createdAt, versionNumber })
const message = (actorId: string, createdAt: string, authorName: string | null = null) => ({
  actorId,
  createdAt,
  authorName,
})
const decided = (decidedBy: string, decidedAt: string, state = 'accepted') => ({
  decidedBy,
  decidedAt,
  state,
  statement: 'One page',
})
const said = (more: object) => changedWords(changedSince(LAST, 'me', records(more)))

describe('what changed in a project since it was last open', () => {
  it('is nothing where nothing came since, or nothing is read yet', () => {
    assert.equal(said({ snapshot: { artifacts: [report('Old', BEFORE)], discussion: [message('l', BEFORE)] } }), null)
    assert.equal(changedWords(changedSince(LAST, 'me', { snapshot: undefined, brief: undefined, tasks: [] })), null)
  })

  it('says the only one for what it is', () => {
    assert.equal(said({ snapshot: { artifacts: [report('Prices', SINCE)], discussion: [] } }), 'New report: “Prices”')
    assert.equal(
      said({ snapshot: { artifacts: [report('Prices', SINCE, 3)], discussion: [] } }),
      'New version of “Prices”',
    )
    assert.equal(said({ brief: { decided: [decided('l', SINCE)] } }), 'Decided: “One page”')
    assert.equal(said({ tasks: [{ text: 'Book it', doneAt: SINCE, doneBy: 'l' }] }), 'Done: “Book it”')
    const one = { artifacts: [], discussion: [message('l', SINCE, 'Lucía Ortega')] }
    assert.equal(said({ snapshot: one }), 'New message from Lucía')
  })

  it('counts more than one by what they are, what was decided first', () => {
    const snapshot = {
      artifacts: [report('A', SINCE), report('B', SINCE)],
      discussion: [message('l', SINCE), message('t', SINCE), message('l', SINCE)],
    }
    assert.equal(
      said({ snapshot, brief: { decided: [decided('l', SINCE)] } }),
      'Since your last visit: 1 decision, 2 reports, 3 messages',
    )
  })

  it('is on the board of its room by its own name, whose it is, and what it opens', () => {
    const snapshot = {
      artifacts: [{ ...report('Prices', SINCE), artifactId: 'a1' }],
      discussion: [
        { ...message('l', SINCE, 'Lucía Ortega'), id: 'm1', text: 'Here?' },
        { ...message('t', SINCE), id: 'm2', text: 'Yes' },
      ],
    }
    const lines = linesOf(changedSince(LAST, 'me', records({ snapshot })))
    assert.deepEqual(
      lines.map(({ text, says, opens }) => [text, says, opens]),
      [
        ['Prices', 'New report', { is: 'report', artifactId: 'a1' }],
        // What was written is one line, and the chat is opened on the first of it.
        ['2 new messages', 'In the chat', { is: 'message', messageId: 'm1' }],
      ],
    )
  })

  it('is no news of what one did oneself, nor of what was turned down', () => {
    assert.equal(
      said({
        snapshot: { artifacts: [], discussion: [message('me', SINCE)] },
        brief: { decided: [decided('me', SINCE), decided('l', SINCE, 'rejected')] },
        tasks: [{ text: 'Mine', doneAt: SINCE, doneBy: 'me' }],
      }),
      null,
    )
  })
})

describe('when each project was last open here', () => {
  const all = new Map<string, string>()
  const store = {
    getItem: (key: string) => all.get(key) ?? null,
    setItem: (key: string, value: string) => void all.set(key, value),
  }
  it('is each account’s, and the last time of each', () => {
    openNow('a', 'p1', 1, store)
    openNow('a', 'p2', 2, store)
    openNow('a', 'p1', 3, store)
    assert.deepEqual(lastOpen('a', store), { p1: 3, p2: 2 })
    assert.deepEqual(lastOpen('b', store), {})
  })

  it('is nothing where it can’t be read', () => {
    all.set('sophia.project.last.v1.c', '{"p1":"yesterday"')
    assert.deepEqual(lastOpen('c', store), {})
    all.set('sophia.project.last.v1.c', '{"p1":"yesterday","p2":5}')
    assert.deepEqual(lastOpen('c', store), { p2: 5 })
  })
})
