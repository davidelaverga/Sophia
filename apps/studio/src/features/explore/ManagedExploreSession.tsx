import { useQuery } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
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
  type ExploreTurn,
} from '../../api/managed-explore.ts'
import { SLOW_NOTE, useSlow } from '../../app/useSlow.ts'
import { keepHeld, keepTabDrafts, readTabDrafts, type HeldAt } from '../../app/held-in-tab.ts'
import { DirectionOptions } from './DirectionOptions.tsx'
import { ExploreFundingDetails, OpenBilling } from './ExploreFundingDetails.tsx'
import { PrototypeReview } from './PrototypeReview.tsx'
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
  visible: boolean
  contentOrigin: string
  call: ReactNode
  onBack: () => void
  onRoom: () => void
}

function useSession({ scope, account, actorId, sessionId, visible }: Props) {
  const { projectId } = scope
  const read = useQuery({
    queryKey: ['explore-session', account, projectId, actorId, sessionId],
    queryFn: ({ signal }) => getExploreSession(scope, sessionId, signal),
    enabled: visible,
    retry: false,
    gcTime: 0,
    refetchInterval: ({ state }) => (denied(state.error) ? false : state.data?.turns.some(active) ? 1800 : 15_000),
  })
  const authorizationRefused = refused(read.error)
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
  return { read, admission, at, receipt, authorizationLost: denied(read.error) }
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
  onRoom,
  onBack,
  call,
}: Pick<Props, 'visible' | 'onRoom' | 'onBack' | 'call'> & { funding: ExploreFunding | undefined }) {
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
          Explore with Codex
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

function SessionReadError({ authorizationLost, onCheck }: { authorizationLost: boolean; onCheck: () => void }) {
  return (
    <p className="explore-read-note" role="status">
      {authorizationLost ? 'This Explore session is unavailable.' : 'Checking Explore status.'}{' '}
      {!authorizationLost && (
        <button type="button" className="text-button" onClick={onCheck}>
          Check again
        </button>
      )}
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
  if (read.isError)
    return <SessionReadError authorizationLost={authorizationLost} onCheck={() => void read.refetch()} />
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

export function ManagedExploreSession(props: Props) {
  const state = useSession(props)
  const { read, admission, at, receipt, authorizationLost } = state
  const session = authorizationLost ? undefined : read.data
  const canSend = read.isSuccess && admission.state.status !== 'unknown' && admission.state.status !== 'sending'
  return (
    <aside className="managed-explore" aria-label="Explore workspace" hidden={!props.visible} data-typing-scope>
      <ExploreHeader {...props} funding={session?.funding} />
      <SessionNotice {...state} />
      {session && <HistoricalTurnNotice {...receipt} />}
      {session && (
        <ExploreWorkspace
          {...props}
          session={session}
          at={at}
          canSend={canSend}
          feedbackReadReady={read.isSuccess && read.fetchStatus === 'idle'}
          completed={receipt.status === 'saved' ? (receipt.held?.args ?? null) : null}
          onAction={(action) => {
            if (action.type !== 'turn') void admission.submit(action)
          }}
        />
      )}
    </aside>
  )
}

interface WorkspaceProps {
  session: ExploreSession
  scope: ExploreScope
  account: string
  actorId: string
  mayKeepFeedback: () => boolean
  at: HeldAt
  visible: boolean
  contentOrigin: string
  canSend: boolean
  feedbackReadReady: boolean
  completed: ExploreAction | null
  onBack: () => void
  onAction: (action: ExploreAction) => void
}

type DiscussionProps = Pick<WorkspaceProps, 'session' | 'canSend' | 'onAction'>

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

function DirectionActions({ session, canSend, onAction }: DiscussionProps) {
  const chosen = session.directions.find(({ id }) => id === session.selectedDirectionId)
  const build = chosen && !session.versions.some(({ directionId }) => directionId === chosen.id)
  const expectedSessionRevision = session.revision
  return (
    <>
      {session.directions.length === 2 ? (
        <DirectionOptions
          directions={session.directions}
          selected={session.selectedDirectionId}
          disabled={!canSend}
          onSelect={(direction) =>
            onAction({
              type: 'select',
              body: {
                directionId: direction.id,
                expectedDirectionRevision: direction.revision,
                expectedSessionRevision,
              },
            })
          }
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
  session: ExploreSession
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

function ExploreWorkspace(props: WorkspaceProps) {
  const { session, visible, canSend } = props
  const [viewed, setViewed] = useState<string | null>(null)
  const [previewOnPhone, setPreviewOnPhone] = useState(false)
  const review = useRef<HTMLDivElement>(null)
  const discussion = useRef<HTMLDivElement>(null)
  const version = session.versions.find(({ id }) => id === viewed)
  const openVersion = (id: string) => {
    setViewed(id)
    setPreviewOnPhone(true)
    requestAnimationFrame(() => review.current?.focus({ preventScroll: true }))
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
      <section className="explore-discussion" aria-label="Codex discussion">
        <div className="explore-discussion-scroll" ref={discussion} tabIndex={-1}>
          <details className="explore-seed">
            <summary>Saved brief · revision {session.seed.revision}</summary>
            <blockquote>{session.seed.text}</blockquote>
          </details>
          <ol className="explore-turns" aria-label="Discussion with Codex">
            {session.turns.map((turn) => (
              <Turn key={turn.id} turn={turn} onBack={props.onBack} />
            ))}
          </ol>
          <PaidWorkNotice />
          <DirectionActions {...props} />
          <VersionHistory session={session} viewed={version?.id} onOpen={openVersion} />
        </div>
        <ExploreComposer {...props} />
      </section>
      {version && (
        <div className="explore-review-scroll" ref={review} tabIndex={-1}>
          {visible && (
            <PrototypeReview
              {...props}
              key={version.id}
              version={version}
              disabled={!canSend}
              revisionBusy
              onDiscussion={backToDiscussion}
            />
          )}
        </div>
      )}
    </div>
  )
}
