import { useQuery } from '@tanstack/react-query'
import type { WorkResult } from '@sophia/contracts'
import { workResult } from '../../../api/work.ts'
import type { Identity } from '../../../app/dev-identity.ts'
import { allowed } from './plan.ts'
import { refOf, resultsOf } from './results.ts'
import { exactResult } from './served.ts'
import type { WorkspaceRow } from './workspace-rows.ts'

const VERDICT: Record<NonNullable<WorkResult['verdict']>, string> = {
  supported: 'Supported by the evidence',
  changes_required: 'Changes required',
  insufficient_evidence: 'Insufficient evidence',
}

/** Use only the observed current result, and only the verdict returned for its exact identity. */
export function WorkspaceVerdict({
  work,
  projectId,
  identity,
  viewerId,
  enabled,
}: {
  work: Extract<WorkspaceRow, { kind: 'work' }>
  projectId: string
  identity: Identity
  viewerId: string | null
  enabled: boolean
}) {
  const result =
    work.sourceReview && work.complete && allowed(work.row, 'open_result') ? resultsOf(work.row.view).current : null
  const ref = result ? refOf(work.id, result) : null
  const read = useQuery({
    queryKey: ['workspace-review-verdict', projectId, viewerId, ref],
    queryFn: async ({ signal }) => {
      if (!ref) return null
      const packet = await workResult(identity.token, projectId, ref.work_id, ref.version_id, signal)
      return (await exactResult(ref, packet)) ? (packet.verdict ?? null) : null
    },
    enabled: enabled && viewerId !== null && ref !== null,
    retry: false,
    staleTime: 30_000,
  })
  return enabled && viewerId !== null && read.isSuccess && read.data ? (
    <span className="workspace-task-verdict" data-verdict={read.data}>
      {VERDICT[read.data]}
    </span>
  ) : null
}
