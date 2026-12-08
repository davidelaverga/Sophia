// A receipt addresses the Research task. Only its linked Design task can identify the initial static result.
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { ArtifactVersion, NativeStaticDesignReceipt, NativeTaskDetail } from '@sophia/contracts'
import { listArtifactVersions } from '../../api/artifacts.ts'
import { useOwnedTaskDetail } from '../artifacts/task-detail.ts'
import { reportRead, useReportFence } from '../artifacts/report-read.ts'
import type { Identity } from '../../app/dev-identity.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import { NativeDesignPreview } from './NativeDesignPreview.tsx'

export interface DesignReading {
  receiptId: string | null
  onChange: (receiptId: string | null) => void
}

interface Props {
  projectId: string
  actorId: string
  identity: Identity
  visible: boolean
  at: HeldAt
  receipt: NativeStaticDesignReceipt
  onClear: () => void
  reading: DesignReading
  askAbout?: ((versionId: string | null) => ReactNode) | undefined
}

type TaskRead = ReturnType<typeof useOwnedTaskDetail>
type Design = NonNullable<NativeTaskDetail['design']>

function ownedResearch(root: TaskRead, taskId: string, actorId: string) {
  const task = root.detail?.task
  if (root.query.isSuccess && task?.id === taskId && task.kind === 'research' && task.actorId === actorId)
    return root.detail
  return undefined
}

function linkedDesign(child: TaskRead, taskId: string | undefined, rootId: string) {
  const task = child.detail?.task
  const design = child.detail?.design
  if (child.query.isSuccess && task?.id === taskId && task?.kind === 'design' && design?.researchTaskId === rootId)
    return design
  return undefined
}

function useDesignTasks(props: Props) {
  const { identity, projectId, receipt, visible, actorId } = props
  const read = (taskId: string | undefined) => ({
    projectId,
    identity,
    taskId,
    queryKey: ['native-task', projectId, taskId, 'native-static-design', props.at.account, actorId],
    enabled: visible,
    retry: 0,
    refetchInterval: visible ? 15_000 : (false as const),
  })
  const root = useOwnedTaskDetail(read(receipt.taskId))
  const research = ownedResearch(root, receipt.taskId, actorId)
  const childId = research?.research?.html?.designTaskId
  const child = useOwnedTaskDetail(read(childId))
  const design = linkedDesign(child, childId, receipt.taskId)
  const artifactId = design?.artifactId === research?.task.artifactId ? design?.artifactId : undefined
  return { root, child, research, design, artifactId }
}

const closedDesign = (design: Design | undefined) =>
  design?.state === 'failed' || design?.state === 'cancelled' || design?.state === 'superseded'

const NOT_PUBLISHED = 'The static design wasn’t published.'
const CHECKING = 'The request was accepted. Checking its progress.'
const RESEARCH_STATE: Record<NativeTaskDetail['task']['state'], string> = {
  failed: NOT_PUBLISHED,
  cancelled: 'The task was cancelled.',
  outcome_unknown: 'The task’s outcome is unknown.',
  pending: 'The accepted request is queued.',
  running: CHECKING,
  succeeded: CHECKING,
}
const DESIGN_STATE: Record<Design['state'], string> = {
  designing: 'Sophia is designing the directions.',
  reviewing: 'The candidate is in review.',
  published: 'The static design was published.',
  failed: NOT_PUBLISHED,
  cancelled: NOT_PUBLISHED,
  superseded: NOT_PUBLISHED,
}

function statusOf(run: ReturnType<typeof useDesignTasks>): string {
  const { research, design, root, child } = run
  if (root.refused || child.refused) return 'This design’s task status is unavailable.'
  if (root.query.isError || child.query.isError) return 'Task status couldn’t be checked.'
  if (design) return DESIGN_STATE[design.state]
  if (research?.research?.html?.state === 'failed') return NOT_PUBLISHED
  return research ? RESEARCH_STATE[research.task.state] : CHECKING
}

export function NativeDesignResult(props: Props) {
  const { receipt, onClear } = props
  const run = useDesignTasks(props)
  const published = run.design?.state === 'published' ? run.design.publishedVersionId : undefined
  const taskState = run.research?.task.state
  const terminal = closedDesign(run.design) || taskState === 'failed' || taskState === 'cancelled'
  return (
    <>
      <p className="native-design-brief">
        <strong>Accepted Brief · {receipt.brief.revision}</strong>
      </p>
      <p className="muted">
        {receipt.resource.payerLabel} · {receipt.resource.currency} {receipt.resource.capUsd} cap
      </p>
      <p role="status">{statusOf(run)}</p>
      {published && run.artifactId && <PublishedDesign {...props} artifactId={run.artifactId} versionId={published} />}
      {terminal && (
        <button className="text-button" type="button" onClick={onClear}>
          Clear this request from the workspace
        </button>
      )}
    </>
  )
}

function PublishedDesign({
  projectId,
  identity,
  visible,
  at,
  receipt,
  artifactId,
  versionId,
  reading,
  askAbout,
}: Props & { artifactId: string; versionId: string }) {
  const refused = useReportFence(artifactId)
  const list = useQuery({
    queryKey: ['report-versions', artifactId, 'native-static-design', at.account],
    queryFn: reportRead(artifactId, () => listArtifactVersions(identity.token, artifactId)),
    enabled: visible,
    retry: false,
  })
  const versions =
    list.data?.filter(
      (version) => version.artifactId === artifactId && version.projectId === projectId && staticVersion(version),
    ) ?? []
  const initial = versions.find((version) => version.id === versionId)
  if (refused || list.isError) return <p role="status">This static design is unavailable.</p>
  if (!initial)
    return (
      <p role="status">
        {list.isPending ? 'Checking the published version…' : 'The published version is unavailable.'}
      </p>
    )
  return (
    <NativeDesignPreview
      key={artifactId}
      {...{ initial, versions, identity, at, visible, askAbout }}
      requestId={receipt.id}
      brief={receipt.brief}
      open={reading.receiptId === receipt.id}
      show={(open) => reading.onChange(open ? receipt.id : null)}
    />
  )
}

const staticVersion = (version: ArtifactVersion) =>
  (version.state === 'stable' || version.state === 'superseded') &&
  version.renditions?.some((rendition) => rendition.format === 'html')
