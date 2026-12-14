import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react'
import { ApiError } from '../../api/client.ts'
import {
  getExploreSession,
  getExploreTurnReceipt,
  parseExploreAction,
  parseExploreReviewAction,
  sendExploreAction,
  type ExploreAction,
  type ExploreFunding,
  type ExploreScope,
  type ExploreSession,
  type ExploreSessionView,
  type ExploreTurn,
  type ExploreVersion,
} from '../../api/managed-explore.ts'
import { SLOW_NOTE, useSlow } from '../../app/useSlow.ts'
import { CREATIVE_FLOW_RESEARCH_EXPLORE } from '../../app/native-resources.ts'
import { keepHeld, keepTabDrafts, readTabDrafts, type HeldAt } from '../../app/held-in-tab.ts'
import { DirectionOptions, type DirectionPreviewNavigation } from './DirectionOptions.tsx'
import { SourcedDirectionActions } from './SourcedDirectionActions.tsx'
import { ExploreFundingDetails, OpenBilling } from './ExploreFundingDetails.tsx'
import { PrototypeReview } from './PrototypeReview.tsx'
import { isCurrentChild, type NativeApprovalAccess } from './NativePrototypeApproval.tsx'
import { forgetSessionPreviewFeedback } from '../../app/preview-feedback-draft.ts'
import { restoreExploreIntent, useExploreAdmission } from './useExploreAdmission.ts'
import './managed-explore.css'

const active = (turn: ExploreTurn) => ['queued', 'running', 'retaining', 'outcome_unknown'].includes(turn.status)
const refused = (error: unknown) => error instanceof ApiError && [401, 403, 404].includes(error.status)
const denied = (error: unknown) => refused(error) || (error instanceof ApiError && error.code === 'unavailable')
const TURN_STATUS: Record<ExploreTurn['status'], string | null> = {
  queued: 'Queued',
  running: 'Checking whether Codex started.',
  retaining: 'Saving prototype',
  completed: null,
  failed: 'Failed',
  cancelled: 'Cancelled',
  outcome_unknown: 'Checking whether Codex started.',
}
function fundingFailure(turn: ExploreTurn): { text: string; billing: boolean } | null {
  if (turn.status !== 'failed' || !turn.error) return null
  // These reason codes are stored by the dispatch boundary, independent of the account report.
  switch (turn.error) {
    case 'funding_unavailable':
      return { text: 'Funding verification needed. Ask the account operator to check Explore funding.', billing: false }
    case 'billing_unavailable':
      return { text: 'Codex couldn’t verify billing.', billing: true }
    case 'credit_exhausted':
      return { text: 'Codex reported that API credits ran out.', billing: true }
    case 'budget_exceeded':
      return { text: 'The Explore funding limit was reached.', billing: false }
    default:
      return null
  }
}

function Turn({ turn, onBack }: { turn: ExploreTurn; onBack: () => void }) {
  const status =
    turn.status === 'retaining' && turn.kind === 'directions' ? 'Saving directions' : TURN_STATUS[turn.status]
  const failure = fundingFailure(turn)
  return (
    <li className="explore-turn">
      <p>
        <strong>You</strong>
        <span>{turn.instruction}</span>
      </p>
      {status && (
        <p className="explore-turn-status">
          <strong>{status}</strong>
          {turn.status === 'queued' && <span>Request saved. Waiting for Codex.</span>}
          {turn.error && <span>{failure?.text ?? turn.error}</span>}
        </p>
      )}
      {failure && (
        <div className="explore-turn-recovery">
          {failure.billing ? (
            <OpenBilling />
          ) : (
            <button type="button" className="text-button" onClick={onBack}>
              Back to Brief
            </button>
          )}
        </div>
      )}
      {turn.reply && (
        <p>
          <strong>Codex</strong>
          <span>{turn.reply}</span>
        </p>
      )}
    </li>
  )
}

interface Props {
  scope: ExploreScope
  account: string
  actorId: string
  mayKeepFeedback: () => boolean
  sessionId: string
  addressedVersionId?: string | undefined
  onAddressedVersion?: ((versionId: string) => void) | undefined
  visible: boolean
  contentOrigin: string
  call: ReactNode
  onBack: () => void
  onRoom: () => void
}

type SessionRead = { kind: 'authorized'; session: ExploreSessionView } | { kind: 'unavailable'; refused: boolean }

async function readSession(scope: ExploreScope, sessionId: string, signal: AbortSignal): Promise<SessionRead> {
  const result = await getExploreSession(scope, sessionId, signal).then(
    (session): SessionRead => ({ kind: 'authorized', session }),
    (error: unknown): SessionRead => {
      if (!denied(error)) throw error
      return { kind: 'unavailable', refused: refused(error) }
    },
  )
  // A canceled read may have received bytes just before a newer read revoked access.
  signal.throwIfAborted()
  return result
}

function canApproveNativeVersion(read: SessionRead | undefined, version: ExploreVersion, revision?: number) {
  if (read?.kind !== 'authorized' || !('origin' in read.session)) return false
  const { session } = read
  const exact = session.versions.find(({ id }) => id === version.id)
  if (
    !exact ||
    exact.parentVersionId === null ||
    exact.manifestSha256 !== version.manifestSha256 ||
    exact.entrySha256 !== version.entrySha256
  )
    return false
  // An identical retry is still eligible after the head or preview changes.
  return (
    revision === undefined ||
    (session.revision === revision &&
      isCurrentChild(session, exact) &&
      !session.approvals.some(({ versionId }) => versionId === exact.id))
  )
}

function useSession({ scope, account, actorId, sessionId, visible }: Props) {
  const { projectId } = scope
  const client = useQueryClient()
  const queryKey = ['explore-session', account, projectId, actorId, sessionId]
  const read = useQuery({
    queryKey,
    queryFn: ({ signal }) => readSession(scope, sessionId, signal),
    enabled: visible,
    retry: false,
    gcTime: 0,
    refetchInterval: ({ state }) => {
      if (state.data?.kind === 'unavailable') return false
      return state.data?.session.turns.some(active) ? 1800 : 15_000
    },
  })
  const authorizationLost = read.data?.kind === 'unavailable'
  const authorizationRefused = read.data?.kind === 'unavailable' && read.data.refused
  useEffect(() => {
    if (authorizationRefused) forgetSessionPreviewFeedback({ account, projectId, actorId, sessionId })
  }, [account, projectId, actorId, sessionId, authorizationRefused])
  const at: HeldAt = {
    account,
    part: 'managed-explore',
    project: JSON.stringify([scope.projectId, 'session', sessionId]),
  }
  const reviewAt = { ...at, project: JSON.stringify([scope.projectId, 'session-review', sessionId]) }
  const admission = useExploreAdmission(
    reviewAt,
    parseExploreReviewAction,
    async (key, action) => {
      try {
        return await sendExploreAction(scope, sessionId, action, key)
      } finally {
        await read.refetch()
      }
    },
    at,
  )
  const receipt = useHistoricalTurnReceipt(at, scope, sessionId, read.refetch)
  const canSaveFeedback = (version: ExploreVersion) => {
    const current = client.getQueryState<SessionRead>(queryKey)
    return (
      current?.status === 'success' &&
      current.data?.kind === 'authorized' &&
      current.data.session.versions.some(
        (item) =>
          item.id === version.id &&
          item.entrySha256 === version.entrySha256 &&
          item.manifestSha256 === version.manifestSha256,
      )
    )
  }
  const canApproveNative: NativeApprovalAccess['authorized'] = (version, revision) => {
    const current = client.getQueryState<SessionRead>(queryKey)
    return visible && current?.status === 'success' && canApproveNativeVersion(current.data, version, revision)
  }
  const session = read.data?.kind === 'authorized' ? read.data.session : undefined
  return { read, session, admission, at, receipt, canSaveFeedback, canApproveNative, authorizationLost }
}

function useHistoricalTurnReceipt(at: HeldAt, scope: ExploreScope, sessionId: string, refresh: () => Promise<unknown>) {
  const [held] = useState(() => {
    const intent = restoreExploreIntent(at, parseExploreAction)
    return intent?.args.type === 'turn' ? intent : null
  })
  const [status, setStatus] = useState<'idle' | 'checking' | 'unconfirmed' | 'saved'>('idle')
  const check = async () => {
    if (!held) return
    setStatus('checking')
    try {
      await getExploreTurnReceipt(scope, sessionId, held.key)
    } catch {
      setStatus('unconfirmed')
      return
    }
    if (restoreExploreIntent(at, parseExploreAction)?.key === held.key) keepHeld(at, null)
    setStatus('saved')
    void refresh()
  }
  return { held, status, check }
}

function HistoricalTurnNotice({ held, status, check }: ReturnType<typeof useHistoricalTurnReceipt>) {
  if (!held) return null
  if (status === 'saved')
    return (
      <p className="explore-read-note" role="status">
        Previous Explore request is saved.
      </p>
    )
  return (
    <div className="explore-read-note" role="status">
      {status === 'unconfirmed' ? 'Not confirmed.' : 'Check the previous Explore request.'}{' '}
      <button type="button" className="text-button" disabled={status === 'checking'} onClick={() => void check()}>
        Check previous request
      </button>
    </div>
  )
}

function ExploreHeader({
  visible,
  funding,
  neutralHeading,
  onRoom,
  onBack,
  call,
}: Pick<Props, 'visible' | 'onRoom' | 'onBack' | 'call'> & {
  funding: ExploreFunding | undefined
  neutralHeading: boolean
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!visible) return undefined
    const frame = requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [visible])
  return (
    <header className="managed-explore-head">
      <div>
        <h2 ref={heading} tabIndex={-1}>
          {neutralHeading ? 'Explore' : 'Explore with Codex'}
        </h2>
        {funding && <p className="explore-funding-label">{funding.label}</p>}
      </div>
      <div className="managed-explore-call">{call}</div>
      <div className="managed-explore-nav">
        <button type="button" className="pill explore-back-room" onClick={onRoom}>
          Room
        </button>
        <button type="button" className="pill" onClick={onBack}>
          Back to Brief
        </button>
      </div>
      {funding && (
        <details className="explore-funding-disclosure">
          <summary>Funding details</summary>
          <ExploreFundingDetails funding={funding} />
        </details>
      )}
    </header>
  )
}

function SessionReadError({
  authorizationLost,
  checking,
  onCheck,
}: {
  authorizationLost: boolean
  checking: boolean
  onCheck: () => void
}) {
  return (
    <p className="explore-read-note" role="status">
      <span>{authorizationLost ? 'This Explore session is unavailable.' : 'Checking Explore status.'}</span>{' '}
      <button type="button" className="text-button" onClick={onCheck} disabled={checking}>
        Check again
      </button>
    </p>
  )
}

function SessionNotice({ read, admission, authorizationLost }: ReturnType<typeof useSession>) {
  const slow = useSlow(read.isPending || admission.state.status === 'sending')
  if (read.isPending)
    return (
      <p className="explore-read-note" role="status">
        {slow ? SLOW_NOTE : 'Opening Explore…'}
      </p>
    )
  if (authorizationLost || read.isError)
    return (
      <SessionReadError
        authorizationLost={authorizationLost}
        checking={read.isFetching}
        onCheck={() => void read.refetch()}
      />
    )
  switch (admission.state.status) {
    case 'sending':
      return (
        <p className="explore-read-note" role="status">
          {slow ? SLOW_NOTE : 'Sending to Sophia…'}
        </p>
      )
    case 'unknown':
      return (
        <div className="explore-read-note" role="status">
          Checking the last request.{' '}
          <button type="button" className="text-button" onClick={() => void admission.retry()}>
            Retry same request
          </button>
        </div>
      )
    case 'rejected':
      return (
        <p className="explore-read-note" role="status">
          {admission.state.error.message}
        </p>
      )
    case 'done':
    case 'idle':
      break
  }
  return null
}

function RetainedWorkspace({
  props,
  state,
  session,
}: {
  props: Props
  state: ReturnType<typeof useSession>
  session: ExploreSessionView
}) {
  const { read, admission, at, receipt } = state
  const native = 'origin' in session
  const { refetch } = read
  const refreshSession = useCallback(() => void refetch(), [refetch])
  const canSend =
    !native && read.isSuccess && admission.state.status !== 'unknown' && admission.state.status !== 'sending'
  return (
    <>
      {!native && <HistoricalTurnNotice {...receipt} />}
      <ExploreWorkspace
        key={JSON.stringify([session.id, props.addressedVersionId])}
        {...props}
        session={session}
        at={at}
        canSend={canSend}
        canSaveFeedback={state.canSaveFeedback}
        refreshSession={refreshSession}
        nativeApproval={
          native
            ? { ready: read.isSuccess && props.visible, authorized: state.canApproveNative, refresh: read.refetch }
            : undefined
        }
        feedbackReadReady={read.isSuccess && read.fetchStatus === 'idle'}
        completed={receipt.status === 'saved' ? (receipt.held?.args ?? null) : null}
        onAction={(action) => {
          if (canSend && props.mayKeepFeedback() && action.type !== 'turn') void admission.submit(action)
        }}
      />
    </>
  )
}

export function ManagedExploreSession(props: Props) {
  const state = useSession(props)
  const { session } = state
  const native = session !== undefined && 'origin' in session
  const neutralHeading = native || (session === undefined && props.addressedVersionId !== undefined)
  const funding = session && 'funding' in session ? session.funding : undefined
  return (
    <aside className="managed-explore" aria-label="Explore workspace" hidden={!props.visible} data-typing-scope>
      <ExploreHeader {...props} funding={funding} neutralHeading={neutralHeading} />
      {(!native || state.read.isError) && <SessionNotice {...state} />}
      {session && <RetainedWorkspace props={props} state={state} session={session} />}
    </aside>
  )
}

interface WorkspaceProps {
  session: ExploreSessionView
  addressedVersionId?: string | undefined
  onAddressedVersion?: ((versionId: string) => void) | undefined
  scope: ExploreScope
  account: string
  actorId: string
  mayKeepFeedback: () => boolean
  at: HeldAt
  visible: boolean
  contentOrigin: string
  canSend: boolean
  feedbackReadReady: boolean
  canSaveFeedback: (version: ExploreVersion) => boolean
  refreshSession: () => void
  nativeApproval?: NativeApprovalAccess | undefined
  completed: ExploreAction | null
  onBack: () => void
  onAction: (action: ExploreAction) => void
}

type DiscussionProps = Pick<WorkspaceProps, 'canSend' | 'onAction'> & { session: ExploreSession }

function ExploreComposer({ at, completed }: Pick<WorkspaceProps, 'at' | 'completed'>) {
  const composerId = useId()
  const [draft, setDraft] = useState(() => {
    const kept = readTabDrafts(at)
    return typeof kept === 'string' ? kept : ''
  })
  const { account, project } = at
  useEffect(() => {
    if (completed?.type !== 'turn' || completed.body.kind !== 'text') return
    setDraft((current) => {
      if (current.trim() !== completed.body.instruction) return current
      keepTabDrafts({ account, project, part: 'managed-explore' }, null)
      return ''
    })
  }, [account, completed, project])
  return (
    <form className="explore-composer" onSubmit={(event) => event.preventDefault()}>
      <label htmlFor={composerId}>Message Codex</label>
      <div>
        <textarea
          id={composerId}
          rows={2}
          maxLength={2000}
          value={draft}
          onChange={(event) => {
            const text = event.target.value
            setDraft(text)
            keepTabDrafts(at, text || null)
          }}
        />
        <button className="pill primary" type="button" disabled>
          Send
        </button>
      </div>
    </form>
  )
}

function DirectionActions({ session, canSend, onAction, ...preview }: DiscussionProps & DirectionPreviewNavigation) {
  const chosen = session.directions.find(({ id }) => id === session.selectedDirectionId)
  const build = chosen && !session.versions.some(({ directionId }) => directionId === chosen.id)
  const expectedSessionRevision = session.revision
  return (
    <>
      {session.directions.length === 2 ? (
        <DirectionOptions
          directions={session.directions}
          versions={session.versions}
          selected={session.selectedDirectionId}
          {...preview}
          selection={{
            disabled: !canSend,
            onSelect: (direction) =>
              onAction({
                type: 'select',
                body: {
                  directionId: direction.id,
                  expectedDirectionRevision: direction.revision,
                  expectedSessionRevision,
                },
              }),
          }}
        />
      ) : (
        <button type="button" className="pill" disabled>
          Compare two directions
        </button>
      )}
      {build && (
        <button type="button" className="pill primary" disabled>
          Build this prototype
        </button>
      )}
    </>
  )
}

function VersionHistory({
  session,
  viewed,
  onOpen,
}: {
  session: Pick<ExploreSessionView, 'versions' | 'approvals'>
  viewed: string | undefined
  onOpen: (id: string) => void
}) {
  if (!session.versions.length) return null
  const latest = Math.max(...session.versions.map(({ number }) => number))
  return (
    <nav className="explore-versions" aria-label="Prototype version history">
      <h3>Versions</h3>
      {session.versions.map((item) => {
        const approved = session.approvals.some(
          ({ versionId, manifestSha256 }) => versionId === item.id && manifestSha256 === item.manifestSha256,
        )
        return (
          <button
            type="button"
            key={item.id}
            className="pill"
            aria-current={item.id === viewed || undefined}
            onClick={() => onOpen(item.id)}
          >
            {item.id === viewed ? 'Viewing' : 'Open'} v{item.number}
            {item.number === latest ? ' · Latest' : ''}
            {approved ? ' · Approved' : ''}
          </button>
        )
      })}
    </nav>
  )
}

function PaidWorkNotice() {
  return (
    <p>
      New provider work is unavailable. The session budget is best effort and a hard spending boundary is unverified.
    </p>
  )
}

function NoteDiscussion({
  session,
  onBack,
  ...props
}: DiscussionProps &
  DirectionPreviewNavigation &
  Pick<Props, 'onBack' | 'scope' | 'account' | 'actorId' | 'visible'> &
  Pick<WorkspaceProps, 'refreshSession'>) {
  return (
    <>
      <details className="explore-seed">
        <summary>Saved brief · revision {session.seed.revision}</summary>
        <blockquote>{session.seed.text}</blockquote>
      </details>
      <ol className="explore-turns" aria-label="Discussion with Codex">
        {session.turns.map((turn) => (
          <Turn key={turn.id} turn={turn} onBack={onBack} />
        ))}
      </ol>
      <PaidWorkNotice />
      {CREATIVE_FLOW_RESEARCH_EXPLORE ? (
        <SourcedDirectionActions {...props} session={session} />
      ) : (
        <DirectionActions {...props} session={session} />
      )}
    </>
  )
}

function WorkspaceDiscussion({
  atDiscussion,
  version,
  openVersion,
  ...props
}: WorkspaceProps & {
  atDiscussion: Ref<HTMLDivElement>
  version: ExploreVersion | undefined
  openVersion: (id: string) => void
}) {
  const { session, visible, addressedVersionId } = props
  const native = 'origin' in session
  const directionPreview: DirectionPreviewNavigation = {
    viewed: version?.id,
    onOpenVersion: (retained) => {
      if (visible && props.mayKeepFeedback() && props.canSaveFeedback(retained)) openVersion(retained.id)
    },
  }
  return (
    <section className="explore-discussion" aria-label={native ? 'Prototype versions' : 'Codex discussion'}>
      <div className="explore-discussion-scroll" ref={atDiscussion} tabIndex={-1}>
        {native ? (
          <p className="explore-seed">Accepted Brief · revision {session.brief.missionRevision}</p>
        ) : (
          <NoteDiscussion {...props} {...directionPreview} session={session} />
        )}
        {addressedVersionId !== undefined && !version && <p role="status">This prototype version is unavailable.</p>}
        <VersionHistory session={session} viewed={version?.id} onOpen={openVersion} />
        {native && session.directions.length > 0 && (
          <DirectionOptions
            directions={session.directions}
            versions={session.versions}
            selected={session.selectedDirectionId}
            {...directionPreview}
          />
        )}
      </div>
      {!native && <ExploreComposer {...props} />}
    </section>
  )
}

function ExploreWorkspace(props: WorkspaceProps) {
  const { session, visible, canSend, addressedVersionId, onAddressedVersion } = props
  const native = 'origin' in session
  const [viewed, setViewed] = useState<string | undefined>()
  const [previewOnPhone, setPreviewOnPhone] = useState(addressedVersionId !== undefined)
  const review = useRef<HTMLDivElement>(null)
  const discussion = useRef<HTMLDivElement>(null)
  const version = session.versions.find(({ id }) => id === (addressedVersionId ?? viewed))
  const openVersion = (id: string) => {
    if (addressedVersionId === undefined) setViewed(id)
    onAddressedVersion?.(id)
    setPreviewOnPhone(true)
    if (!onAddressedVersion) requestAnimationFrame(() => review.current?.focus({ preventScroll: true }))
  }
  const backToDiscussion = () => {
    setPreviewOnPhone(false)
    requestAnimationFrame(() => discussion.current?.focus({ preventScroll: true }))
  }
  return (
    <div
      className="explore-workspace"
      data-has-preview={!!version || undefined}
      data-phone-preview={(!!version && previewOnPhone) || undefined}
    >
      <WorkspaceDiscussion {...props} atDiscussion={discussion} version={version} openVersion={openVersion} />
      {version && (
        <div className="explore-review-scroll" ref={review} tabIndex={-1}>
          {visible && (
            <PrototypeReview
              {...props}
              key={version.id}
              session={session}
              version={version}
              focusHeading={addressedVersionId !== undefined}
              previewOnly={native}
              disabled={!canSend}
              revisionBusy
              onDiscussion={backToDiscussion}
              onOpenVersion={openVersion}
            />
          )}
        </div>
      )}
    </div>
  )
}
