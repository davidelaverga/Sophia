import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  getExploreHandoff,
  mintExplorePreview,
  mintFixedExplorePreview,
  type ExploreAction,
  type ExploreApproval,
  type ExploreScope,
  type ExploreSessionView,
  type ExploreVersion,
} from '../../api/managed-explore.ts'
import { draftsKey } from '../../app/held-in-tab.ts'
import { PrototypePreview, type DisplayedExploreView } from './PrototypePreview.tsx'
import { ManagedPreviewFeedback } from './ManagedPreviewFeedback.tsx'
import { forgetVersionPreviewFeedback, previewFeedbackAt } from '../../app/preview-feedback-draft.ts'
import type { CheckDisplayedPreview } from './preview-frame-proof.ts'
import { BuildHandoff } from './BuildHandoff.tsx'
import type { NativeInteractiveRevisionContext } from './NativeInteractiveRevision.tsx'
import { NATIVE_INTERACTIVE_REVISION, revisionHeldAt } from './useNativeInteractiveRevision.ts'
import { ApprovalForm } from './ApprovalForm.tsx'
import { NativePrototypeApproval, type NativeApprovalAccess } from './NativePrototypeApproval.tsx'
import { NativePrecisionReview, RetainedPrecisionComparison } from './NativePrecisionReview.tsx'
import { FIXED_PREVIEW_MODE } from './preview-address.ts'

interface Props {
  version: ExploreVersion
  session: ExploreSessionView
  previewOnly?: boolean
  nativeApproval?: NativeApprovalAccess | undefined
  focusHeading?: boolean
  scope: ExploreScope
  account: string
  actorId: string
  contentOrigin: string
  disabled: boolean
  revisionBusy: boolean
  feedbackReadReady: boolean
  canSaveFeedback: (version: ExploreVersion) => boolean
  mayKeepFeedback: () => boolean
  onAction: (action: ExploreAction) => void
  onDiscussion: () => void
  onOpenVersion: (id: string) => void
  refreshSession: () => void
}

function ReviewList({ name, items }: { name: string; items: readonly string[] }) {
  if (!items.length) return null
  return (
    <section className="prototype-facts">
      <h4>{name}</h4>
      <ul>
        {items.map((item, i) => (
          <li key={`${String(i)}-${item}`}>{item}</li>
        ))}
      </ul>
    </section>
  )
}

interface HandoffProps {
  scope: ExploreScope
  account: string
  sessionId: string
  approval: ExploreApproval
  version: ExploreVersion
  native: boolean
}

function Handoff({ scope, account, sessionId, approval, version, native }: HandoffProps) {
  const read = useQuery({
    queryKey: ['explore-handoff', account, scope.projectId, sessionId, approval.id],
    queryFn: ({ signal }) => getExploreHandoff(scope, sessionId, approval, version, signal),
    retry: false,
    gcTime: 0,
  })
  if (read.isPending) return <p role="status">Opening the Build handoff…</p>
  if (read.isError)
    return (
      <p role="status">
        The Build handoff is unavailable.{' '}
        <button type="button" className="text-button" onClick={() => void read.refetch()}>
          Check again
        </button>
      </p>
    )
  return <HandoffContents {...{ scope, account, sessionId, approval, version, native }} handoff={read.data} />
}

function HandoffContents({
  scope,
  account,
  sessionId,
  approval,
  version,
  native,
  handoff,
}: HandoffProps & { handoff: Awaited<ReturnType<typeof getExploreHandoff>> }) {
  return (
    <section className="prototype-handoff" aria-label="Build handoff">
      <h3>{native ? `Build handoff · v${String(version.number)}` : 'Build handoff'}</h3>
      <p>
        {native
          ? 'Manual Build access is separate from design approval.'
          : 'Use your signed-in Codex subscription for Build.'}
      </p>
      {native && <h4>Accepted Brief</h4>}
      <blockquote>{handoff.seedText}</blockquote>
      <details>
        <summary>Approved version manifest digest</summary>
        <code>{handoff.manifestSha256}</code>
      </details>
      <details>
        <summary>Retained source file</summary>
        {handoff.files.map((file) => (
          <p key={file.path}>
            {file.path} · {file.byteCount.toLocaleString()} bytes
            <br /> <code>{file.sha256}</code>
          </p>
        ))}
      </details>
      <ReviewList name="Acceptance criteria" items={handoff.acceptanceCriteria} />
      <ReviewList name="Simulated behavior to replace" items={handoff.mockReplacements} />
      <ReviewList name="Open issues" items={handoff.limitations} />
      <BuildHandoff
        scope={{ ...scope, sessionId, approvalId: approval.id }}
        account={account}
        approved={handoff}
        versionNumber={version.number}
        native={native}
      />
    </section>
  )
}

function useApprovePrototype(checkPreview: CheckDisplayedPreview | undefined, onAction: Props['onAction']) {
  const [checking, setChecking] = useState(false)
  const checkingRef = useRef(false)
  const approve = async (action: ExploreAction) => {
    if (!checkPreview || checkingRef.current) return
    checkingRef.current = true
    setChecking(true)
    const confirmed = await checkPreview()
    checkingRef.current = false
    setChecking(false)
    if (confirmed) onAction(action)
  }
  return { checking, approve }
}

function ApproveForm({
  version,
  session,
  disabled,
  onAction,
  checkPreview,
}: Pick<Props, 'version' | 'session' | 'disabled' | 'onAction'> & { checkPreview: CheckDisplayedPreview | undefined }) {
  const { checking, approve } = useApprovePrototype(checkPreview, onAction)
  return (
    <ApprovalForm
      version={version}
      disabled={disabled || !checkPreview}
      busy={checking}
      onApprove={(acceptanceCriteria) =>
        void approve({
          type: 'approve',
          body: {
            prototypeVersionId: version.id,
            expectedManifestDigest: version.manifestSha256,
            expectedSessionRevision: session.revision,
            acceptanceCriteria,
          },
        })
      }
    />
  )
}

function Approved({
  approval,
  scope,
  account,
  session,
  version,
  previewOnly = false,
}: Pick<Props, 'scope' | 'account' | 'session' | 'version' | 'previewOnly'> & { approval: ExploreApproval }) {
  const [showHandoff, setShowHandoff] = useState(false)
  return (
    <>
      <ReviewList name="Approved criteria" items={approval.acceptanceCriteria} />
      <button
        type="button"
        className="pill primary"
        aria-expanded={showHandoff}
        onClick={() => setShowHandoff((shown) => !shown)}
      >
        {showHandoff ? 'Close Build handoff' : 'Open in Build'}
      </button>
      {showHandoff && (
        <Handoff
          scope={scope}
          account={account}
          sessionId={session.id}
          approval={approval}
          version={version}
          native={previewOnly}
        />
      )}
    </>
  )
}

interface FeedbackProps {
  proof: DisplayedExploreView | null
  offered: boolean
  onReopen: () => void
  mayUsePermit: () => boolean
}

const isNativeRoot = (version: ExploreVersion) => version.number === 1 && version.parentVersionId === null

function isNativeFeedbackVersion(version: ExploreVersion, parent: ExploreVersion | undefined) {
  return (
    isNativeRoot(version) ||
    (version.number === 2 && parent !== undefined && isNativeRoot(parent) && version.directionId === parent.directionId)
  )
}

function nativeRevisionProps(
  props: Props & FeedbackProps,
  at: NativeInteractiveRevisionContext['at'],
  scope: NativeInteractiveRevisionContext['scope'],
  mayAct: () => boolean,
): NativeInteractiveRevisionContext | undefined {
  const { session, version, proof, refreshSession, onOpenVersion } = props
  if (!NATIVE_INTERACTIVE_REVISION || !('origin' in session) || !isNativeRoot(version)) return undefined
  return {
    at,
    scope,
    version,
    proof,
    mayAct,
    rootRunId: session.runId,
    rootBrief: session.brief,
    child: session.versions.find(
      (item) => item.number === 2 && item.parentVersionId === version.id && item.directionId === version.directionId,
    ),
    refresh: refreshSession,
    openVersion: onOpenVersion,
  }
}

function PrototypeFeedback(props: Props & FeedbackProps) {
  const { version, scope, session, account, actorId } = props
  const { id: sessionId } = session
  const { projectId } = scope
  const at = useMemo(
    () => previewFeedbackAt({ account, projectId, actorId, sessionId }, version),
    [account, projectId, actorId, sessionId, version],
  )
  const mayKeep = () => props.mayUsePermit() && props.mayKeepFeedback()
  const revisionAt = useMemo(() => revisionHeldAt(at), [at])
  const scopeOfFeedback = {
    ...scope,
    actorId,
    sessionId,
    versionId: version.id,
    entrySha256: version.entrySha256,
    manifestSha256: version.manifestSha256,
  }
  const authorized = () => mayKeep() && props.canSaveFeedback(version)
  const requestChange = (words: string) => {
    const instruction = words.trim()
    if (props.revisionBusy || props.disabled || !instruction) return
    props.onAction({
      type: 'turn',
      body: {
        kind: 'revision',
        instruction,
        expectedSessionRevision: session.revision,
        directionId: version.directionId,
        parentVersionId: version.id,
      },
    })
  }
  return (
    <ManagedPreviewFeedback
      key={draftsKey(at)}
      at={at}
      scope={scopeOfFeedback}
      revision={nativeRevisionProps(props, revisionAt, scopeOfFeedback, authorized)}
      number={version.number}
      proof={props.proof}
      offered={props.offered}
      readReady={props.feedbackReadReady}
      mayKeep={mayKeep}
      authorized={authorized}
      revisionDisabled={props.disabled || props.revisionBusy}
      requestChange={props.previewOnly ? undefined : requestChange}
      onReopen={props.onReopen}
    />
  )
}

function usePrototypeFrame({
  version,
  scope: { projectId, token },
  session: { id: sessionId },
  account,
  actorId,
}: Props) {
  const mintPreview =
    import.meta.env.VITE_SOPHIA_MANAGED_EXPLORE_PREVIEW_TRANSPORT === FIXED_PREVIEW_MODE
      ? mintFixedExplorePreview
      : mintExplorePreview
  const mint = useCallback(
    (signal: AbortSignal) => mintPreview({ projectId, token }, sessionId, version, signal),
    [mintPreview, projectId, token, sessionId, version],
  )
  const [confirmed, setConfirmed] = useState<{ mint: typeof mint; proof: DisplayedExploreView } | null>(null)
  const [feedbackOffered, offerFeedback] = useState<{ mint: typeof mint } | null>(null)
  const [attempt, reopen] = useState(0)
  const [refused, setRefused] = useState(false)
  const allowed = useRef(true)
  const onPermitAccess = useCallback(
    (access: boolean) => {
      allowed.current = access
      if (!access) forgetVersionPreviewFeedback(previewFeedbackAt({ account, projectId, actorId, sessionId }, version))
      setRefused(!access)
    },
    [account, projectId, actorId, sessionId, version],
  )
  const onFrame = useCallback(
    (proof: DisplayedExploreView | null) => {
      setConfirmed(proof ? { mint, proof } : null)
      if (proof?.viewId) offerFeedback({ mint })
    },
    [mint],
  )
  const proof = confirmed?.mint === mint ? confirmed.proof : null
  const reopenVersion = () => {
    setConfirmed(null)
    reopen((current) => current + 1)
  }
  return {
    proof,
    offered: feedbackOffered?.mint === mint,
    attempt,
    mint,
    onFrame,
    onPermitAccess,
    refused,
    reopenVersion,
    mayUsePermit: () => allowed.current,
  }
}

function PrototypeHeading({ number, focus }: { number: number; focus: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!focus) return undefined
    const frame = requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [focus])
  return (
    <h3 ref={heading} tabIndex={-1}>
      Prototype <span>v{number}</span>
    </h3>
  )
}

function PrototypeApproval({
  approval,
  frame,
  ...props
}: Props & { approval: ExploreApproval | undefined; frame: ReturnType<typeof usePrototypeFrame> }) {
  if (!props.previewOnly) {
    return approval ? (
      <Approved {...props} approval={approval} />
    ) : (
      <ApproveForm {...props} checkPreview={frame.proof?.check} />
    )
  }
  return (
    <>
      {props.nativeApproval && !frame.refused && props.version.parentVersionId !== null && (
        <NativePrototypeApproval
          key={JSON.stringify([props.version.manifestSha256, props.version.entrySha256])}
          {...props}
          access={props.nativeApproval}
          approval={approval}
          proof={frame.proof}
          reopen={frame.reopenVersion}
          mayUsePermit={frame.mayUsePermit}
          mayUseWorkspace={props.mayKeepFeedback}
        />
      )}
      {approval && <Approved {...props} approval={approval} />}
    </>
  )
}

function RetainedReview({
  frame,
  approval,
  parent,
  ...props
}: Props & {
  frame: ReturnType<typeof usePrototypeFrame>
  approval: ExploreApproval | undefined
  parent: ExploreVersion | undefined
}) {
  const { version, previewOnly = false } = props
  const showFeedback = !frame.refused && (!previewOnly || (frame.offered && isNativeFeedbackVersion(version, parent)))
  return (
    <div className="managed-prototype-review">
      {previewOnly && version.number === 3 && parent && (
        <RetainedPrecisionComparison {...props} parent={parent} approved={approval !== undefined} />
      )}
      <p>{version.changeSummary}</p>
      {parent && <p className="muted">Revised from v{parent.number}</p>}
      <ReviewList name="Simulated behavior to replace" items={version.mockReplacements} />
      {showFeedback && (
        <PrototypeFeedback
          {...props}
          proof={frame.proof}
          offered={frame.offered}
          onReopen={frame.reopenVersion}
          mayUsePermit={frame.mayUsePermit}
        />
      )}
      <PrototypeApproval {...props} approval={approval} frame={frame} />
    </div>
  )
}

export function PrototypeReview(props: Props) {
  const { version, session, contentOrigin, onDiscussion, previewOnly = false } = props
  const frame = usePrototypeFrame(props)
  const approval = session.approvals.find(
    ({ versionId, manifestSha256 }) => versionId === version.id && manifestSha256 === version.manifestSha256,
  )
  const parent = session.versions.find(({ id }) => id === version.parentVersionId)
  const preview = (
    <PrototypePreview
      key={frame.attempt}
      version={version}
      mint={frame.mint}
      contentOrigin={contentOrigin}
      onFrame={frame.onFrame}
      onPermitAccess={frame.onPermitAccess}
    />
  )
  const review = <RetainedReview {...props} frame={frame} approval={approval} parent={parent} />
  return (
    <section className="managed-prototype" aria-label={`Prototype version ${String(version.number)}`}>
      <header className="managed-prototype-head">
        <div>
          <button type="button" className="text-button explore-phone-back" onClick={onDiscussion}>
            {previewOnly ? 'Back to versions' : 'Back to discussion'}
          </button>
          <PrototypeHeading number={version.number} focus={props.focusHeading ?? false} />
        </div>
        {approval && <span className="explore-selected">Approved · v{version.number}</span>}
      </header>
      {previewOnly && version.number === 2 && parent && props.nativeApproval ? (
        <NativePrecisionReview
          {...props}
          key={JSON.stringify([props.account, props.actorId, session.id, version.id, version.manifestSha256])}
          ready={props.nativeApproval.ready}
          proof={frame.proof}
          reopenPreview={frame.reopenVersion}
          refused={frame.refused}
          mayUsePreview={frame.mayUsePermit}
          mayUseWorkspace={props.mayKeepFeedback}
          review={review}
        >
          {preview}
        </NativePrecisionReview>
      ) : (
        <>
          {preview}
          {review}
        </>
      )}
    </section>
  )
}
