// A receipt addresses the Research task. Only its linked Design task can identify the initial static result.
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { ArtifactVersion, MissionFrame, NativeStaticDesignReceipt } from '@sophia/contracts'
import { listArtifactVersions } from '../../api/artifacts.ts'
import { reportRead, useReportFence } from '../artifacts/report-read.ts'
import type { Identity } from '../../app/dev-identity.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import { NativeDesignPreview } from './NativeDesignPreview.tsx'
import { statusOf, useDesignTasks } from './native-design-progress.ts'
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
  brief: MissionFrame | null
  onClear: () => void
  reading: DesignReading
  askAbout?: ((versionId: string | null) => ReactNode) | undefined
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
  const { projectId, actorId, identity, visible, at, receipt, brief, artifactId, versionId, reading, askAbout } = props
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
      followUp={{ base: receipt, currentBrief: brief, actorId }}
      open={reading.receiptId === receipt.id}
      show={(open) => reading.onChange(open ? receipt.id : null)}
    />
  )
}

const staticVersion = (version: ArtifactVersion) =>
  (version.state === 'stable' || version.state === 'superseded') &&
  version.renditions?.some((rendition) => rendition.format === 'html')
