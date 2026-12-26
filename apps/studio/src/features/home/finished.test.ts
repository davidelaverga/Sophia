import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Mine } from '../map/day.ts'
import { withFinished, type Finished } from './finished.ts'

const task = (id: string): Mine => ({ id, of: 'p1', title: id, moving: false })
const said = (shown: ReturnType<typeof withFinished>) =>
  shown.map((s) => (s.is ? `${s.task.id}, ${s.is.stands}` : s.task.id))

describe('a task that was finished', () => {
  it('stays where it stood, whether or not it is still in the list that was read', () => {
    const done: Finished = { task: task('b'), at: 1, stands: 'done' }
    assert.deepEqual(said(withFinished([task('a'), task('b'), task('c')], [done])), ['a', 'b, done', 'c'])
    assert.deepEqual(said(withFinished([task('a'), task('c')], [done])), ['a', 'b, done', 'c'])
  })

  it('is the last where the list is shorter by now, and each has its own place', () => {
    const all: Finished[] = [
      { task: task('d'), at: 3, stands: 'done' },
      { task: task('a'), at: 0, stands: 'done' },
    ]
    assert.deepEqual(said(withFinished([task('b')], all)), ['a, done', 'b', 'd, done'])
  })

  it('that nobody confirmed stays to be sent again; one that was refused, only while it is still theirs', () => {
    const [unsure, refused]: Finished[] = [
      { task: task('a'), at: 0, stands: 'unsure' },
      { task: task('b'), at: 1, stands: 'refused' },
    ]
    assert.ok(unsure && refused)
    assert.deepEqual(said(withFinished([task('a'), task('b')], [unsure, refused])), ['a, unsure', 'b, refused'])
    assert.deepEqual(said(withFinished([task('c')], [unsure, refused])), ['a, unsure', 'c'])
  })
})
