import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assignment, goal, item, plan, view } from './board-samples.ts'
import type { BoardView, GoalView } from './board-view.ts'
import { boardRows, proposedGoalFor, taskCollection } from './workspace-rows.ts'

const now = new Date('2026-12-08T10:00:00Z')
const viewerId = 'luis'
const readers = { resources: [], people: { luis: { id: viewerId, name: 'Luis' } }, viewerId }
const obligation = item('prepare-b2', {
  purpose: 'Prepare B2 prototype',
  assignee_kind: 'human',
  assignee_id: viewerId,
})
const current = plan([obligation])
const proposal = { ...current, state: 'proposed', decision_ref: null } as const
const workspace = (g: GoalView): BoardView => ({
  schema_version: 'sophia.work.board.v1',
  project_id: current.project_id,
  snapshot_cursor: '1',
  observed_at: now.toISOString(),
  coverage: 'complete',
  goals: [g],
})

const collection = (board: BoardView, query = '') =>
  taskCollection(boardRows(board, readers, now, true), query, new Map())

test('a proposed human assignee adds plan context only, including when its name matches search', () => {
  const board = workspace(goal(null, [], { proposed_plans: [proposal] }))
  assert.deepEqual(collection(board), { all: [], for_you: [], waiting: [], complete: [] })
  assert.deepEqual(collection(board, obligation.purpose).all, [])
  assert.equal(proposedGoalFor(board.goals, obligation.id), current.goal_id)
})

test('the same obligation becomes work for the viewer if admitted in the accepted plan', () => {
  const board = workspace(goal(current, [view(obligation.id)]))
  assert.deepEqual(
    collection(board).all.map((r) => r.id),
    [obligation.id],
  )
  assert.deepEqual(
    collection(board).for_you.map((r) => r.id),
    [obligation.id],
  )
})

test('an actual observation survives even when a proposed item has the same identity', () => {
  const board = workspace(
    goal(
      null,
      [
        view(obligation.id, {
          lifecycle: 'running',
          assignment: assignment(obligation.id, {
            executor: {
              kind: 'human',
              display_name: 'Luis',
              role: 'Contributor',
              owner_id: viewerId,
              resource_id: null,
            },
          }),
        }),
      ],
      { proposed_plans: [proposal] },
    ),
  )
  const rows = boardRows(board, readers, now, true)
  assert.deepEqual(
    rows.map(({ id, title, status, forYou }) => ({ id, title, status, forYou })),
    [{ id: obligation.id, title: 'Observed work', status: 'Active', forYou: true }],
  )
  const row = rows[0]
  assert.ok(row?.kind === 'work')
  assert.equal(row.plan, null)
  assert.equal(row.operable, false)
})

test('a pending dependency uses its authorized task title, respondent, detail, or generic wording', () => {
  const prerequisite = item('explanation', { purpose: 'Record the chief engineer’s explanation' })
  const shown = (ref: string, detail: string, respondent_id: string | null = null) => {
    const waiting = view(obligation.id, {
      lifecycle: 'waiting',
      assignment: assignment(obligation.id),
      waiting_on: [{ kind: 'dependency', reference_id: ref, respondent_id, detail, state: 'pending' }],
    })
    const board = workspace(goal(plan([obligation, prerequisite]), [waiting, view(prerequisite.id)]))
    return collection(board).waiting[0]?.detail
  }
  assert.equal(shown(prerequisite.id, 'Look at the report.'), 'Depends on “Record the chief engineer’s explanation”')
  assert.equal(shown('not-in-this-project', 'Look at the report.', viewerId), 'Waiting on Luis')
  assert.equal(
    shown('not-in-this-project', 'Waiting for the chief engineer’s explanation.'),
    'Waiting for the chief engineer’s explanation.',
  )
  assert.equal(shown('not-in-this-project', '   '), 'Waiting on other work')
})
