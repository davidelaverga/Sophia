import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Mine } from '../map/day.ts'
import { withFinished } from './finished.ts'

const task = (id: string): Mine => ({ id, of: 'p1', title: id, moving: false })
const said = (shown: ReturnType<typeof withFinished>) => shown.map((s) => (s.done ? `${s.task.id}, done` : s.task.id))

describe('a task that was finished', () => {
  it('stays where it stood, whether or not it is still in the list that was read', () => {
    const done = { task: task('b'), at: 1, undoes: true }
    assert.deepEqual(said(withFinished([task('a'), task('b'), task('c')], [done])), ['a', 'b, done', 'c'])
    assert.deepEqual(said(withFinished([task('a'), task('c')], [done])), ['a', 'b, done', 'c'])
  })

  it('is the last where the list is shorter by now, and each has its own place', () => {
    const all = [
      { task: task('d'), at: 3, undoes: false },
      { task: task('a'), at: 0, undoes: false },
    ]
    assert.deepEqual(said(withFinished([task('b')], all)), ['a, done', 'b', 'd, done'])
  })
})
