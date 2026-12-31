// What a permission's larger view says beyond its card (design 02 section 1.5: the larger view brings the card forward
// with all it holds). Pure. The card says a permission is asked and for how long; the record behind it, on the
// project's board, says which task waits for it and exactly what was asked (the command, the file). Both are read from
// the board, by the task and the request the need names, and shown as they stand there: nothing is guessed, and a
// board that does not hold the wait shows nothing. A permission is answered in the tool that asked, never here, and
// the words say so as the task's own sheet does (features/work/planning/TaskSheet.tsx).
import type { BoardView, GoalView, ItemView, Wait } from '../../features/work/planning/board-view.ts'
import type { Candidate } from './candidates.ts'

export interface PermissionDetail {
  /** The task that waits for it, by its purpose; null when the plan in force does not name it. */
  task: string | null
  /** What was asked, in the record's own words ("Run a shell command: …"). */
  asked: string
  /** The record names this viewer as the one who answers it. Anyone else is not said: Home has no names to give. */
  yours: boolean
}

/** The task sheet's own words for this wait and for who answers it. */
export const PERMISSION_LABEL = 'Permission in its tool'
export const TASK_LABEL = 'Task'
export const YOU_ANSWER = 'You answer it'

/** The wait for `requestId` that an item still holds: a permission, by its request, not yet over. Null otherwise. */
function waitOn(item: ItemView, requestId: string): Wait | null {
  const wait = item.waiting_on.find((w) => w.kind === 'native_permission' && w.reference_id === requestId)
  return !wait || wait.state === 'resolved' || wait.state === 'expired' ? null : wait
}

/** The task's purpose as the plan in force names it; null when it names none. */
function purposeOf(goal: GoalView, workId: string): string | null {
  const named = goal.current_plan?.items.find((planned) => planned.id === workId)?.purpose.trim() ?? ''
  return named === '' ? null : named
}

/**
 * The permission a card is about, as the board has it: the wait by its request (the need's reference) on the task the
 * need names, else on whichever task holds that request. Null when the board holds no such wait, or it is over.
 */
export function permissionOn(board: BoardView, candidate: Candidate, viewerId: string | null): PermissionDetail | null {
  const { taskId, requestId } = candidate.ref.at ?? {}
  if (requestId === undefined) return null
  for (const goal of board.goals) {
    for (const item of goal.items.filter((held) => taskId === undefined || held.work_id === taskId)) {
      const wait = waitOn(item, requestId)
      if (!wait) continue
      const asked = wait.detail.trim()
      if (asked === '') return null
      const yours = viewerId !== null && wait.respondent_id === viewerId
      return { task: purposeOf(goal, item.work_id), asked, yours }
    }
  }
  return null
}
