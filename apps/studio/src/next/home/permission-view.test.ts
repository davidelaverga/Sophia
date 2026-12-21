import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { BoardView, ItemView, Wait } from '../../features/work/planning/board-view.ts'
import type { Candidate } from './candidates.ts'
import { permissionOn } from './permission-view.ts'

const ME = 'me'
const wait = (over: Partial<Wait> = {}): Wait => ({
  kind: 'native_permission',
  reference_id: 'action-1',
  respondent_id: ME,
  detail: 'Run a shell command: pnpm test',
  state: 'pending',
  ...over,
})
// Only what the reading looks at: the rest of an item and of a plan is not its business.
const item = (work_id: string, waiting_on: Wait[]) => ({ work_id, waiting_on }) as unknown as ItemView
const board = (items: ItemView[], named: Record<string, string> = { 'work-1': 'Implement the PDF retry' }) =>
  ({
    goals: [
      {
        goal_id: 'g',
        current_plan: { items: Object.entries(named).map(([id, purpose]) => ({ id, purpose })) },
        proposed_plans: [],
        next_checkpoint: null,
        items,
        decisions: [],
      },
    ],
  }) as unknown as BoardView
const card = (at: Candidate['ref']['at']) =>
  ({ ref: { projectId: 'p', recordId: 'permission:w1', view: 'resources', at } }) as unknown as Candidate

describe('a permission as its larger view says it', () => {
  it('gives the task that waits and what was asked, as the board has them', () => {
    const found = permissionOn(board([item('work-1', [wait()])]), card({ taskId: 'work-1', requestId: 'action-1' }), ME)
    assert.deepEqual(found, { task: 'Implement the PDF retry', asked: 'Run a shell command: pnpm test', yours: true })
  })

  it('finds the wait by its request when the need names no task', () => {
    const found = permissionOn(
      board([item('work-0', []), item('work-1', [wait()])]),
      card({ requestId: 'action-1' }),
      ME,
    )
    assert.equal(found?.task, 'Implement the PDF retry')
  })

  it('says the viewer answers it only when the record names them', () => {
    const at = { taskId: 'work-1', requestId: 'action-1' }
    const yours = (respondent_id: string | null, viewer: string | null = ME) =>
      permissionOn(board([item('work-1', [wait({ respondent_id })])]), card(at), viewer)?.yours
    assert.equal(yours(ME), true)
    assert.equal(yours('x'), false)
    assert.equal(yours(null), false)
    assert.equal(yours(null, null), false)
  })

  it('shows nothing it cannot read: another request, another kind, a wait that is over, no words, no request', () => {
    const at = { taskId: 'work-1', requestId: 'action-1' }
    const none = (waits: Wait[], where: Candidate['ref']['at'] = at) =>
      permissionOn(board([item('work-1', waits)]), card(where), ME)
    assert.equal(none([wait({ reference_id: 'action-2' })]), null)
    assert.equal(none([wait({ kind: 'dependency' })]), null)
    assert.equal(none([wait({ state: 'resolved' })]), null)
    assert.equal(none([wait({ state: 'expired' })]), null)
    assert.equal(none([wait({ detail: '  ' })]), null)
    assert.equal(none([wait()], { taskId: 'work-1' }), null)
    assert.equal(none([wait()], { taskId: 'work-9', requestId: 'action-1' }), null)
  })

  it('names no task the plan in force does not name', () => {
    const found = permissionOn(
      board([item('work-1', [wait()])], {}),
      card({ taskId: 'work-1', requestId: 'action-1' }),
      ME,
    )
    assert.equal(found?.task, null)
  })
})
