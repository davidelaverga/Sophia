import type {
  SourceEvidenceReceipt,
  SourceMatch,
  VerificationChecks,
  VerificationKind,
  VerificationReview,
  mergeLinkMethods,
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
