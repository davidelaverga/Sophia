import { useQuery, useQueryClient, type QueryState } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MissionFrame, NativeInteractivePreflight } from '@sophia/contracts'
import { ApiError } from '../../api/client.ts'
import { readInteractiveReceipt, readInteractiveTerms, startInteractive } from '../../api/native-interactive.ts'
import { usePilot } from '../../app/creative-flow-pilot.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import { useProjectResearchHandoff } from '../studio/project-go.tsx'
import { snapshotKey } from '../studio/useProjectFeed.ts'
import { checkB1Research, sourcedB1Lease, withinSourcedB1Lease, type SourcedB1Research } from './sourced-b1-input.ts'
import {
  beginDesignTabWrite,
  changeNativeTab,
  designTabIsSubmitting,
  observeDesignTab,
  readNativeTab,
} from './native-design-tab.ts'
import {
  FINCH_TOOL_DIGEST,
  EMPTY_INTERACTIVE_REQUESTS,
  interactiveQuoteKey,
  interactiveStartOf,
  isFinchBrief,
  matchesInteractiveReceipt,
  matchesViewedBrief,
  storedInteractiveRequests,
  type AdmittedInteractive,
  type PendingInteractive,
} from './native-interactive-intent.ts'

interface Props {
  at: HeldAt
  projectId: string
  actorId: string
  token: string
  viewer: string
  brief: MissionFrame | null
  active: boolean
  mayAct: () => boolean
}

export type InteractiveReceiptScope = Pick<Props, 'projectId' | 'actorId' | 'token'> & { account: string }

const readTab = (at: HeldAt) => readNativeTab(at, storedInteractiveRequests)

function useInteractiveTab({ account, part, project }: HeldAt) {
  const at: HeldAt = { account, part, project, path: ['interactive'] }
  const [record, setRecord] = useState(() => readTab(at))
  const [sending, setSending] = useState(() => designTabIsSubmitting(at))
  useEffect(() => {
    const scope: HeldAt = { account, part, project, path: ['interactive'] }
    const sync = () => {
      setRecord(readTab(scope))
      setSending(designTabIsSubmitting(scope))
    }
    const stop = observeDesignTab(scope, sync)
    sync()
    return stop
  }, [account, part, project])
  return { at, record, sending }
}

type StartNotice = 'changed' | 'stale-replay' | 'refused' | 'research-unavailable'

function startRefusal(error: unknown, replay: boolean): StartNotice | null {
  if (!(error instanceof ApiError) || error.unstructuredHttp) return null
  // The signed route looks up the scoped key under the project lock before testing the terms.
  // An existing receipt is returned or fenced there. This particular refusal is from the new-run path.
  if (error.status === 409 && error.code === 'stale_revision') return replay ? 'stale-replay' : 'changed'
  if (!replay && error.status === 403 && ['forbidden', 'source_ineligible'].includes(error.code)) return 'refused'
  return null
}

function researchRefused(error: unknown): boolean {
  return error instanceof ApiError && !error.unstructuredHttp && [403, 422].includes(error.status)
}

function noticeForStart(
  error: unknown,
  sourced: boolean,
  replay: boolean,
  releaseHeld: () => boolean,
): StartNotice | null {
  const refusal = sourced && researchRefused(error) ? 'research-unavailable' : startRefusal(error, replay)
  if (!refusal) return null
  if (refusal === 'research-unavailable' && replay) return refusal
  return releaseHeld() ? refusal : null
}

interface ResearchConsent {
  research: SourcedB1Research
  signal: AbortSignal
  quoteCurrent: () => boolean
}

function useSourcedConsentScope({ active, projectId, actorId, brief, token, at: { account } }: Props) {
  const selected = useProjectResearchHandoff()?.research
  const view = useRef<AbortController | null>(null)
  useLayoutEffect(() => {
    const controller = new AbortController()
    view.current = controller
    return () => controller.abort()
  }, [
    active,
    projectId,
    actorId,
    brief?.revision,
    brief?.decisionId,
    brief?.sourceId,
    brief?.sha256,
    account,
    token,
    selected,
  ])
  return (research: SourcedB1Research) => (research === selected ? view.current?.signal : undefined)
}

async function confirmReleasedResearch(
  scope: InteractiveReceiptScope,
  grantId: string,
  consent: ResearchConsent,
  lease: ReturnType<typeof sourcedB1Lease>,
) {
  try {
    return await withinSourcedB1Lease(lease, consent.signal, (signal) =>
      checkB1Research(scope, grantId, consent.research, signal),
    )
  } catch {
    return false
  }
}

function useInteractiveTerms({ active, brief, projectId, actorId, token, at: { account } }: Props, enabled: boolean) {
  const scope = { projectId, actorId, token }
  const signedPilot = usePilot()?.grant?.kind === 'signed'
  const termsKey = [
    'native-interactive',
    account,
    projectId,
    actorId,
    'terms',
    brief?.revision,
    brief?.decisionId,
    brief?.sourceId,
    brief?.sha256,
  ]
  const terms = useQuery({
    queryKey: termsKey,
    queryFn: ({ signal }) => readInteractiveTerms(scope, signal),
    enabled: active && enabled,
    refetchOnWindowFocus: !signedPilot,
    refetchOnReconnect: !signedPilot,
    networkMode: 'always',
    retry: false,
    gcTime: 0,
  })
  return { termsKey, terms }
}

export function useInteractiveReceipt(scope: InteractiveReceiptScope, intent: AdmittedInteractive) {
  const receiptId = intent.admitted.id
  return useQuery({
    queryKey: ['native-interactive', scope.account, scope.projectId, scope.actorId, 'receipt', receiptId],
    queryFn: async ({ signal }) => {
      const current = await readInteractiveReceipt(scope, receiptId, signal)
      if (!matchesInteractiveReceipt(intent, current, scope)) throw new Error('Mismatched native interactive receipt')
      return current
    },
    networkMode: 'always',
    retry: false,
    gcTime: 0,
  })
}

function confirmedQuote(checked: QueryState<NativeInteractivePreflight> | undefined, brief: MissionFrame, key: string) {
  if (checked?.status !== 'success' || checked.fetchStatus !== 'idle' || checked.data?.state !== 'ready') return null
  const quote = checked.data
  return quote.resource.toolDigest === FINCH_TOOL_DIGEST &&
    matchesViewedBrief(brief, quote) &&
    interactiveQuoteKey(quote) === key
    ? quote
    : null
}

function useInteractiveWrite(props: Props, { at, record }: ReturnType<typeof useInteractiveTab>) {
  const { active, brief, projectId, actorId, token, viewer, mayAct } = props
  const [notice, setNotice] = useState<StartNotice | null>(null)
  const [storageFailed, setStorageFailed] = useState(false)
  const client = useQueryClient()
  const scope = { projectId, actorId, token, account: at.account }
  // Bind the final check to the grant that rendered the consent, even across a fast same-scope refresh.
  const lease = sourcedB1Lease(usePilot(), scope)
  const sendHeld = async (confirmed: PendingInteractive, replay: boolean) => {
    const saved = 'kind' in record ? EMPTY_INTERACTIVE_REQUESTS : record
    const held = { ...saved, pending: confirmed }
    try {
      if (!changeNativeTab(at, record, held, storedInteractiveRequests)) {
        setStorageFailed(true)
        return
      }
      setNotice(null)
      const accepted = await startInteractive(scope, confirmed.key, interactiveStartOf(confirmed))
      if (!matchesInteractiveReceipt(confirmed, accepted, scope)) return
      const admitted = { id: accepted.id, taskId: accepted.taskId }
      const receipts = [{ ...confirmed, admitted }, ...saved.receipts]
      changeNativeTab(at, held, { pending: null, receipts }, storedInteractiveRequests)
      void client.invalidateQueries({ queryKey: snapshotKey(projectId, viewer), exact: true })
    } catch (error: unknown) {
      const refusal = noticeForStart(error, confirmed.sourcedInput !== undefined, replay, () =>
        changeNativeTab(at, held, { ...saved, pending: null }, storedInteractiveRequests),
      )
      if (refusal) setNotice(refusal)
    }
  }
  const submit = async (confirmed: PendingInteractive, replay: boolean, consent?: ResearchConsent) => {
    if (!active || !brief || !mayAct()) return
    const finish = beginDesignTabWrite(at)
    if (!finish) return
    try {
      if (consent) {
        const eligible = await confirmReleasedResearch(scope, confirmed.quote.resource.grantId, consent, lease)
        if (!eligible || !mayAct() || consent.signal.aborted || lease?.valid() === false || !consent.quoteCurrent()) {
          setNotice('research-unavailable')
          return
        }
      }
      await sendHeld(confirmed, replay)
    } finally {
      finish()
    }
  }
  return { submit, notice, storageFailed }
}

function bindResearchConsent(
  research: SourcedB1Research,
  signal: AbortSignal | undefined,
  quoteCurrent: () => boolean,
) {
  return signal && !signal.aborted ? { research, signal, quoteCurrent } : undefined
}

export function useNativeInteractive(props: Props) {
  const { brief } = props
  const consentScope = useSourcedConsentScope(props)
  const tab = useInteractiveTab(props.at)
  const { record, sending } = tab
  const { submit, notice, storageFailed } = useInteractiveWrite(props, tab)
  const client = useQueryClient()
  const { pending, receipts } = 'kind' in record ? EMPTY_INTERACTIVE_REQUESTS : record
  const current = (brief && receipts.find(({ quote }) => matchesViewedBrief(brief, quote))) || null
  const history = receipts.filter((entry) => entry !== current)
  const forFinch = brief !== null && isFinchBrief(brief)
  const blocked = storageFailed || ('kind' in record && record.kind === 'blocked')
  const mayConfirm = !pending && !current && forFinch && !blocked
  const { termsKey, terms } = useInteractiveTerms(props, mayConfirm)
  const confirm = (quoteKey: string, research?: SourcedB1Research) => {
    if (!brief || !mayConfirm) return
    const checkedQuote = () =>
      confirmedQuote(client.getQueryState<NativeInteractivePreflight>(termsKey), brief, quoteKey)
    const quote = checkedQuote()
    if (!quote) return
    const consent = research
      ? bindResearchConsent(research, consentScope(research), () => checkedQuote() !== null)
      : undefined
    if (research && !consent) return
    const sourced = research ? { sourcedInput: research.input } : {}
    void submit({ key: crypto.randomUUID(), quote, admitted: null, ...sourced }, false, consent)
  }
  const recover = () => {
    if (pending) void submit(pending, true)
  }
  return { forFinch, blocked, pending, current, history, notice, sending, terms, confirm, recover }
}
