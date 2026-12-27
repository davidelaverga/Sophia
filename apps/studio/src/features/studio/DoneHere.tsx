// What someone came from their Home to do is done (app/came.ts): it says so, and the way back is right there, where they see it as it is
// now. Whoever didn't come from there is only told.
import { cameFor } from '../../app/came.ts'
import { useFinished } from '../home/finished.ts'
import { useGoHome } from './project-go.tsx'

export function DoneHere({ projectId, says }: { projectId: string; says: string }) {
  const goHome = useGoHome()
  return (
    <div className="done-here" role="status">
      <p>{says}</p>
      {goHome && cameFor(projectId) && (
        <button type="button" className="pill" onClick={goHome}>
          Back to Home
        </button>
      )}
    </div>
  )
}

/** The task they came for: once it is done it goes to its place among the others, and this stays. */
export function TaskDone({ projectId }: { projectId: string }) {
  const todoId = cameFor(projectId)?.todoId
  const done = useFinished().find((f) => f.task.id === todoId && f.stands === 'done')
  return done ? (
    <DoneHere projectId={projectId} says={`“${done.task.title}” is done. Everyone in the project sees it.`} />
  ) : null
}
