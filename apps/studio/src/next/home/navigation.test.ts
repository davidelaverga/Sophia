import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Destination } from './handlers.ts'
import { moveFor } from './navigation.ts'
import { FINCH } from './test-support.ts'

describe('where a press moves the app', () => {
  it('opens a decision’s view at its record', () => {
    const d: Destination = { kind: 'project', projectId: FINCH, view: 'work', at: { decisionId: 'd1' }, path: '/p' }
    assert.deepEqual(moveFor(d), { kind: 'project', projectId: FINCH, view: 'work', at: { decisionId: 'd1' } })
  })

  it('takes a permission to the task that holds its wait, as SignedIn’s own open does (withoutResources)', () => {
    const d: Destination = {
      kind: 'project',
      projectId: FINCH,
      view: 'resources',
      at: { requestId: 'r1', resourceId: 'x', taskId: 't1' },
      path: '/p',
    }
    assert.deepEqual(moveFor(d), { kind: 'project', projectId: FINCH, view: 'work', at: { taskId: 't1' } })
    const bare: Destination = { ...d, at: { requestId: 'r1' } }
    assert.deepEqual(moveFor(bare), { kind: 'project', projectId: FINCH, view: 'work', at: {} })
  })

  it('opens the personal space for Sophia’s reply', () => {
    assert.deepEqual(moveFor({ kind: 'personal', turnId: 't9', path: '/' }), { kind: 'place', place: 'personal' })
  })
})
