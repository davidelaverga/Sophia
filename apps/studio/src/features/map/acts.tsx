// What a person can do to a goal or a task where it stands (docs/plans/project-map.md): the same commands its own page
// offers, by the same rules and in the same words, and what came of each. The board's view decides what is offered.
import { Tag } from '@sophia/ui'
import type { Goal } from '@sophia/contracts'
import type { Identity } from '../../app/dev-identity.ts'
import { commandSpace } from '../resources/command-store.ts'
import { useActs } from '../resources/SessionActs.tsx'
import { GOAL_STATUS } from '../work/labels.ts'
import { boardOf } from '../work/planning/plan.ts'
import type { ReadBoard } from '../work/planning/ServedWork.tsx'
import { TaskActions } from '../work/planning/TaskActions.tsx'
import { WorkControls } from '../work/WorkControls.tsx'

/** Who is looking, and what they may do here. */
export interface Acting {
  projectId: string
  identity: Identity
  /** Editors and admins act on a goal; a viewer reads how it stands. */
  canAct: boolean
  admin: boolean
  board: ReadBoard | undefined
}

/** The plan the board shows for a goal, as its page reads it. */
function planOf(goalId: string, { board, projectId }: Pick<Acting, 'board' | 'projectId'>) {
  if (!board) return null
  const { goals, people, viewerId } = board
  const goal = goals.find((g) => g.goal_id === goalId)
  return boardOf(goal, { resources: [], people, viewerId, project: projectId })
}

/** How the goal one is in stands; to hold it, go on with it or stop it; and its plan, to take away. */
export function GoalActs({ goal, ...acting }: Acting & { goal: Goal }) {
  const { projectId, identity, canAct, admin, board } = acting
  const { label, tone } = GOAL_STATUS[goal.status]
  return (
    <div className="goal-acts" data-own>
      <Tag tone={tone}>{label}</Tag>
      {canAct && (
        <WorkControls key={goal.id} {...{ goal, projectId, admin }} identity={identity.name} token={identity.token} />
      )}
      {board?.exportPlan(goal.id)}
    </div>
  )
}

/** What may be sent to one task's own session, from its page; nothing where the board offers nothing. */
export function TaskActs({
  taskId,
  goalId,
  ...acting
}: Pick<Acting, 'projectId' | 'board'> & { taskId: string; goalId: string }) {
  const { projectId, board } = acting
  const plan = planOf(goalId, acting)
  const live = plan?.operable === true && board?.coverage !== 'unavailable'
  const acts = useActs(
    live ? board?.ports.command : undefined,
    projectId,
    commandSpace(projectId, board?.viewerId ?? null),
  )
  const row = plan?.operable ? plan.rows.find((r) => r.item.id === taskId) : undefined
  return row ? <TaskActions key={taskId} row={row} acts={acts} keys={null} /> : null
}
