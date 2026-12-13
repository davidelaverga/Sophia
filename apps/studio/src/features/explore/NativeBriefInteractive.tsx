import { useContext, useId, useRef, useState } from 'react'
import type { MissionFrame } from '@sophia/contracts'
import type { InteractiveQuote } from '../../api/native-interactive.ts'
import { ApiError } from '../../api/client.ts'
import { accountOf } from '../../app/auth-callback.ts'
import { devIdentities, type Identity } from '../../app/dev-identity.ts'
import { InPlace } from '../../app/in-place.ts'
import { routePath } from '../../app/route.ts'
import { SLOW_NOTE, useSlow } from '../../app/useSlow.ts'
import { linkHash, TASK } from '../resources/link.ts'
import {
  FINCH_TOOL_DIGEST,
  interactiveQuoteKey,
  matchesViewedBrief,
  type AdmittedInteractive,
} from './native-interactive-intent.ts'
import { useInteractiveReceipt, useNativeInteractive, type InteractiveReceiptScope } from './useNativeInteractive.ts'
import { NativeFinchComparison } from './NativeFinchComparison.tsx'
import { finchComparisonKey, readFinchComparisonBinding } from './native-finch-comparison.ts'
import './native-brief-design.css'

export const NATIVE_INTERACTIVE =
  import.meta.env.VITE_SOPHIA_NATIVE_INTERACTIVE === '1' &&
  import.meta.env.VITE_SOPHIA_MANAGED_EXPLORE === '1' &&
  Boolean(import.meta.env.VITE_SOPHIA_PREVIEW_ORIGIN)

const comparisonBinding = import.meta.env.DEV
  ? readFinchComparisonBinding(import.meta.env.VITE_SOPHIA_LOCAL_FINCH_COMPARISON)
  : null

interface Props {
  projectId: string
  identity: Identity
  actorId: string
  brief: MissionFrame | null
  visible: boolean
  mayAct: () => boolean
}

export function NativeBriefInteractive({ projectId, identity, actorId, brief, visible, mayAct }: Props) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const body = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const active = open && visible
  const scope = { projectId, actorId, account: accountOf(identity), token: identity.token }
  const state = useNativeInteractive({
    ...scope,
    at: { account: scope.account, part: 'native-static-design', project: JSON.stringify([projectId, actorId]) },
    viewer: identity.name,
    brief,
    active,
    mayAct,
  })
  const label = disclosureLabel(state)
  const receipts = state.current ? [state.current, ...state.history] : state.history
  if (!label && receipts.length === 0) return null
  return (
    <section className="native-brief-design" aria-label="Interactive prototype">
      <LocalFinchComparison {...{ projectId, identity, actorId, brief, visible, mayAct }} />
      {label && (
        <button
          ref={opener}
          type="button"
          className="pill"
          aria-expanded={active}
          aria-controls={active ? id : undefined}
          onClick={() => setOpen(!open)}
        >
          {label}
        </button>
      )}
      {label && active && (
        <div id={id} ref={body} className="native-design-body" tabIndex={-1}>
          <InteractiveRequest
            {...{ state, brief }}
            onAdvance={() => body.current?.focus({ preventScroll: true })}
            onBack={() => {
              setOpen(false)
              opener.current?.focus({ preventScroll: true })
            }}
          />
        </div>
      )}
      {visible && receipts.map((intent) => <ReceiptStatus key={intent.admitted.id} {...{ intent, scope, mayAct }} />)}
    </section>
  )
}

function LocalFinchComparison({ projectId, identity, actorId, brief, visible, mayAct }: Props) {
  if (!visible || !comparisonBinding) return null
  const comparison = finchComparisonKey(comparisonBinding, {
    dev: import.meta.env.DEV,
    hostname: window.location.hostname,
    account: accountOf(identity),
    actorId,
    projectId,
    brief,
    current: mayAct(),
    fixtureIdentity: devIdentities.some(
      (candidate) => candidate.name === identity.name && candidate.token === identity.token,
    ),
  })
  return comparison ? <NativeFinchComparison key={comparison} mayAct={mayAct} /> : null
}

type RequestState = ReturnType<typeof useNativeInteractive>

function disclosureLabel({ pending, current, forFinch, notice }: RequestState): string | null {
  if (pending) return 'Prototype request'
  if (current) return null
  if (forFinch) return 'Prototype from Brief'
  return notice ? 'Prototype request' : null
}

const START_NOTICE = {
  changed: 'The accepted Brief or resource terms changed. Review a fresh quote before starting.',
  'stale-replay': 'The original request didn’t start a run. Review fresh terms before starting.',
  refused: 'Sophia refused the request. Check project access and the Brief’s sources.',
}

function InteractiveRequest({
  state,
  brief,
  onAdvance,
  onBack,
}: {
  state: RequestState
  brief: MissionFrame | null
  onAdvance: () => void
  onBack: () => void
}) {
  const { pending, sending, notice } = state
  const slow = useSlow(sending)
  if (state.blocked)
    return <p role="alert">This tab can’t keep the original prototype request. Starting work is held.</p>
  if (sending) return <p role="status">{slow ? SLOW_NOTE : 'Sending the prototype request…'}</p>
  if (pending)
    return (
      <HeldStart
        quote={pending.quote}
        canResend={brief !== null}
        onResend={() => {
          onAdvance()
          state.recover()
        }}
        onBack={onBack}
      />
    )
  if (state.forFinch) return <RequestTerms {...{ state, brief, onAdvance }} />
  return notice && <p role="alert">{START_NOTICE[notice]}</p>
}

function HeldStart({
  quote: { brief, resource },
  canResend,
  onResend,
  onBack,
}: {
  quote: InteractiveQuote
  canResend: boolean
  onResend: () => void
  onBack: () => void
}) {
  return (
    <>
      <p role="status">
        Not confirmed. Prototype request from Brief {brief.missionRevision}. Resending can start the original Finch B1
        run if it hasn’t started. The agreed maximum stays {resource.currency} {resource.capUsd}, paid by{' '}
        {resource.payerLabel}.
      </p>
      <button type="button" className="pill" disabled={!canResend} onClick={onResend}>
        Resend original start
      </button>
      <button type="button" className="text-button" onClick={onBack}>
        Back to Brief
      </button>
    </>
  )
}

interface ReceiptProps {
  intent: AdmittedInteractive
  scope: InteractiveReceiptScope
  mayAct: () => boolean
}

function ReceiptStatus({ intent, scope, mayAct }: ReceiptProps) {
  const receipt = useInteractiveReceipt(scope, intent)
  const revision = intent.quote.brief.missionRevision
  const slow = useSlow(receipt.isFetching)
  if (receipt.isFetching)
    return <p role="status">{slow ? SLOW_NOTE : `Checking the Finch B1 task from Brief ${String(revision)}…`}</p>
  if (receipt.isSuccess)
    return <TaskLink projectId={scope.projectId} taskId={receipt.data.taskId} revision={revision} mayAct={mayAct} />
  return (
    <>
      <p role="status">The Finch B1 task from Brief {revision} is unavailable.</p>
      <button type="button" className="text-button" onClick={() => void receipt.refetch()}>
        Check Brief {revision} receipt
      </button>
    </>
  )
}

function RequestTerms({
  state,
  brief,
  onAdvance,
}: {
  state: RequestState
  brief: MissionFrame | null
  onAdvance: () => void
}) {
  const { terms, notice } = state
  const slow = useSlow(terms.isFetching)
  const view = termsView(terms, brief, slow)
  return (
    <>
      {notice && <p role="alert">{START_NOTICE[notice]}</p>}
      {typeof view !== 'string' ? (
        <ConfirmQuote key={interactiveQuoteKey(view)} quote={view} onConfirm={state.confirm} onAdvance={onAdvance} />
      ) : (
        <>
          <p role="status">{view}</p>
          {brief && (
            <button
              type="button"
              className="text-button"
              disabled={terms.isFetching}
              onClick={() => void terms.refetch()}
            >
              Check prototype terms
            </button>
          )}
        </>
      )}
    </>
  )
}

function termsView(terms: RequestState['terms'], brief: MissionFrame | null, slow: boolean): string | InteractiveQuote {
  if (!brief) return 'Open the current accepted Brief to check prototype terms.'
  if (terms.isFetching || terms.isPending) return slow ? SLOW_NOTE : 'Checking prototype terms…'
  const { error, data: quote } = terms
  if (error instanceof ApiError && (error.status === 401 || error.status === 403))
    return 'You don’t have access to check prototype terms.'
  if (error) return 'The interactive prototype service couldn’t be reached or checked.'
  if (quote.state !== 'ready') return 'Sophia is offering no prototype terms for this Brief.'
  if (!matchesViewedBrief(brief, quote))
    return 'The quote belongs to a different Brief. Review the current Brief and check again.'
  if (quote.resource.toolDigest !== FINCH_TOOL_DIGEST) return 'The quoted resource isn’t qualified for Finch B1.'
  return quote
}

function ConfirmQuote({
  quote,
  onConfirm,
  onAdvance,
}: {
  quote: InteractiveQuote
  onConfirm: (key: string) => void
  onAdvance: () => void
}) {
  const [confirmed, setConfirmed] = useState(false)
  const { brief, resource } = quote
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (!confirmed) return
        setConfirmed(false)
        onAdvance()
        onConfirm(interactiveQuoteKey(quote))
      }}
    >
      <p className="native-design-brief">
        <strong>Finch B1</strong> · Accepted Brief {brief.missionRevision}
      </p>
      <dl className="native-design-meta">
        <div>
          <dt>Resource</dt>
          <dd>{resource.label}</dd>
        </div>
        <div>
          <dt>Payer</dt>
          <dd>{resource.payerLabel}</dd>
        </div>
        <div>
          <dt>Maximum for this run</dt>
          <dd>
            {resource.currency} {resource.capUsd}
          </dd>
        </div>
      </dl>
      <label className="native-design-confirm">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        Use these terms for one run
      </label>
      <button type="submit" className="pill primary" disabled={!confirmed}>
        Start interactive prototype
      </button>
    </form>
  )
}

function TaskLink({
  projectId,
  taskId,
  revision,
  mayAct,
}: {
  projectId: string
  taskId: string
  revision: number
  mayAct: () => boolean
}) {
  const href = `${routePath({ projectId, view: 'work' })}${linkHash(taskId, TASK)}`
  const follow = useContext(InPlace)?.(new URL(href, window.location.origin).href)
  return (
    <a
      className="text-button"
      href={href}
      onClick={(event) => {
        if (!mayAct()) {
          event.preventDefault()
          return
        }
        if (
          !follow ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey
        )
          return
        event.preventDefault()
        follow()
      }}
    >
      Finch B1 task · Brief {revision}
    </a>
  )
}
