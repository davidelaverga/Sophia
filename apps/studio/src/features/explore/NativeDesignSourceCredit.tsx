import { useQuery } from '@tanstack/react-query'
import type { ArtifactVersion, NativeStaticDesignReceipt, ReportSource } from '@sophia/contracts'
import { listReportSources } from '../../api/artifacts.ts'
import type { Identity } from '../../app/dev-identity.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import { reportRead, useReportFence } from '../artifacts/report-read.ts'
import { sourceTitle } from '../artifacts/report-view.ts'
import { useDocumentViewer } from '../artifacts/viewer-context.ts'

export type AdmittedBriefSource = Pick<NativeStaticDesignReceipt['brief'], 'sourceId' | 'revision'>

interface Props {
  version: ArtifactVersion
  identity: Identity
  at: HeldAt
  visible: boolean
  brief: AdmittedBriefSource
}

/** A credit from the chosen version's authorized source list. The receipt only names an input if this version cites it. */
function creditOf(sources: readonly ReportSource[], brief: AdmittedBriefSource) {
  const source = sources[0]
  if (!source) return null
  if (sources.length > 1) return { text: `${sources.length} sources`, action: 'Open cited sources' }
  const name = source.sourceId === brief.sourceId ? `Accepted Brief ${brief.revision}` : sourceTitle(source)
  return { text: name, action: `Open cited source ${name}` }
}

export function NativeDesignSourceCredit({ version, identity, at, visible, brief }: Props) {
  const { artifactId, id: versionId } = version
  const viewer = useDocumentViewer()
  const refused = useReportFence(artifactId)
  const sources = useQuery({
    queryKey: ['native-static-design-sources', at.account, at.project, artifactId, versionId],
    queryFn: reportRead(artifactId, () => listReportSources(identity.token, artifactId, versionId)),
    enabled: visible && !refused,
    retry: false,
    gcTime: 0,
  })
  if (!visible || refused) return null
  const credit = sources.isSuccess && !sources.isFetching ? creditOf(sources.data.sources, brief) : null
  if (!credit) {
    return (
      <span className="muted native-design-source-credit">
        {sources.isFetching ? 'Checking source…' : 'Source unknown'}
      </span>
    )
  }
  if (!viewer) return <span className="native-design-source-credit">{credit.text}</span>
  return (
    <button
      type="button"
      className="text-button native-design-source-credit"
      aria-label={credit.action}
      title={credit.text}
      onClick={(event) => viewer.open({ artifactId, versionId, tab: 'sources', format: 'html' }, event.currentTarget)}
    >
      {credit.text}
    </button>
  )
}
