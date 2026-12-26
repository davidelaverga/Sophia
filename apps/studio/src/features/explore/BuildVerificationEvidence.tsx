import {
  sameFullVerificationTarget,
  type FullVerificationReceipt,
  type FullVerificationRelease,
  type FullVerificationStatus,
  type FullVerificationTarget,
  type SourceEvidenceReceipt,
  type SourceMatch,
  type VerificationChecks,
  type VerificationKind,
  type VerificationReview,
  type mergeLinkMethods,
} from '../../api/explore-build-handoff.ts'

export const verificationKindLabel: Record<VerificationKind, string> = {
  source_review: 'Source review',
  deployed_app: 'Deployed app check',
}

export const mergeMethodLabel: Record<(typeof mergeLinkMethods)[number], string> = {
  candidate_ancestor: 'Candidate is an ancestor of the merge',
  reviewed_patch_equivalence: 'Reviewed patch equivalence',
}

export const sourceMatchLabel: Record<SourceMatch, string> = {
  pending: 'Pending',
  unmatched: 'Unmatched',
  matched: 'Matched',
}

export function VerificationTarget({
  target,
  exactSourceEvidence,
}: {
  target: VerificationReview['target']
  exactSourceEvidence: boolean
}) {
  return (
    <dl className="build-verification-target">
      <div>
        <dt>Repository</dt>
        <dd>
          {target.repository} · {target.repositoryId}
        </dd>
      </div>
      <div>
        <dt>Pull request</dt>
        <dd>#{target.pullRequestNumber}</dd>
      </div>
      {exactSourceEvidence && (
        <div>
          <dt>Expected export manifest SHA-256</dt>
          <dd>
            <code>{target.exportSha256}</code>
          </dd>
        </div>
      )}
      <div>
        <dt>{exactSourceEvidence ? 'Expected candidate commit' : 'Candidate commit'}</dt>
        <dd>
          <code>{target.candidateSha}</code>
        </dd>
      </div>
      <div>
        <dt>{exactSourceEvidence ? 'Reported merge commit' : 'Merge commit'}</dt>
        <dd>
          <code>{target.mergeSha}</code>
        </dd>
      </div>
      <div>
        <dt>Reported deployment reference</dt>
        <dd>
          <code>{target.deploymentReference}</code>
        </dd>
      </div>
      <div>
        <dt>Deployed commit</dt>
        <dd>
          <code>{target.deployedSha}</code>
        </dd>
      </div>
    </dl>
  )
}

const checkLabel: Record<VerificationChecks[keyof VerificationChecks], string> = {
  pending: 'Pending',
  passed: 'Passed',
  failed: 'Failed',
  blocked: 'Blocked',
  unknown: 'Unknown',
  authority_withdrawn: 'Reviewer authority withdrawn',
}

export function CurrentVerificationChecks({
  checks,
  sourceMatch,
}: {
  checks: VerificationChecks
  sourceMatch: SourceMatch | undefined
}) {
  return (
    <dl className="build-verification-checks">
      <div>
        <dt>{verificationKindLabel.source_review}</dt>
        <dd>{checkLabel[checks.sourceReview]}</dd>
      </div>
      <div>
        <dt>Exact source match</dt>
        <dd>{sourceMatch ? sourceMatchLabel[sourceMatch] : 'Unavailable on this server'}</dd>
      </div>
      <div>
        <dt>Last recorded deployed app check</dt>
        <dd>{checkLabel[checks.deployedApp]}</dd>
      </div>
    </dl>
  )
}

export function SourceEvidenceFacts({ evidence }: { evidence: SourceEvidenceReceipt }) {
  const { observation, matchAtRecord } = evidence
  const { observedExportManifestSha256, reviewedCandidateSha, mergeLink, retainedEvidence } = observation
  return (
    <>
      <p>Source match at recording · {sourceMatchLabel[matchAtRecord]}</p>
      {observedExportManifestSha256 && (
        <p>
          Observed export manifest SHA-256 <code>{observedExportManifestSha256}</code>
        </p>
      )}
      {reviewedCandidateSha && (
        <p>
          Reviewed candidate commit <code>{reviewedCandidateSha}</code>
        </p>
      )}
      {mergeLink && (
        <>
          <p>
            Reviewed merge commit <code>{mergeLink.reviewedMergeSha}</code>
          </p>
          <p>Merge relationship · {mergeMethodLabel[mergeLink.method]}</p>
        </>
      )}
      {retainedEvidence && (
        <>
          <p>
            Retained evidence ID <code>{retainedEvidence.id}</code>
          </p>
          <p>
            Retained evidence SHA-256 <code>{retainedEvidence.sha256}</code>
          </p>
        </>
      )}
    </>
  )
}

const fullCheckLabel: Record<FullVerificationStatus['checks']['sourceReview'], string> = {
  pending: 'Pending',
  passed: 'Passed',
  failed: 'Failed',
  blocked: 'Blocked',
  unknown: 'Unknown',
  unmatched: 'Evidence did not match',
  stale: 'Stale',
}

const dispositionLabel: Record<FullVerificationReceipt['outcome'], string> = {
  passed: 'Passed',
  failed: 'Failed',
  blocked: 'Blocked',
  unknown: 'Unknown',
}

const matchLabel: Record<FullVerificationReceipt['matchAtRecord'], string> = {
  matched: 'Matched',
  pending: 'Pending',
  failed: 'Failed',
  unmatched: 'Unmatched',
}

function FactRows({ rows }: { rows: readonly (readonly [string, string | number | null])[] }) {
  return (
    <dl className="build-verification-target build-verification-checks">
      {rows.map(
        ([label, value]) =>
          value !== null && (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <code>{value}</code>
              </dd>
            </div>
          ),
      )}
    </dl>
  )
}

function ObservationTime({ value }: { value: string }) {
  return <time dateTime={value}>{new Date(value).toLocaleString()}</time>
}

export function FullVerificationTargetFacts({ target }: { target: FullVerificationTarget }) {
  return (
    <>
      <FactRows
        rows={[
          ['Repository', `${target.repository} · ${target.repositoryId}`],
          ['Base ref', target.baseRef],
          ['Implementation ref', target.implementationRef],
          ['Reported candidate commit', target.candidateSha],
          ['Reported merge commit', target.mergeSha],
        ]}
      />
      <details>
        <summary>Source and return identifiers</summary>
        <FactRows
          rows={[
            ['Base commit', target.seedCommit],
            ['Reported pull request', target.pullRequestNumber === null ? null : `#${target.pullRequestNumber}`],
            ['Full transfer SHA-256', target.transferSha256],
            ['Return ID', target.returnId],
            ['Approved rendition SHA-256', target.exportSha256],
          ]}
        />
      </details>
      {target.release && (
        <details>
          <summary>Deployment generation · {target.release.identity.deploymentId}</summary>
          <DeploymentFacts release={target.release} />
        </details>
      )}
    </>
  )
}

function DeploymentFacts({ release }: { release: FullVerificationRelease }) {
  const { identity } = release
  return (
    <>
      <FactRows
        rows={[
          ['Environment', identity.environment],
          ['Deployment generation', identity.deploymentId],
          ['Recorded deployment reference', identity.deploymentReference],
          ['Deployed commit', identity.deployedSha],
          ['Mapping source commit', identity.mappingSourceSha],
          ['Backend artifact SHA-256', identity.artifactSha256],
          ['Configuration SHA-256', identity.configurationSha256],
          ['Release evidence ID', release.id],
          ['Release evidence SHA-256', release.sha256],
        ]}
      />
      <p>
        Release observed <ObservationTime value={release.observedAt} />
      </p>
    </>
  )
}

export function FullVerificationReceiptFacts({ receipt }: { receipt: FullVerificationReceipt }) {
  const { evidence, target } = receipt
  const identity = target.release?.identity
  return (
    <>
      <p>Submitted disposition · {dispositionLabel[receipt.outcome]}</p>
      <p>Evidence match at recording · {matchLabel[receipt.matchAtRecord]}</p>
      {identity && (
        <p>
          Recorded deployment · {identity.environment} · {identity.deploymentId}
        </p>
      )}
      <p>
        Observed <ObservationTime value={evidence.observedAt} />
      </p>
      <p>
        Recorded <ObservationTime value={receipt.recordedAt} />
      </p>
      <FactRows
        rows={[
          ['Return ID', target.returnId],
          ['Verification receipt ID', receipt.id],
          ['Retained evidence ID', evidence.id],
          ['Retained evidence SHA-256', evidence.sha256],
          ['Retained evidence reference', evidence.reference],
          ['Release evidence ID', target.release?.id ?? null],
        ]}
      />
    </>
  )
}

function observedOrder(instant: string) {
  const fraction = /\.(\d+)(?:Z|[+-]\d\d:\d\d)$/u.exec(instant)?.[1]
  return Date.parse(instant) + Number(`0.${fraction?.slice(3) || '0'}`)
}

function matchedAppObservation(status: FullVerificationStatus) {
  const { sourceTarget, appTarget, checks, receipts, currentReturnId } = status
  if (
    status.status !== 'verified_in_app' ||
    checks.sourceReview !== 'passed' ||
    checks.deployedApp !== 'passed' ||
    !sourceTarget ||
    !appTarget?.release
  )
    return undefined
  const current = receipts
    .filter((receipt) => receipt.target.returnId === currentReturnId)
    .toSorted(
      (a, b) => observedOrder(b.evidence.observedAt) - observedOrder(a.evidence.observedAt) || b.revision - a.revision,
    )
  const matched = (kind: VerificationKind, target: FullVerificationTarget) => {
    const receipt = current.find((item) => item.kind === kind)
    return receipt?.matchAtRecord === 'matched' &&
      receipt.outcome === 'passed' &&
      sameFullVerificationTarget(receipt.target, target)
      ? receipt
      : undefined
  }
  const source = matched('source_review', sourceTarget)
  const app = matched('deployed_app', appTarget)
  return source && app && source.reviewerId !== app.reviewerId && source.sourceAuthorId === app.sourceAuthorId
    ? app
    : undefined
}

const checkHeadlines = {
  failed: ['Source review failed', 'Deployed app check failed', 'Source review and deployed app check failed'],
  stale: ['Source review is stale', 'Deployed app check is stale', 'Source review and deployed app check are stale'],
} as const

function checkHeadline(checks: FullVerificationStatus['checks'], state: keyof typeof checkHeadlines) {
  const [source, app, both] = checkHeadlines[state]
  if (checks.sourceReview !== state) return app
  return checks.deployedApp === state ? both : source
}

const fullHeadlines = {
  awaiting_full_transfer_return: 'Awaiting a return for this full transfer',
  unmatched: 'Source evidence does not match this return',
  verified_in_app: 'Independent verification incomplete',
}

function fullHeadline({ status, checks, sourceTarget }: FullVerificationStatus) {
  if (status === 'changes_required') return checkHeadline(checks, 'failed')
  if (status === 'stale') return checkHeadline(checks, 'stale')
  if (status === 'awaiting_verification') {
    if (!sourceTarget) return 'Candidate and merge commits are needed for source review'
    if (checks.sourceReview === 'pending' || checks.deployedApp === 'pending')
      return 'Awaiting independent verification'
    return 'Independent verification incomplete'
  }
  return fullHeadlines[status]
}

export function FullVerificationState({ status }: { status: FullVerificationStatus }) {
  const app = matchedAppObservation(status)
  const release = status.appTarget?.release
  return (
    <>
      <p role="status">{app ? 'Recorded checks match the current deployment' : fullHeadline(status)}</p>
      {app && (
        <p>
          App check observed <ObservationTime value={app.evidence.observedAt} />
        </p>
      )}
      <dl className="build-verification-checks">
        <div>
          <dt>Source review</dt>
          <dd>{fullCheckLabel[status.checks.sourceReview]}</dd>
        </div>
        <div>
          <dt>Deployed app check</dt>
          <dd>{fullCheckLabel[status.checks.deployedApp]}</dd>
        </div>
        {release && (
          <div>
            <dt>Current deployment</dt>
            <dd>
              {release.identity.environment} · {release.identity.deploymentId}
            </dd>
          </div>
        )}
      </dl>
      {release && (
        <details>
          <summary>Current deployment evidence</summary>
          <DeploymentFacts release={release} />
        </details>
      )}
      {!release && status.currentReturnId && <p className="muted">Current deployment evidence unavailable</p>}
    </>
  )
}

function recordedCheckScope(receipt: FullVerificationReceipt, status: FullVerificationStatus) {
  if (receipt.target.returnId !== status.currentReturnId) return 'Earlier return'
  if (receipt.kind === 'deployed_app' && receipt.target.release?.id !== status.appTarget?.release?.id)
    return 'Earlier deployment'
  return 'Current return'
}

export function FullVerificationHistory({
  status,
  showCurrent,
}: {
  status: FullVerificationStatus
  showCurrent: boolean
}) {
  if (!status.receipts.length) return null
  return (
    <section aria-label="Full-transfer verification records">
      <h4>Full-transfer verification records</h4>
      {status.receipts.toReversed().map((receipt) => (
        <details key={receipt.id} className="build-recorded-observations">
          <summary>
            {verificationKindLabel[receipt.kind]} · {matchLabel[receipt.matchAtRecord]} at recording
            {showCurrent && ` · ${recordedCheckScope(receipt, status)}`}
          </summary>
          <FullVerificationReceiptFacts receipt={receipt} />
        </details>
      ))}
    </section>
  )
}
