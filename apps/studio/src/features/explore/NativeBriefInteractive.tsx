import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useContext, useId, useRef, useState } from 'react'
import type { MissionFrame } from '@sophia/contracts'
import type { InteractiveQuote } from '../../api/native-interactive.ts'
import { ApiError } from '../../api/client.ts'
import { accountOf } from '../../app/auth-callback.ts'
import { usePilot } from '../../app/creative-flow-pilot.ts'
import { devIdentities, type Identity } from '../../app/dev-identity.ts'
import { InPlace } from '../../app/in-place.ts'
import { routePath } from '../../app/route.ts'
import { SLOW_NOTE, useSlow } from '../../app/useSlow.ts'
import { linkHash, TASK } from '../resources/link.ts'
import { useProjectResearchHandoff } from '../studio/project-go.tsx'
import { checkB1Release, readB1Research, sourcedB1Lease, withinSourcedB1Lease } from './sourced-b1-input.ts'
import { SOURCED_B1 } from './sourced-b1-mode.ts'
import {
  FINCH_TOOL_DIGEST,
  interactiveQuoteKey,
  matchesViewedBrief,
  type AdmittedInteractive,
} from './native-interactive-intent.ts'
import { useInteractiveReceipt, useNativeInteractive, type InteractiveReceiptScope } from './useNativeInteractive.ts'
import { NativeFinchComparison } from './NativeFinchComparison.tsx'
import {
  finchComparisonKey,
  localFinchComparisonServices,
  readFinchComparisonBinding,
  signedFinchComparisonAccount,
} from './native-finch-comparison.ts'
import './native-brief-design.css'

export { NATIVE_INTERACTIVE } from './sourced-b1-mode.ts'

const comparisonBinding =
  import.meta.env.DEV ||
  (import.meta.env.VITE_SOPHIA_LOCAL_CREATIVE_FLOW === 'finch-v1' &&
    localFinchComparisonServices(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_API_URL))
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

export function NativeBriefInteractive(props: Props) {
  const mountKey = usePilot()?.prototypeIntent?.mountKey
  return <PrototypeDisclosure key={mountKey} {...props} />
}

function usePrototypeDisclosure({ actorId, projectId, brief, mayAct }: Props) {
  const [disclosed, setDisclosed] = useState<boolean | null>(null)
  const memory = usePilot()?.prototypeIntent
  const address = brief
    ? JSON.stringify([actorId, projectId, brief.revision, brief.decisionId, brief.sourceId, brief.sha256])
    : undefined
  const restored = disclosed === null && address !== undefined && memory?.brief === address
  const open = disclosed ?? restored
  const setOpen = (next: boolean) => {
    setDisclosed(next)
    if (mayAct()) memory?.keep({ brief: next ? address : undefined })
  }
  return { open, setOpen, restored }
}

function PrototypeDisclosure(props: Props) {
  const { projectId, identity, actorId, brief, visible, mayAct } = props
  const { open, setOpen, restored } = usePrototypeDisclosure(props)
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
            {...{ state, brief, scope, restored }}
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
  if (
    import.meta.env.DEV &&
    !devIdentities.some((candidate) => candidate.name === identity.name && candidate.token === identity.token)
  )
    return null
  const comparison = finchComparisonKey(comparisonBinding, {
    hostname: window.location.hostname,
    account: import.meta.env.DEV ? accountOf(identity) : signedFinchComparisonAccount(identity),
    actorId,
    projectId,
    brief,
    current: mayAct(),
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
  'research-unavailable': 'The exact Research and citations couldn’t be confirmed for these terms.',
}

function InteractiveRequest({
  state,
  brief,
  scope,
  restored,
  onAdvance,
  onBack,
}: {
  state: RequestState
  brief: MissionFrame | null
  scope: InteractiveReceiptScope
  restored: boolean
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
        sourced={pending.sourcedInput !== undefined}
        notice={notice}
        canResend={brief !== null}
        onResend={() => {
          onAdvance()
          state.recover()
        }}
        onBack={onBack}
      />
    )
  if (state.forFinch) return <RequestTerms {...{ state, brief, scope, restored, onAdvance }} />
  return notice && <p role="alert">{START_NOTICE[notice]}</p>
}

function HeldStart({
  quote: { brief, resource },
  sourced,
  notice,
  canResend,
  onResend,
  onBack,
}: {
  quote: InteractiveQuote
  sourced: boolean
  notice: RequestState['notice']
  canResend: boolean
  onResend: () => void
  onBack: () => void
}) {
  return (
    <>
      <p role="status">
        Not confirmed. Prototype request from Brief {brief.missionRevision}. Resending can start the original Finch B1
        run if it hasn’t started. The agreed maximum stays {resource.currency} {resource.capUsd}, paid by{' '}
        {resource.payerLabel}.{sourced && ' Resending keeps the original Research version and citations.'}
      </p>
      {notice && <p role="alert">{START_NOTICE[notice]}</p>}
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
  scope,
  restored,
  onAdvance,
}: {
  state: RequestState
  brief: MissionFrame | null
  scope: InteractiveReceiptScope
  restored: boolean
  onAdvance: () => void
}) {
  const { terms, notice } = state
  const slow = useSlow(terms.isFetching)
  const view = termsView(terms, brief, slow)
  const quote = typeof view === 'string' ? null : view
  const preparation = useSourcedPreparation(scope)
  const research = useSourcedQuote(scope, quote, !restored, preparation)
  return (
    <>
      {notice && <p role="alert">{START_NOTICE[notice]}</p>}
      {typeof view !== 'string' ? (
        <ConfirmQuote
          key={JSON.stringify([interactiveQuoteKey(view), preparation.address])}
          quote={view}
          research={research}
          onConfirm={state.confirm}
          onAdvance={onAdvance}
        />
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
  research,
  onConfirm,
  onAdvance,
}: {
  quote: InteractiveQuote
  research: ReturnType<typeof useSourcedQuote>
  onConfirm: RequestState['confirm']
  onAdvance: () => void
}) {
  const [confirmed, setConfirmed] = useState(false)
  const { brief, resource } = quote
  const ready = confirmed && (!research.selection || research.eligible)
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (!ready) return
        setConfirmed(false)
        onAdvance()
        onConfirm(interactiveQuoteKey(quote), research.selection ?? undefined)
      }}
    >
      <QuoteSummary brief={brief} resource={resource} />
      <SourcedQuoteNotice
        research={research}
        onClear={() => {
          setConfirmed(false)
          research.clear()
        }}
      />
      <label className="native-design-confirm">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        Use these terms for one run
      </label>
      <button type="submit" className="pill primary" disabled={!ready}>
        Start interactive prototype
      </button>
    </form>
  )
}

function QuoteSummary({ brief, resource }: Pick<InteractiveQuote, 'brief' | 'resource'>) {
  return (
    <>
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
    </>
  )
}

function useSourcedPreparation(scope: InteractiveReceiptScope) {
  const handoff = useProjectResearchHandoff()
  const pilot = usePilot()
  const lease = sourcedB1Lease(pilot, scope)
  const candidate = handoff?.research
  const selection =
    SOURCED_B1 && candidate?.projectId === scope.projectId && candidate.account === scope.account ? candidate : null
  const client = useQueryClient()
  const address = [
    scope.account,
    scope.projectId,
    scope.actorId,
    pilot?.prototypeIntent?.mountKey,
    selection?.artifactId,
    selection?.input,
  ]
  const queryKey = ['sourced-b1-report', ...address]
  const sources = useQuery({
    queryKey,
    // The quote and the two reads can start together. The release check still needs all three.
    queryFn: ({ signal }) =>
      selection ? withinSourcedB1Lease(lease, signal, (current) => readB1Research(scope, selection, current)) : false,
    enabled: selection !== null,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
    retry: false,
  })
  const freshlyReadable = () => {
    const current = client.getQueryState<boolean>(queryKey)
    return current?.status === 'success' && current.fetchStatus === 'idle' && current.data === true
  }
  return { selection, sources, address, freshlyReadable, clear: () => handoff?.clearResearch() }
}

function useSourcedQuote(
  scope: InteractiveReceiptScope,
  quote: InteractiveQuote | null,
  automatic: boolean,
  { selection, sources, address, freshlyReadable, clear }: ReturnType<typeof useSourcedPreparation>,
) {
  const lease = sourcedB1Lease(usePilot(), scope)
  const readable = sources.isSuccess && !sources.isFetching && sources.data
  const checked = useQuery({
    queryKey: ['sourced-b1-eligibility', ...address, quote && interactiveQuoteKey(quote)],
    queryFn: ({ signal }) =>
      quote && selection && freshlyReadable()
        ? withinSourcedB1Lease(lease, signal, (current) =>
            checkB1Release(scope, quote.resource.grantId, selection, current),
          )
        : false,
    enabled: quote !== null && automatic && readable,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
    retry: false,
  })
  const check = async () => {
    if (readable) {
      await checked.refetch({ cancelRefetch: false })
    } else {
      const current = await sources.refetch({ cancelRefetch: false })
      if (!automatic && current.isSuccess && current.data) await checked.refetch({ cancelRefetch: false })
    }
  }
  return {
    selection,
    eligible: readable && checked.isSuccess && !checked.isFetching && checked.data,
    checking: sources.isFetching || checked.isFetching,
    check,
    clear,
  }
}

function SourcedQuoteNotice({
  research,
  onClear,
}: {
  research: ReturnType<typeof useSourcedQuote>
  onClear: () => void
}) {
  const { selection, eligible, checking } = research
  if (!selection) return null
  const [a, b] = selection.citations
  return (
    <div className="native-design-brief">
      <p>
        {selection.title}
        {selection.versionNumber ? ` · v${selection.versionNumber}` : ''}
      </p>
      <p>Direction A · {a}</p>
      <p>Direction B · {b}</p>
      <p role="status">
        {checking
          ? 'Checking the Research release…'
          : eligible
            ? 'Research is eligible for these terms.'
            : 'Research is unavailable for these terms.'}
      </p>
      {!eligible && !checking && (
        <button type="button" className="text-button" onClick={() => void research.check()}>
          Check Research again
        </button>
      )}{' '}
      <button type="button" className="text-button" onClick={onClear}>
        Continue without Research
      </button>
    </div>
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
