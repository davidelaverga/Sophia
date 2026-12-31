import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { projectBoard } from './project-board.ts'

const board = (projectId: string) => ({
  schema_version: 'sophia.work.board.v1',
  project_id: projectId,
  snapshot_cursor: '1',
  observed_at: '2026-12-21T12:00:00Z',
  coverage: 'complete',
  goals: [],
})

describe('the project’s board, for a reader outside the Work view', () => {
  it('is the board its own reader accepts', () => {
    assert.equal(projectBoard('p1')(board('p1')).project_id, 'p1')
  })

  it('refuses another project’s board, and anything that is not a board', () => {
    assert.throws(() => projectBoard('p1')(board('p2')), /another project/)
    assert.throws(() => projectBoard('p1')({ goals: [] }))
    assert.throws(() => projectBoard('p1')(null))
  })
})
