import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ProjectTask } from '../../api/vision.ts'
import { farOf } from './far.ts'

const task = (taskId: string, doneAt: string | null) => ({ taskId, doneAt }) as ProjectTask
const tasks = [task('a', null), task('b', '2026-12-26T10:00:00Z'), task('c', '2026-12-26T11:00:00Z')]

describe('how far a project is', () => {
  it('has the work of its goals and what people gave each other', () => {
    assert.deepEqual(farOf([{ done: 1, total: 4 }], { tasks, read: true, whole: true }), { done: 3, total: 7 })
    assert.deepEqual(farOf([], { tasks, read: true, whole: true }), { done: 2, total: 3 })
  })
  it('says nothing of people’s while only a part of them was read', () => {
    assert.deepEqual(farOf([{ done: 1, total: 4 }], { tasks, read: true, whole: false }), { done: 1, total: 4 })
    assert.deepEqual(farOf([], undefined), { done: 0, total: 0 })
  })
})
