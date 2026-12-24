import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { cameFor, comesFor, headOf, noteOf } from './came.ts'

const NOW = new Date(2026, 11, 23, 12, 0).getTime()
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString()
const meets = (minutes: number) =>
  headOf({ projectId: 'p1', lines: [], meets: { title: 'Launch', from: at(minutes), to: at(minutes + 45) } }, NOW)

describe('what someone came from their Home for', () => {
  afterEach(() => comesFor(null))

  it('is of its own project, until they are on their Home again', () => {
    comesFor({ projectId: 'p1', lines: [] })
    assert.equal(cameFor('p2'), null)
    assert.equal(cameFor('p1')?.projectId, 'p1')
    comesFor(null)
    assert.equal(cameFor('p1'), null)
  })

  it('says when the meeting is, that one can go in already, and to whom', () => {
    const came = { projectId: 'p1', lines: [], meets: { title: 'Launch', from: at(33), to: at(78) } }
    const open = '12:33 to 13:18. The room is already open'
    assert.equal(noteOf(came, null), `${open}.`)
    assert.equal(noteOf(came, []), `${open}, and nobody is in it yet.`)
    assert.equal(noteOf(came, ['Lucía']), `${open}, and Lucía is in it.`)
    assert.equal(noteOf(came, ['Lucía', 'Tomás']), `${open}, and Lucía and Tomás are in it.`)
    assert.equal(noteOf(came, ['Lucía', 'Tomás', 'Noor']), `${open}, and Lucía, Tomás and 1 more are in it.`)
  })

  it('has a head where the board tells it: what changed, or the meeting and when it is', () => {
    const line = { key: 'r', text: 'Prices', says: 'New report', opens: { is: 'brief' } } as const
    assert.equal(headOf({ projectId: 'p1', lines: [line] }, NOW), 'Since your last visit')
    assert.equal(headOf({ projectId: 'p1', lines: [] }, NOW), null)
    assert.deepEqual(
      [meets(33), meets(0), meets(180), meets(60 * 26)],
      [
        '“Launch” begins in 33 min',
        '“Launch” has begun',
        '“Launch” is today at 15:00',
        '“Launch” is tomorrow at 14:00',
      ],
    )
  })
})
