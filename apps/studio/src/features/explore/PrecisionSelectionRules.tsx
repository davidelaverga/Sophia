import type { ManagedExplorePrecisionQuestionPreflight, ManagedExplorePrecisionSelection } from '@sophia/contracts'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { ApiError } from '../../api/client.ts'
import { readExplorePrecisionQuestion, type ExploreScope } from '../../api/managed-explore.ts'
import type { CheckDisplayedPreview } from './preview-frame-proof.ts'

interface Props {
  scope: ExploreScope
  actorId: string
  sessionId: string
  selection: ManagedExplorePrecisionSelection
  selectionRevision: string
  viewId: string
  check: CheckDisplayedPreview
  showingBase: boolean
  ready: boolean
  mayUse: () => boolean
  reopen: () => void
}

type Receipt = ManagedExplorePrecisionQuestionPreflight
type Failure = 'stale' | 'unavailable' | 'unreachable'
type Readback = { status: 'idle' | 'reading' | Failure } | { status: 'held'; receipt: Receipt }

const failureMessage = {
  stale: 'Check the exact B2 preview or select the label again before checking its rules.',
  unavailable: 'Selection rules are unavailable for this B2.',
  unreachable: 'Selection rules are temporarily unavailable. Check again to retry.',
}

function failedRead(error: unknown): Failure {
  if (error instanceof ApiError) {
    if (error.status === 409) return 'stale'
    if ([401, 403, 404].includes(error.status)) return 'unavailable'
  }
  return 'unreachable'
}

function useRulesRead(
  { scope, sessionId, actorId, selection, selectionRevision, viewId, check, showingBase, ready, mayUse }: Props,
  displayed: () => boolean,
) {
  const [read, setRead] = useState<Readback>({ status: 'idle' })
  const pending = useRef<AbortController | null>(null)
  const canKeep = ready && mayUse()
  const canRead = canKeep && showingBase
  const allowed = useRef(canRead)
  useLayoutEffect(() => {
    allowed.current = canRead
    if (!canRead) pending.current?.abort()
    if (!canKeep) setRead({ status: 'idle' })
    else if (!canRead) setRead((current) => (current.status === 'reading' ? { status: 'idle' } : current))
  }, [canRead, canKeep])
  useLayoutEffect(() => () => pending.current?.abort(), [])

  const mayRead = () => allowed.current && mayUse() && displayed()
  const showRules = async () => {
    if (!mayRead() || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    const current = () => !controller.signal.aborted && mayRead()
    const finish = (result: Readback) => {
      if (current()) setRead(result)
    }
    setRead({ status: 'reading' })
    try {
      if (!(await check())) {
        finish({ status: 'stale' })
        return
      }
      if (!current()) return
      const receipt = await readExplorePrecisionQuestion(
        scope,
        sessionId,
        actorId,
        { base: selection.base, viewId, selectionRevision },
        controller.signal,
      )
      if (current()) {
        const stillDisplayed = await check()
        finish(stillDisplayed ? { status: 'held', receipt } : { status: 'stale' })
      }
    } catch (error: unknown) {
      finish({ status: failedRead(error) })
    } finally {
      if (pending.current === controller) {
        pending.current = null
        if (!controller.signal.aborted && !displayed()) setRead({ status: 'idle' })
      }
    }
  }
  return { read, canKeep, canRead, showRules }
}

const resourceMessage: Record<Receipt['reason'], string> = {
  viewer_private_runtime_unqualified: 'The prototype’s resource still needs approval for private replies.',
  resource_not_found: 'The prototype’s resource is unavailable.',
  resource_needs_connection: 'The prototype’s resource needs a connection.',
  resource_revoked: 'Access to the prototype’s resource was revoked.',
}

function HeldSelectionRules({ receipt }: { receipt: Receipt }) {
  const { behavior, base, view } = receipt.context
  return (
    <>
      <p role="status">Private question held. {resourceMessage[receipt.reason]}</p>
      <h5>Behavior to preserve</h5>
      <ul className="precision-rules">
        {behavior.rules.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
      <details className="precision-source">
        <summary>B2 rule source</summary>
        <dl>
          <dt>Component</dt>
          <dd>
            <code>{base.componentId}</code>
          </dd>
          <dt>Behavior source</dt>
          <dd>
            <code>{behavior.sourceId}</code>
          </dd>
          <dt>Behavior SHA-256</dt>
          <dd>
            <code>{behavior.sha256}</code>
          </dd>
          <dt>Served view</dt>
          <dd>
            <code>{view.id}</code>
          </dd>
        </dl>
      </details>
    </>
  )
}

function SelectionReadStatus({ read, label }: { read: Readback; label: string }) {
  if (read.status === 'idle') return null
  if (read.status === 'reading') return <p role="status">Checking B2 selection and rules…</p>
  if (read.status !== 'held') return <p role="status">{failureMessage[read.status]}</p>
  return (
    <>
      <p>Explanation label · {label}</p>
      <HeldSelectionRules receipt={read.receipt} />
    </>
  )
}

export function PrecisionSelectionRules(props: Props) {
  const id = useId()
  const panel = useRef<HTMLElement>(null)
  // The phone's versions list may hide this panel while the B2 route stays mounted.
  const { read, canKeep, canRead, showRules } = useRulesRead(props, () => !!panel.current?.getClientRects().length)
  if (!canKeep || (!canRead && read.status === 'idle')) return null
  return (
    <section ref={panel} className="precision-panel precision-selection-rules" aria-labelledby={id}>
      <h4 id={id}>Selection rules · B2</h4>
      {canRead && (
        <button
          type="button"
          className="pill"
          aria-disabled={read.status === 'reading' || undefined}
          onClick={read.status === 'stale' ? props.reopen : () => void showRules()}
        >
          {read.status === 'stale' ? 'Reopen B2 preview' : 'Check selection and rules'}
        </button>
      )}
      <SelectionReadStatus read={read} label={props.selection.before.text} />
    </section>
  )
}
