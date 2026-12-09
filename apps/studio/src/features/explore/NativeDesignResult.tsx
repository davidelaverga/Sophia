// A receipt addresses the Research task. Only its linked Design task can identify the initial static result.
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { ArtifactVersion, NativeStaticDesignReceipt, NativeTaskDetail } from '@sophia/contracts'
import { listArtifactVersions } from '../../api/artifacts.ts'
import { useOwnedTaskDetail, type OwnedTaskDetailRead } from '../artifacts/task-detail.ts'
import { taskAuthority, taskFenced } from '../artifacts/task-detail-read.ts'
import { reportRead, useReportFence } from '../artifacts/report-read.ts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import { NativeDesignPreview } from './NativeDesignPreview.tsx'
import { nativeDesignOutcome } from './native-design-outcome.ts'
import { NativeDesignWorkQuestion } from './NativeDesignWorkQuestion.tsx'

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

function currentDetail(client: QueryClient, read: OwnedTaskDetailRead, item: NativeTaskDetail | undefined): boolean {
  if (!read.taskId) return true
  const scope = { client, account: accountOf(read.identity), projectId: read.projectId, taskId: read.taskId }
  const current = client.getQueryState<NativeTaskDetail>(read.queryKey)
  return (
    !taskFenced(taskAuthority(scope)) &&
    current?.status === 'success' &&
    current.fetchStatus === 'idle' &&
    current.data === item
  )
}

function useDesignTasks(props: Props) {
  const { identity, projectId, receipt, visible, actorId } = props
  const client = useQueryClient()
  const read = (taskId: string | undefined) => ({
    projectId,
    identity,
    taskId,
    queryKey: ['native-task', projectId, taskId, 'native-static-design', props.at.account, actorId],
    enabled: visible,
    retry: 0,
    refetchInterval: visible ? 15_000 : (false as const),
  })
  const rootRead = read(receipt.taskId)
  const root = useOwnedTaskDetail(rootRead)
  const research = ownedResearch(root, receipt.taskId, actorId)
  const childId = research?.research?.html?.designTaskId
  const childRead = read(childId)
  const child = useOwnedTaskDetail(childRead)
  const design = linkedDesign(child, childId, receipt.taskId)
  const artifactId = design?.artifactId === research?.task.artifactId ? design?.artifactId : undefined
  const current = () =>
    visible && currentDetail(client, rootRead, root.detail) && currentDetail(client, childRead, child.detail)
  return { root, child, research, design, artifactId, current }
}

function statusOf(run: ReturnType<typeof useDesignTasks>) {
  const { research, design, root, child } = run
  if (root.refused || child.refused) return { message: 'This design’s task status is unavailable.', clear: false }
  if (root.query.isError || child.query.isError) return { message: 'Task status couldn’t be checked.', clear: false }
  return nativeDesignOutcome(research?.task.state, research?.research?.html, design?.state)
}

function designQuestion(
  { identity, projectId, receipt, visible }: Props,
  versionId: string | null,
  versionNumber?: number,
): ReactNode {
  return (
    <NativeDesignWorkQuestion {...{ identity, projectId, versionId, versionNumber, visible }} requestId={receipt.id} />
  )
}

function currentQuestion(
  props: Props,
  run: ReturnType<typeof useDesignTasks>,
  published: string | undefined,
  terminal: boolean,
) {
  const { root, child, research } = run
  const canAsk =
    !published &&
    !terminal &&
    !!research &&
    !root.refused &&
    !child.refused &&
    !root.query.isError &&
    !child.query.isError
  if (!canAsk) return null
  return props.askAbout ? props.askAbout(null) : designQuestion(props, null)
}

export function NativeDesignResult(props: Props) {
  const { receipt, onClear } = props
  const run = useDesignTasks(props)
  const published = run.design?.state === 'published' ? run.design.publishedVersionId : undefined
  const status = statusOf(run)
  const clear = () => {
    if (run.current()) onClear()
  }
  return (
    <>
      <p className="native-design-brief">
        <strong>Accepted Brief · {receipt.brief.revision}</strong>
      </p>
      <p className="muted">
        {receipt.resource.payerLabel} · {receipt.resource.currency} {receipt.resource.capUsd} cap
      </p>
      <p role="status">{status.message}</p>
      {currentQuestion(props, run, published ?? undefined, status.clear)}
      {published && run.artifactId && <PublishedDesign {...props} artifactId={run.artifactId} versionId={published} />}
      {status.clear && (
        <button className="text-button" type="button" disabled={!run.current()} onClick={clear}>
          Clear this request from the workspace
        </button>
      )}
    </>
  )
}

function PublishedDesign(props: Props & { artifactId: string; versionId: string }) {
  const { projectId, identity, visible, at, receipt, artifactId, versionId, reading, askAbout } = props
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
      {...{ initial, versions, identity, at, visible }}
      askAbout={
        askAbout ??
        ((selectedId) =>
          designQuestion(props, selectedId, versions.find((item) => item.id === selectedId)?.versionNumber))
      }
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
