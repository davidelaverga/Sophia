// A permission's record, in its card's larger view (permission-view.ts): the task that waits for it and what was asked,
// read from the project's board. It renders; it answers nothing, because a permission is answered in the tool that
// asked. The board is the one the decision's choices read (the same query), so opening both costs one read. While it
// is being read the place it will stand in is held, so the view does not jump; a read that fails or a board without
// the wait leaves the card as it was, with its press to the task.
import { useQuery } from '@tanstack/react-query'
import type { Candidate } from './candidates.ts'
import type { DecisionDeps } from './DecisionChoices.tsx'
import { PERMISSION_LABEL, permissionOn, TASK_LABEL, YOU_ANSWER } from './permission-view.ts'

interface Props {
  candidate: Candidate
  deps: DecisionDeps
}

export function PermissionDetail({ candidate, deps }: Props) {
  const projectId = candidate.ref.projectId
  const board = useQuery({
    queryKey: ['next-decision-board', projectId, deps.name],
    queryFn: ({ signal }) => deps.readBoard(projectId ?? '', signal),
    enabled: projectId !== null,
  })
  if (board.isPending && projectId !== null) return <div className="vn-detail" data-reading aria-busy="true" />
  const detail = board.data ? permissionOn(board.data, candidate, deps.viewerId) : null
  if (!detail) return null
  return (
    <dl className="vn-detail" data-permission>
      {detail.task && (
        <div>
          <dt>{TASK_LABEL}</dt>
          <dd>{detail.task}</dd>
        </div>
      )}
      <div>
        <dt>{PERMISSION_LABEL}</dt>
        <dd className="vn-asked">{detail.asked}</dd>
        {detail.yours && <dd className="vn-who">{YOU_ANSWER}</dd>}
      </div>
    </dl>
  )
}
