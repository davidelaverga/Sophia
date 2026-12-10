import { useQuery } from '@tanstack/react-query'
import { useLayoutEffect, useRef, useState, type Ref } from 'react'
import { ApiError } from '../../api/client.ts'
import {
  getAvailableBuildReview,
  gitShaPattern,
  mergeLinkMethods,
  parseSourceObservation,
  parseVerificationAction,
  parseVerificationInput,
  sendBuildVerification,
  verificationOutcomes,
  type BuildReviewScope,
  type VerificationAction,
  type VerificationInput,
  type VerificationReview,
  type VerificationSave,
} from '../../api/explore-build-handoff.ts'
import { Mark } from '../../app/Mark.tsx'
import { HomeLink } from '../../app/SignIn.tsx'
import { focusIfDropped } from '../personal/focus.ts'
import {
  mergeMethodLabel,
  sourceMatchLabel,
  VerificationTarget,
  verificationKindLabel,
} from './BuildVerificationEvidence.tsx'
import { useExploreAdmission } from './useExploreAdmission.ts'
import './build-review.css'

interface Props {
  scope: BuildReviewScope
  account: string
  onSignOut: () => Promise<boolean>
}

const MAX_OBSERVATION_CHARACTERS = 2000
// HTML limits count UTF-16 units. Check the text itself in Unicode code points to match the API.
const MAX_OBSERVATION_UNITS = 2 * MAX_OBSERVATION_CHARACTERS

const accessRefused = (error: unknown) =>
  error instanceof ApiError && (error.status === 401 || error.status === 403 || error.status === 404)

function evidenceLink(value: string) {
  if (!value) return true
  if (value.length > 500 || !/^https:\/\/[A-Za-z0-9.-]+(?::[0-9]{1,5})?(?:\/[A-Za-z0-9._/%~:+-]*)?$/u.test(value))
    return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}

function formText(data: FormData, name: string): string {
  const value = data.get(name)
  return typeof value === 'string' ? value.trimEnd() : ''
}

function deploymentObservations(data: FormData, review: VerificationReview, outcome: VerificationInput['outcome']) {
  const mappingSourceSha = formText(data, 'mappingSourceSha').trim().toLowerCase() || undefined
  const observedDeployedSha = formText(data, 'observedDeployedSha').trim().toLowerCase() || undefined
  const observedDeploymentReference = formText(data, 'observedDeploymentReference').trim() || undefined
  if (
    [mappingSourceSha, observedDeployedSha].some((sha) => sha && !gitShaPattern.test(sha)) ||
    !evidenceLink(observedDeploymentReference ?? '')
  )
    return null
  if (
    outcome === 'passed' &&
    (mappingSourceSha !== review.target.mergeSha ||
      observedDeployedSha !== review.target.deployedSha ||
      observedDeploymentReference !== review.target.deploymentReference)
  )
    return null
  return { mappingSourceSha, observedDeployedSha, observedDeploymentReference }
}

function reviewFields(data: FormData, review: VerificationReview): VerificationInput | null {
  const scenario = formText(data, 'scenario')
  const expected = formText(data, 'expected')
  const observed = formText(data, 'observed')
  const result = formText(data, 'outcome')
  const outcome = verificationOutcomes.find((option) => option === result)
  const evidenceReference = formText(data, 'evidenceReference').trim() || undefined
  if (
    !outcome ||
    [scenario, expected, observed].some(
      (text) => !text.trim() || Array.from(text).length > MAX_OBSERVATION_CHARACTERS,
    ) ||
    !evidenceLink(evidenceReference ?? '')
  ) {
    return null
  }
  const deployment = review.kind === 'deployed_app' ? deploymentObservations(data, review, outcome) : {}
  if (deployment === null) return null
  return parseVerificationInput({
    ...deployment,
    expectedRevision: review.revision,
    returnId: review.target.returnId,
    kind: review.kind,
    outcome,
    scenario,
    expected,
    observed,
    evidenceReference,
  })
}

function sourceFields(data: FormData) {
  const measured = (name: string) => formText(data, name).trim().toLowerCase() || undefined
  const observedExportManifestSha256 = measured('observedExportManifestSha256')
  const reviewedCandidateSha = measured('reviewedCandidateSha')
  const reviewedMergeSha = measured('reviewedMergeSha')
  const method = measured('mergeMethod')
  const id = measured('retainedEvidenceId')
  const sha256 = measured('retainedEvidenceSha256')
  const mergeLink = reviewedMergeSha || method ? { reviewedMergeSha, method } : undefined
  const retainedEvidence = id || sha256 ? { id, sha256 } : undefined
  if (!observedExportManifestSha256 && !reviewedCandidateSha && !mergeLink && !retainedEvidence) return undefined
  return parseSourceObservation({ observedExportManifestSha256, reviewedCandidateSha, mergeLink, retainedEvidence })
}

function useBuildReview({ scope, account }: Pick<Props, 'scope' | 'account'>) {
  // Keep the most recent receipt visible while the reviewer records a fresh observation.
  const [saved, setSaved] = useState<VerificationSave | null>(null)
  const read = useQuery({
    queryKey: [
      'explore-build-verification',
      account,
      scope.projectId,
      scope.sessionId,
      scope.approvalId,
      scope.returnId,
    ],
    queryFn: ({ signal }) => getAvailableBuildReview(scope, signal),
    retry: false,
    gcTime: 0,
  })
  const controller = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => controller.current?.abort(), [scope.token])
  const write = useExploreAdmission(
    {
      account,
      part: 'managed-explore',
      project: JSON.stringify(['build-review', scope.projectId, scope.sessionId, scope.approvalId, scope.returnId]),
    },
    parseVerificationAction,
    async (key, input) => {
      const pending = new AbortController()
      controller.current = pending
      try {
        const result = await sendBuildVerification(scope, input, key, pending.signal)
        setSaved(result)
        return result
      } finally {
        if (controller.current === pending) controller.current = null
        if (!pending.signal.aborted) void read.refetch()
      }
    },
  )
  return { read, write, saved, cancel: () => controller.current?.abort() }
}
type ReviewState = ReturnType<typeof useBuildReview>

export function BuildReview({ scope, account, onSignOut }: Props) {
  const review = useBuildReview({ scope, account })
  const [signingOut, setSigningOut] = useState(false)
  const [signOutFailed, setSignOutFailed] = useState(false)
  const signOut = async () => {
    setSigningOut(true)
    if (!(await onSignOut())) {
      setSigningOut(false)
      setSignOutFailed(true)
    }
  }
  return (
    <main className="build-review" data-content>
      <header className="build-review-header">
        <div className="build-review-brand">
          <Mark />
          <span>Sophia</span>
        </div>
        <button type="button" className="text-button" disabled={signingOut} onClick={() => void signOut()}>
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </header>
      {signOutFailed && <p role="status">Sign-out did not finish. Try again.</p>}
      <h1>Build review</h1>
      {!signingOut && <ReviewContent {...review} />}
      <nav aria-label="Leave Build review">
        <HomeLink />
      </nav>
    </main>
  )
}

function ReviewContent({ read, write, saved, cancel }: ReviewState) {
  if (accessRefused(read.error) || (write.state.status === 'rejected' && accessRefused(write.state.error))) {
    return <p role="status">This Build return is unavailable to this account.</p>
  }
  if (read.isPending) return <p role="status">Checking review access…</p>
  const readFailure = read.isError && <ReviewReadFailure refetch={() => void read.refetch()} />
  if (!read.data) return readFailure
  const waitingForReview = read.isFetching || read.isError
  const { exactSourceEvidence, kind, target } = read.data
  return (
    <section className="build-review-content" aria-label={verificationKindLabel[kind]}>
      <h2>{verificationKindLabel[kind]}</h2>
      <VerificationTarget target={target} exactSourceEvidence={exactSourceEvidence} />
      <ReviewCapability kind={kind} exactSourceEvidence={exactSourceEvidence} />
      {saved && <SavedVerification saved={saved} />}
      {readFailure}
      <VerificationForm
        key={saved?.receipt.id}
        review={read.data}
        disabled={waitingForReview || write.state.status === 'sending' || write.state.status === 'unknown'}
        refocus={saved !== null}
        onSave={(input) => void write.submit(input)}
      />
      <ReviewNotice write={write} cancel={cancel} disabled={waitingForReview} />
    </section>
  )
}

function ReviewReadFailure({ refetch }: { refetch: () => void }) {
  return (
    <p role="status">
      The Build review could not be loaded.{' '}
      <button type="button" className="text-button" onClick={refetch}>
        Check again
      </button>
    </p>
  )
}

function ReviewCapability({
  kind,
  exactSourceEvidence,
}: Pick<VerificationReview, 'kind'> & { exactSourceEvidence: boolean }) {
  if (kind !== 'source_review' || exactSourceEvidence) return null
  return <p>Exact source evidence is unavailable on this server. You can still record your review.</p>
}

function SavedVerification({ saved }: { saved: VerificationSave }) {
  if (!saved.exactSourceEvidence) return <p role="status">Verification saved · {saved.receipt.outcome}</p>
  return (
    <div role="status">
      <p>Source review saved</p>
      <p>Reviewer disposition · {saved.receipt.outcome}</p>
      <p>
        Source match at recording ·{' '}
        {saved.sourceEvidence
          ? sourceMatchLabel[saved.sourceEvidence.matchAtRecord]
          : 'No structured evidence recorded'}
      </p>
    </div>
  )
}

function ReviewNotice({ write, cancel, disabled }: Pick<ReviewState, 'write' | 'cancel'> & { disabled: boolean }) {
  if (write.state.status === 'sending') {
    return (
      <p role="status">
        Saving verification…{' '}
        <button type="button" className="text-button" onClick={cancel}>
          Stop waiting
        </button>
      </p>
    )
  }
  if (write.state.status === 'unknown') {
    return (
      <p role="status">
        Sophia hasn’t confirmed the save.{' '}
        <button type="button" className="text-button" disabled={disabled} onClick={() => void write.retry()}>
          Retry same request
        </button>
      </p>
    )
  }
  if (write.state.status === 'rejected') {
    return (
      <p role="status">
        {write.state.error.status === 409
          ? 'The Build return changed or this evidence already exists. Check the current return before saving again.'
          : 'The verification could not be saved. Check your observations and try again.'}
      </p>
    )
  }
  return null
}

function VerificationForm({
  review,
  disabled,
  refocus,
  onSave,
}: {
  review: VerificationReview & { exactSourceEvidence: boolean }
  disabled: boolean
  refocus: boolean
  onSave: (input: VerificationAction) => void
}) {
  const [invalid, setInvalid] = useState<'verification' | 'source' | null>(null)
  const [ready, setReady] = useState(false)
  const outcome = useRef<HTMLSelectElement>(null)
  useLayoutEffect(() => {
    if (refocus) focusIfDropped(outcome.current)
  }, [refocus])
  return (
    <form
      className="build-review-form"
      onInput={(event) => setReady(event.currentTarget.checkValidity())}
      onSubmit={(event) => {
        event.preventDefault()
        if (disabled) return
        const data = new FormData(event.currentTarget)
        const verification = reviewFields(data, review)
        if (!verification) {
          setInvalid('verification')
          return
        }
        setInvalid(null)
        if (!review.exactSourceEvidence) {
          onSave({ kind: 'standard', body: verification })
          return
        }
        try {
          const sourceObservation = sourceFields(data)
          onSave({ kind: 'source-evidence', body: { verification, sourceObservation } })
        } catch {
          setInvalid('source')
        }
      }}
    >
      <h3>Record verification</h3>
      <OutcomeField selectRef={outcome} />
      <ObservationFields />
      {review.exactSourceEvidence && (
        <SourceFields compareMerge={review.target.candidateSha !== review.target.mergeSha} />
      )}
      {review.kind === 'deployed_app' && <DeploymentFields />}
      <EvidenceUrl supplementary={review.exactSourceEvidence} />
      {invalid && <InvalidObservation issue={invalid} kind={review.kind} />}
      <button type="submit" className="pill primary" disabled={disabled || !ready}>
        Save verification
      </button>
    </form>
  )
}

function EvidenceUrl({ supplementary }: { supplementary: boolean }) {
  return (
    <label>
      {supplementary ? 'Supplementary evidence URL (optional)' : 'Evidence URL (optional)'}
      <span className="field">
        <input name="evidenceReference" type="url" maxLength={500} />
      </span>
    </label>
  )
}

function InvalidObservation({ issue, kind }: { issue: 'source' | 'verification'; kind: VerificationReview['kind'] }) {
  if (issue === 'source')
    return (
      <p role="status">
        Use full Git commit hashes and 64-character SHA-256 digests. Enter both fields for a merge relationship or
        retained evidence, or leave the pair blank. Use a UUID for the retained evidence ID.
      </p>
    )
  return (
    <p role="status">
      {kind === 'deployed_app' && 'To pass, the measured deployment identities must match the return. '}
      Keep each observation within 2,000 characters. If adding evidence, use an HTTPS URL without credentials, a query
      or a fragment.
    </p>
  )
}

function MeasuredField({ name, label, maxLength = 64 }: { name: string; label: string; maxLength?: number }) {
  return (
    <label>
      {label}
      <span className="field">
        <input name={name} maxLength={maxLength} autoComplete="off" autoCapitalize="none" spellCheck={false} />
      </span>
    </label>
  )
}

function SourceFields({ compareMerge }: { compareMerge: boolean }) {
  return (
    <fieldset className="build-review-measurements">
      <legend>Independent source observations</legend>
      <p>
        Enter values from your checkout and use the evidence reference supplied by the operator. Leave unavailable
        observations blank.
      </p>
      <MeasuredField name="observedExportManifestSha256" label="Observed export manifest SHA-256" />
      <MeasuredField name="reviewedCandidateSha" label="Reviewed candidate commit" />
      {compareMerge && <p>The reported candidate and merge differ. A match requires their reviewed relationship.</p>}
      <MeasuredField name="reviewedMergeSha" label="Reviewed merge commit" />
      <label>
        Reviewed merge relationship
        <span className="field">
          <select name="mergeMethod" defaultValue="">
            <option value="">Choose if observed</option>
            {mergeLinkMethods.map((method) => (
              <option key={method} value={method}>
                {mergeMethodLabel[method]}
              </option>
            ))}
          </select>
        </span>
      </label>
      <MeasuredField name="retainedEvidenceId" label="Retained evidence ID" maxLength={36} />
      <MeasuredField name="retainedEvidenceSha256" label="Retained evidence SHA-256" />
    </fieldset>
  )
}

function DeploymentFields() {
  return (
    <fieldset className="build-review-measurements">
      <legend>Measured deployment identities</legend>
      <p>All three are required for a passing check.</p>
      <label>
        Mapped source commit
        <span className="field">
          <input name="mappingSourceSha" maxLength={64} />
        </span>
      </label>
      <label>
        Observed deployed commit
        <span className="field">
          <input name="observedDeployedSha" maxLength={64} />
        </span>
      </label>
      <label>
        Observed deployment URL
        <span className="field">
          <input name="observedDeploymentReference" type="url" maxLength={500} />
        </span>
      </label>
    </fieldset>
  )
}

function OutcomeField({ selectRef }: { selectRef: Ref<HTMLSelectElement> }) {
  return (
    <label>
      Outcome
      <span className="field">
        <select ref={selectRef} name="outcome" defaultValue="" required>
          <option value="" disabled>
            Choose an outcome
          </option>
          {verificationOutcomes.map((outcome) => (
            <option key={outcome} value={outcome}>
              {outcome[0]?.toUpperCase()}
              {outcome.slice(1)}
            </option>
          ))}
        </select>
      </span>
    </label>
  )
}

function ObservationFields() {
  return (
    <>
      <label>
        Role and scenario
        <span className="field">
          <input name="scenario" maxLength={MAX_OBSERVATION_UNITS} required />
        </span>
      </label>
      <label>
        Expected behavior
        <span className="field">
          <textarea name="expected" maxLength={MAX_OBSERVATION_UNITS} rows={3} required />
        </span>
      </label>
      <label>
        Observed behavior
        <span className="field">
          <textarea name="observed" maxLength={MAX_OBSERVATION_UNITS} rows={3} required />
        </span>
      </label>
    </>
  )
}
