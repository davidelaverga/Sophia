import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { BuildDestination, BuildTransfer, FullVerificationStatus } from '../../api/explore-build-handoff.ts'
import { reportedBuildLinks, reportedDeploymentHref } from './build-inspection-view.ts'

interface Props {
  report: BuildDestination['returns'][number]
  repository: string
  version: { number: number; id: string; approvalId: string }
  transfer: BuildTransfer | undefined
  verification?: FullVerificationStatus | undefined
  takeFocus: (returnId: string) => boolean
}

export function BuildInspection({ report, repository, version, transfer, verification, takeFocus }: Props) {
  const description = useId()
  const details = useId()
  const action = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)
  useLayoutEffect(() => {
    if (!takeFocus(report.id)) return
    const active = document.activeElement
    if (active === document.body || active?.closest('.build-return-form')) action.current?.focus()
  }, [report.id, takeFocus])
  return (
    <section className="build-inspection" aria-label="Reported Build">
      <h4>Reported Build</h4>
      <p id={description}>
        Approved v{version.number} · {transfer ? 'Full-transfer report' : 'Render-only report'}
      </p>
      <button
        type="button"
        className="pill primary"
        ref={action}
        aria-describedby={description}
        aria-controls={details}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        Inspect Build
      </button>
      <div id={details} hidden={!expanded}>
        {expanded && <InspectionDetails {...{ report, repository, version, transfer, verification }} />}
      </div>
    </section>
  )
}

function InspectionDetails({ report, repository, version, transfer, verification }: Omit<Props, 'takeFocus'>) {
  const links = reportedBuildLinks(repository, report)
  const deployment = reportedDeploymentHref(report, verification, window.location.hostname)
  const refersToDeployment = Boolean(report.deploymentReference || report.deployedSha)
  return (
    <div className="build-inspection-content">
      <div className="build-inspection-links">
        {links.candidate && <InspectionLink href={links.candidate}>Open reported candidate on GitHub</InspectionLink>}
        {links.pullRequest && (
          <InspectionLink href={links.pullRequest}>Open reported PR #{report.pullRequestNumber}</InspectionLink>
        )}
        {links.repository && <InspectionLink href={links.repository}>Open bound repository</InspectionLink>}
        {deployment && <InspectionLink href={deployment}>Open reported deployment</InspectionLink>}
      </div>
      {report.candidateSha ? (
        <p className="muted">For a local-only candidate, use its commit in your Codex checkout.</p>
      ) : (
        <p className="muted">Candidate commit missing from this report.</p>
      )}
      {!deployment && (
        <p className="muted">
          {refersToDeployment
            ? 'A current matching release is needed to open the reported deployment.'
            : 'Source report only. No deployment reported.'}
        </p>
      )}
      <dl className="build-verification-checks">
        <Fact label="Repository" detail={repository} />
        <Fact label="Candidate commit" detail={report.candidateSha} />
        <Fact label="Merge commit" detail={report.mergeSha} />
        <Fact label="Deployment" detail={deployment} />
        <Fact label="Deployed commit" detail={deployment ? report.deployedSha : undefined} />
        <Fact label="Version ID" detail={version.id} />
        <Fact label="Approval ID" detail={version.approvalId} />
        <Fact label="Transfer ID" detail={transfer?.id} />
        <Fact label="Return ID" detail={report.id} />
      </dl>
    </div>
  )
}

function InspectionLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="pill" href={href} target="_blank" rel="noopener noreferrer">
      {children} <span className="sr-only">(opens in a new tab)</span>
    </a>
  )
}

function Fact({ label, detail }: { label: string; detail: string | undefined }) {
  if (!detail) return null
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <code>{detail}</code>
      </dd>
    </div>
  )
}
