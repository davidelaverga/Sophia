// The Build report, brought forward beside the design (VP-09): where the Build is in one line, its four stages, what
// came back with its commit and checks as the record holds them, and what the approved version changes, from component
// up to page. The record's own identifiers are behind «Details».
import { useQuery } from '@tanstack/react-query'
import type { BuildDestination } from '../../api/explore-build-handoff.ts'
import type { ExploreVersion } from '../../api/managed-explore.ts'
import { ChangeList } from '../surface/components/ChangeList.tsx'
import { StageList } from '../surface/components/StageList.tsx'
import { readElementMap, type LoopScope } from '../studio/source.ts'
import { labelOf } from '../studio/versions.ts'
import { Focus } from './Approve.tsx'
import { changesOf, CHECK_WORDS, shortCommit, type Report, type Returned, type RunSource } from './report-view.ts'
import { StageSign } from './signs.tsx'
import type { Who } from './builder.ts'
import { WhoBuilds } from './Who.tsx'
import { GAP_NOTE, MAP_NOTE, NO_CHANGES, SOURCE_TAG } from './words.ts'

function useBoxes(scope: LoopScope, version: ExploreVersion | null) {
  return useQuery({
    queryKey: ['next-studio-elements', scope.projectId, scope.sessionId, version?.id, version?.entrySha256],
    queryFn: ({ signal }) => (version ? readElementMap(scope, version, signal) : []),
    retry: false,
  })
}

interface ChangesProps {
  scope: LoopScope
  version: ExploreVersion
  before: ExploreVersion | null
}

function Changes({ scope, version, before }: ChangesProps) {
  const now = useBoxes(scope, version).data ?? []
  const was = useBoxes(scope, before).data ?? []
  const label = labelOf(version)
  // Elements are compared only where both renders have a map: with one alone, everything would read as new.
  const mapped = now.length > 0 && was.length > 0
  const groups = changesOf(mapped ? was : [], mapped ? now : [], version.changeSummary, label)
  return (
    <section className="vb-part" aria-label={`What ${label} changes`}>
      <h3 className="vb-part-head">
        What {label} changes{before ? ` from ${labelOf(before)}` : ''}
      </h3>
      {groups.length > 0 ? <ChangeList groups={groups} /> : <p className="vb-note">{NO_CHANGES}</p>}
      {mapped && <p className="vb-note">{MAP_NOTE}</p>}
    </section>
  )
}

function Back({ back }: { back: Returned }) {
  return (
    <section className="vb-part" aria-label="What came back">
      <h3 className="vb-part-head">What came back</h3>
      <dl className="vb-facts" data-returned>
        <div>
          <dt>Source commit</dt>
          <dd className="vb-sum" title={back.commit ?? undefined}>
            {back.commit ? shortCommit(back.commit) : 'not named'}
          </dd>
        </div>
        {back.pullRequest !== null && (
          <div>
            <dt>Pull request</dt>
            <dd>#{back.pullRequest}</dd>
          </div>
        )}
        <div>
          <dt>Source review</dt>
          <dd data-check={back.sourceReview}>{CHECK_WORDS[back.sourceReview]}</dd>
        </div>
        <div>
          <dt>Deployed app</dt>
          <dd data-check={back.deployedApp}>{CHECK_WORDS[back.deployedApp]}</dd>
        </div>
      </dl>
    </section>
  )
}

function Details({ record }: { record: BuildDestination }) {
  const sent = record.export
  if (!sent) return null
  return (
    <details className="vb-details">
      <summary>Details</summary>
      <dl className="vb-facts">
        <div>
          <dt>Repository</dt>
          <dd>{sent.manifest.repository}</dd>
        </div>
        <div>
          <dt>Starts from</dt>
          <dd className="vb-sum">
            {sent.manifest.defaultBranch} · {shortCommit(sent.manifest.seedCommit)}
          </dd>
        </div>
        <div>
          <dt>Handoff</dt>
          <dd className="vb-sum" title={sent.sha256}>
            {sent.sha256.slice(0, 12)}
          </dd>
        </div>
        <div>
          <dt>Returns recorded</dt>
          <dd>{record.returns.length}</dd>
        </div>
      </dl>
    </details>
  )
}

interface Props {
  scope: LoopScope
  record: BuildDestination
  report: Report
  source: RunSource
  who: Who | null
  version: ExploreVersion
  before: ExploreVersion | null
  onClose: () => void
}

export function BuildReport({ scope, record, report, source, who, version, before, onClose }: Props) {
  const label = labelOf(version)
  return (
    <Focus name="Build report" title={`Build report · ${label}`} tag={SOURCE_TAG[source]} onClose={onClose}>
      <div role="status" className="vb-says">
        <p className="vb-line" data-build-line data-stage={report.stage}>
          <StageSign stage={report.stage} />
          <span>{report.line}</span>
        </p>
        {report.needsSnapshot && (
          <p className="vb-held" data-build-gap>
            {GAP_NOTE}
          </p>
        )}
      </div>
      <StageList stages={report.stages} />
      <WhoBuilds who={who} />
      {report.returned && <Back back={report.returned} />}
      <Changes scope={scope} version={version} before={before} />
      <Details record={record} />
    </Focus>
  )
}
