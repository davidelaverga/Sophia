import { CancelledError, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLayoutEffect, useRef, useState, type ChangeEvent, type ReactNode, type Ref } from 'react'
import { ApiError } from '../../api/client.ts'
import {
  fullVerificationUnavailable,
  getAvailableBuildReview,
  getFullBuildReview,
  gitShaPattern,
  mergeLinkMethods,
  parseSourceObservation,
  parseFullVerificationAction,
  parseVerificationAction,
  parseVerificationInput,
  sameFullVerificationTarget,
  sendBuildVerification,
  sendFullBuildVerification,
  verificationOutcomes,
  type BuildReviewScope,
  type FullBuildReviewScope,
  type FullVerificationAction,
  type FullVerificationReceipt,
  type FullVerificationTarget,
  type VerificationAction,
  type VerificationInput,
  type VerificationReview,
  type VerificationSave,
} from '../../api/explore-build-handoff.ts'
import type { Admission } from '../../api/useAdmission.ts'
import { Mark } from '../../app/Mark.tsx'
import { HomeLink } from '../../app/SignIn.tsx'
import { keepHeld, keepTabDrafts, readTabDrafts, type HeldAt } from '../../app/held-in-tab.ts'
import { useOnline } from '../personal/online.ts'
import { focusIfDropped } from '../personal/focus.ts'
import {
  FullVerificationReceiptFacts,
  FullVerificationTargetFacts,
  mergeMethodLabel,
  sourceMatchLabel,
  VerificationTarget,
  verificationKindLabel,
} from './BuildVerificationEvidence.tsx'
import {
  useVerificationDraft,
  verificationDraftTarget,
  type VerificationDraftMemory,
} from './build-verification-draft.ts'
import { useExploreAdmission } from './useExploreAdmission.ts'
import './build-review.css'

interface Props {
  scope: BuildReviewScope & { transferId?: string; conversationId?: string }
  account: string
  onSignOut: () => Promise<boolean>
  mayReview?: (() => boolean) | undefined
  draftMemory?: VerificationDraftMemory | undefined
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

function useBuildReview({ scope, account, mayReview, draftMemory }: Omit<Props, 'onSignOut'>) {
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
    queryFn: ({ signal }) => {
      if (mayReview?.() === false) throw new CancelledError({ revert: true })
      return getAvailableBuildReview(scope, signal)
    },
    refetchOnWindowFocus: !mayReview,
    refetchOnReconnect: !mayReview,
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
      const submitted = draftMemory?.draft.current
      try {
        const result = await sendBuildVerification(scope, input, key, pending.signal)
        if (draftMemory && submitted?.submission === JSON.stringify(input) && draftMemory.draft.current === submitted)
          draftMemory.draft.current = null
        setSaved(result)
        return result
      } finally {
        if (controller.current === pending) controller.current = null
        if (!pending.signal.aborted && mayReview?.() !== false) void read.refetch()
      }
    },
  )
  return {
    read,
    write: guardedReviewWrite(write, mayReview),
    saved,
    draftMemory,
    cancel: () => controller.current?.abort(),
  }
}
function guardedReviewWrite<A, R>(
  write: Admission<A, R>,
  mayReview: Props['mayReview'],
): Pick<Admission<A, R>, 'state' | 'submit' | 'retry'> {
  if (!mayReview) return write
  return {
    state: write.state,
    submit: async (args) => (mayReview() ? write.submit(args) : undefined),
    retry: async () => (mayReview() ? write.retry() : undefined),
  }
}

type ReviewState = ReturnType<typeof useBuildReview>

export function BuildReview({ scope, ...props }: Props) {
  if (scope.transferId) return <FullBuildReview scope={{ ...scope, transferId: scope.transferId }} {...props} />
  return <RenderBuildReview scope={scope} {...props} />
}

function RenderBuildReview({ onSignOut, ...props }: Props) {
  const review = useBuildReview(props)
  return (
    <ReviewPage onSignOut={onSignOut}>
      <ReviewContent {...review} />
    </ReviewPage>
  )
}

function ReviewPage({ onSignOut, children }: Pick<Props, 'onSignOut'> & { children: ReactNode }) {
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
      {!signingOut && children}
      <nav aria-label="Leave Build review">
        <HomeLink />
      </nav>
    </main>
  )
}

type FullReviewProps = Omit<Props, 'scope'> & { scope: FullBuildReviewScope }

const draftForTarget = (held: HeldAt, target: FullVerificationTarget): HeldAt => ({
  ...held,
  path: [target.transferSha256, target.release?.id ?? 'source-review'],
})

function useFullReviewRead(scope: FullBuildReviewScope, identity: string[], mayReview: Props['mayReview']) {
  const scopedReviewer = Boolean(scope.conversationId)
  const online = useOnline()
  const [credential, setCredential] = useState({ token: scope.token, generation: 0 })
  const currentCredential = credential.token === scope.token
  if (scopedReviewer && !currentCredential) setCredential({ token: scope.token, generation: credential.generation + 1 })
  const canCheck = !scopedReviewer || (online && currentCredential)
  const queryKey = ['explore-build-full-review', ...identity, credential.generation] as const
  const read = useQuery({
    queryKey,
    enabled: canCheck,
    refetchOnMount: scopedReviewer ? 'always' : true,
    refetchInterval: scopedReviewer ? 60_000 : false,
    queryFn: ({ signal }) => {
      if (mayReview?.() === false) throw new CancelledError({ revert: true })
      return getFullBuildReview(scope, signal)
    },
    refetchOnWindowFocus: !mayReview,
    refetchOnReconnect: !mayReview,
    retry: false,
    gcTime: 0,
  })
  return { read, queryKey, canCheck, scopedReviewer }
}

function useReviewAccessCheck(token: string, access: ReturnType<typeof useFullReviewRead>) {
  const client = useQueryClient()
  const pending = useRef<AbortController | null>(null)
  const [checking, setChecking] = useState(false)
  const { read, queryKey, canCheck } = access
  useLayoutEffect(() => () => pending.current?.abort(), [token, canCheck])

  const cancel = () => {
    if (!pending.current) return
    pending.current.abort()
    void client.cancelQueries({ queryKey, exact: true })
  }

  // Checking access is separate from sending. The result cannot settle an earlier POST or replace its key.
  const confirm = async <R,>(action: FullVerificationAction, send: () => Promise<R | undefined>) => {
    if (!canCheck || pending.current) return undefined
    const attempt = new AbortController()
    pending.current = attempt
    setChecking(true)
    try {
      const current = await read.refetch({ cancelRefetch: false })
      if (attempt.signal.aborted || !navigator.onLine || !current.isSuccess || current.isFetching) return undefined
      if (current.data.kind !== action.kind || !sameFullVerificationTarget(current.data.target, action.target))
        return undefined
      return send()
    } finally {
      pending.current = null
      setChecking(false)
    }
  }
  return { checking, confirm, cancel }
}

function useFullBuildReview({ account, scope, mayReview }: FullReviewProps) {
  const [saved, setSaved] = useState<FullVerificationReceipt | null>(null)
  const identity = [scope.projectId, scope.sessionId, scope.approvalId, scope.transferId, scope.returnId]
  if (scope.conversationId) identity.push(scope.conversationId)
  const access = useFullReviewRead(scope, [account, ...identity], mayReview)
  const { read, canCheck, scopedReviewer } = access
  const check = useReviewAccessCheck(scope.token, access)
  const held: HeldAt = { account, part: 'managed-explore', project: JSON.stringify(['full-build-review', ...identity]) }
  const controller = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => controller.current?.abort(), [scope.token, canCheck])
  const write = useExploreAdmission(held, parseFullVerificationAction, async (key, action) => {
    const pending = new AbortController()
    controller.current = pending
    try {
      const result = await sendFullBuildVerification(scope, action, key, pending.signal)
      const draftAt = draftForTarget(held, action.target)
      // Editing remains available while the held request awaits its acknowledgement.
      if (matchesReviewDraft(readFullReviewDraft(draftAt), action.body)) keepTabDrafts(draftAt, null)
      setSaved(result)
      return result
    } finally {
      if (controller.current === pending) controller.current = null
      if (!pending.signal.aborted && mayReview?.() !== false) void read.refetch()
    }
  })
  const clearLocalRetry = () => {
    keepHeld(held, null)
    write.reset()
  }
  const guarded = guardedReviewWrite(write, mayReview)
  return {
    held,
    read,
    canCheck,
    scopedReviewer,
    checking: check.checking,
    write: scopedReviewer ? checkedFullReviewWrite(guarded, check.confirm) : guarded,
    saved,
    clearLocalRetry,
    cancel: () => {
      check.cancel()
      controller.current?.abort()
    },
  }
}

type FullReviewWrite = ReturnType<typeof guardedReviewWrite<FullVerificationAction, FullVerificationReceipt>>

function checkedFullReviewWrite(write: FullReviewWrite, confirm: ReturnType<typeof useReviewAccessCheck>['confirm']) {
  return {
    state: write.state,
    submit: (action: FullVerificationAction) => confirm(action, () => write.submit(action)),
    retry: () =>
      write.state.status === 'unknown' ? confirm(write.state.args, write.retry) : Promise.resolve(undefined),
  }
}

function FullBuildReview(props: FullReviewProps) {
  const review = useFullBuildReview(props)
  return (
    <ReviewPage
      onSignOut={() => {
        review.cancel()
        return props.onSignOut()
      }}
    >
      <FullReviewContent {...review} />
    </ReviewPage>
  )
}

type FullReviewState = ReturnType<typeof useFullBuildReview>

function FullReviewContent(state: FullReviewState) {
  const { read, write } = state
  const failure = read.error
  const recheck = () => void read.refetch()
  const writeError = write.state.status === 'rejected' ? write.state.error : undefined
  if (!state.canCheck) return <p role="status">Reconnect to check full-transfer review access.</p>
  if (state.checking)
    return (
      <p role="status">
        Checking full-transfer review access…{' '}
        <button type="button" className="text-button" onClick={state.cancel}>
          Stop waiting
        </button>
      </p>
    )
  if (state.scopedReviewer && read.isFetching) return <p role="status">Checking full-transfer review access…</p>
  if (fullVerificationUnavailable(failure)) {
    return (
      <p role="status">
        {failure.status === 404
          ? 'Full-transfer review is unavailable on this server.'
          : 'Full-transfer review is temporarily unavailable.'}{' '}
        <button type="button" className="text-button" onClick={recheck}>
          Check again
        </button>
      </p>
    )
  }
  if (accessRefused(failure) || accessRefused(writeError))
    return <p role="status">This full-transfer return is unavailable to this account.</p>
  if (read.isPending) return <p role="status">Checking full-transfer review access…</p>
  if (read.isError) return <ReviewReadFailure refetch={recheck} />
  return <ActiveFullReview {...state} review={read.data} waiting={read.isFetching} />
}

function ActiveFullReview({
  held,
  write,
  saved,
  cancel,
  clearLocalRetry,
  review: { kind, target, revision },
  waiting,
}: Omit<FullReviewState, 'read' | 'canCheck' | 'scopedReviewer' | 'checking'> & {
  review: Awaited<ReturnType<typeof getFullBuildReview>>
  waiting: boolean
}) {
  const pending = heldFullReview(write)
  const sameTarget = pending?.kind === kind && sameFullVerificationTarget(pending.target, target)
  const currentReceipt = saved?.kind === kind && sameFullVerificationTarget(saved.target, target) ? saved : undefined
  const title = kind === 'source_review' ? 'Full-transfer source review' : 'Full-transfer deployed app check'
  return (
    <section className="build-review-content" aria-label={title}>
      <h2>{title}</h2>
      <FullVerificationTargetFacts target={target} />
      {currentReceipt && (
        <section aria-label="Saved full-transfer observation">
          <p role="status">Full-transfer verification saved</p>
          <FullVerificationReceiptFacts receipt={currentReceipt} />
        </section>
      )}
      <FullReviewForm
        key={JSON.stringify([target.transferSha256, target.release?.id])}
        draftAt={draftForTarget(held, target)}
        receipt={currentReceipt}
        pending={sameTarget ? pending.body : undefined}
        notice={
          <FullReviewNotice
            write={write}
            cancel={cancel}
            clearLocalRetry={clearLocalRetry}
            waiting={waiting}
            pending={pending}
            sameTarget={sameTarget}
          />
        }
        disabled={waiting || ['sending', 'unknown'].includes(write.state.status)}
        onSave={(body) => void write.submit({ kind, target, body: { ...body, expectedRevision: revision } })}
      />
    </section>
  )
}

function heldFullReview({ state }: FullReviewState['write']) {
  return state.status === 'unknown' ? state.args : undefined
}

function FullReviewNotice({
  write,
  cancel,
  clearLocalRetry,
  waiting,
  pending,
  sameTarget,
}: Pick<FullReviewState, 'write' | 'cancel' | 'clearLocalRetry'> & {
  waiting: boolean
  pending: FullVerificationAction | undefined
  sameTarget: boolean
}) {
  if (!pending) return <ReviewNotice write={write} cancel={cancel} disabled={waiting} />
  if (!sameTarget)
    return (
      <p role="status">
        Not confirmed. This save belongs to an earlier review target.{' '}
        <button type="button" className="text-button" disabled={waiting} onClick={clearLocalRetry}>
          Clear this local retry
        </button>
      </p>
    )
  const { outcome, evidenceId, evidenceSha256 } = pending.body
  const disposition = outcome.charAt(0).toUpperCase() + outcome.slice(1)
  return (
    <div>
      <p role="status">
        Earlier {disposition} save not confirmed. Retained evidence ID <code>{evidenceId}</code> · SHA-256 starts with{' '}
        <code>{evidenceSha256.slice(0, 12)}</code>
      </p>
      <button type="button" className="text-button" disabled={waiting} onClick={() => void write.retry()}>
        Retry earlier {disposition} save
      </button>
    </div>
  )
}

const blankReviewDraft = { outcome: '', evidenceId: '', evidenceSha256: '' }
type FullReviewDraft = typeof blankReviewDraft

function draftField(draft: unknown, name: keyof FullReviewDraft) {
  if (typeof draft !== 'object' || draft === null) return ''
  const value: unknown = Reflect.get(draft, name)
  return typeof value === 'string' ? value : ''
}

function readFullReviewDraft(at: HeldAt): FullReviewDraft {
  const draft = readTabDrafts(at)
  return {
    outcome: draftField(draft, 'outcome'),
    evidenceId: draftField(draft, 'evidenceId'),
    evidenceSha256: draftField(draft, 'evidenceSha256'),
  }
}

function reviewDraftValues(draft: FullReviewDraft): FullReviewDraft {
  return {
    outcome: draft.outcome,
    evidenceId: draft.evidenceId.trimEnd().toLowerCase(),
    evidenceSha256: draft.evidenceSha256.trimEnd().toLowerCase(),
  }
}

function matchesReviewDraft(draft: FullReviewDraft, submitted: FullReviewDraft) {
  const values = reviewDraftValues(draft)
  return (
    values.outcome === submitted.outcome &&
    values.evidenceId === submitted.evidenceId &&
    values.evidenceSha256 === submitted.evidenceSha256
  )
}

const evidenceIdPattern = '[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}'
const evidenceDigestPattern = '[0-9a-fA-F]{64}'
const validEvidenceId = new RegExp(`^${evidenceIdPattern}$`, 'u')
const validEvidenceDigest = new RegExp(`^${evidenceDigestPattern}$`, 'u')

type ReviewFieldEdit = {
  value: string
  onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void
}

function useFullReviewDraft(draftAt: HeldAt, receipt: FullVerificationReceipt | undefined) {
  const [draft, setDraft] = useState(() => readFullReviewDraft(draftAt))
  const appliedReceipt = useRef<string>(null)
  useLayoutEffect(() => {
    if (!receipt || receipt.id === appliedReceipt.current) return
    appliedReceipt.current = receipt.id
    const submitted = {
      outcome: receipt.outcome,
      evidenceId: receipt.evidence.id,
      evidenceSha256: receipt.evidence.sha256,
    }
    setDraft((latest) => (matchesReviewDraft(latest, submitted) ? blankReviewDraft : latest))
  }, [receipt])
  const edit = (name: keyof FullReviewDraft): ReviewFieldEdit => ({
    value: draft[name],
    onChange: (event) => {
      const next = { ...draft, [name]: event.currentTarget.value }
      setDraft(next)
      keepTabDrafts(draftAt, next)
    },
  })
  return { draft, edit }
}

function FullReviewForm({
  draftAt,
  receipt,
  pending,
  notice,
  disabled,
  onSave,
}: {
  draftAt: HeldAt
  receipt: FullVerificationReceipt | undefined
  pending: FullVerificationAction['body'] | undefined
  notice: ReactNode
  disabled: boolean
  onSave: (body: Omit<FullVerificationAction['body'], 'expectedRevision'>) => void
}) {
  const { draft, edit } = useFullReviewDraft(draftAt, receipt)
  const outcome = verificationOutcomes.find((choice) => choice === draft.outcome)
  const ready = Boolean(
    outcome && validEvidenceId.test(draft.evidenceId) && validEvidenceDigest.test(draft.evidenceSha256),
  )
  return (
    <form
      className="build-review-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (!disabled && ready && outcome) onSave({ ...reviewDraftValues(draft), outcome })
      }}
    >
      <h3>{pending && !matchesReviewDraft(draft, pending) ? 'Unsent draft' : 'Record verification'}</h3>
      <p>Use the ID and SHA-256 from the evidence retained for this observation.</p>
      <OutcomeField edit={edit('outcome')} />
      <MeasuredField
        name="evidenceId"
        label="Retained evidence ID"
        maxLength={36}
        pattern={evidenceIdPattern}
        edit={edit('evidenceId')}
      />
      <MeasuredField
        name="evidenceSha256"
        label="Retained evidence SHA-256"
        pattern={evidenceDigestPattern}
        edit={edit('evidenceSha256')}
      />
      <button type="submit" className="pill primary" disabled={disabled || !ready}>
        Save verification
      </button>
      {notice}
    </form>
  )
}

function ReviewContent({ read, write, saved, cancel, draftMemory }: ReviewState) {
  if (accessRefused(read.error) || (write.state.status === 'rejected' && accessRefused(write.state.error))) {
    return <p role="status">This Build return is unavailable to this account.</p>
  }
  if (read.isPending) return <p role="status">Checking review access…</p>
  const readFailure = read.isError && <ReviewReadFailure refetch={() => void read.refetch()} />
  if (!read.data) return readFailure
  const waitingForReview = read.isFetching || read.isError
  const { exactSourceEvidence, kind, target } = read.data
  const draftTarget = verificationDraftTarget(draftMemory, read.data)
  return (
    <section className="build-review-content" aria-label={verificationKindLabel[kind]}>
      <h2>{verificationKindLabel[kind]}</h2>
      <VerificationTarget target={target} exactSourceEvidence={exactSourceEvidence} />
      <ReviewCapability kind={kind} exactSourceEvidence={exactSourceEvidence} />
      {saved && <SavedVerification saved={saved} />}
      {readFailure}
      <VerificationForm
        key={JSON.stringify([saved?.receipt.id, draftTarget])}
        draftTarget={draftTarget}
        draftMemory={draftMemory}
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

function ReviewNotice({
  write,
  cancel,
  disabled,
}: {
  write: Pick<Admission<unknown, unknown>, 'state' | 'retry'>
  cancel: () => void
  disabled: boolean
}) {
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

function verificationAction(
  data: FormData,
  review: VerificationReview & { exactSourceEvidence: boolean },
): VerificationAction | 'verification' | 'source' {
  const verification = reviewFields(data, review)
  if (!verification) return 'verification'
  if (!review.exactSourceEvidence) return { kind: 'standard', body: verification }
  try {
    return { kind: 'source-evidence', body: { verification, sourceObservation: sourceFields(data) } }
  } catch {
    return 'source'
  }
}

function VerificationForm({
  draftTarget,
  draftMemory,
  review,
  disabled,
  refocus,
  onSave,
}: {
  draftTarget: string | undefined
  draftMemory: VerificationDraftMemory | undefined
  review: VerificationReview & { exactSourceEvidence: boolean }
  disabled: boolean
  refocus: boolean
  onSave: (input: VerificationAction) => void
}) {
  const [invalid, setInvalid] = useState<'verification' | 'source' | null>(null)
  const { form, ready, edit, submitting } = useVerificationDraft(draftMemory, draftTarget)
  const outcome = useRef<HTMLSelectElement>(null)
  useLayoutEffect(() => {
    if (refocus) focusIfDropped(outcome.current)
  }, [refocus])
  return (
    <form
      className="build-review-form"
      ref={form}
      onInput={(event) => edit(event.currentTarget)}
      onSubmit={(event) => {
        event.preventDefault()
        if (disabled) return
        const data = new FormData(event.currentTarget)
        const action = verificationAction(data, review)
        if (typeof action === 'string') {
          setInvalid(action)
          return
        }
        setInvalid(null)
        submitting(data, action)
        onSave(action)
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

function MeasuredField({
  name,
  label,
  maxLength = 64,
  pattern,
  edit,
}: {
  name: string
  label: string
  maxLength?: number
  pattern?: string
  edit?: ReviewFieldEdit
}) {
  return (
    <label>
      {label}
      <span className="field">
        <input
          name={name}
          maxLength={maxLength}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          pattern={pattern}
          required={pattern !== undefined}
          {...edit}
        />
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

function OutcomeField({ selectRef, edit }: { selectRef?: Ref<HTMLSelectElement>; edit?: ReviewFieldEdit }) {
  return (
    <label>
      Outcome
      <span className="field">
        <select ref={selectRef} name="outcome" defaultValue={edit ? undefined : ''} required {...edit}>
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
