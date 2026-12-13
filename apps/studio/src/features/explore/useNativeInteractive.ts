import { useQuery, useQueryClient, type QueryState } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import type { MissionFrame, NativeInteractivePreflight } from '@sophia/contracts'
import { ApiError } from '../../api/client.ts'
import { readInteractiveReceipt, readInteractiveTerms, startInteractive } from '../../api/native-interactive.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import { snapshotKey } from '../studio/useProjectFeed.ts'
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

function startRefusal(error: unknown, replay: boolean): 'changed' | 'stale-replay' | 'refused' | null {
  if (!(error instanceof ApiError) || error.unstructuredHttp) return null
  // The signed route looks up the scoped key under the project lock before testing the terms.
  // An existing receipt is returned or fenced there. This particular refusal is from the new-run path.
  if (error.status === 409 && error.code === 'stale_revision') return replay ? 'stale-replay' : 'changed'
  if (!replay && error.status === 403 && ['forbidden', 'source_ineligible'].includes(error.code)) return 'refused'
  return null
}

function useInteractiveTerms({ active, brief, projectId, actorId, token, at: { account } }: Props, enabled: boolean) {
  const scope = { projectId, actorId, token }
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

function useInteractiveWrite(
  { active, brief, projectId, actorId, token, viewer, mayAct }: Props,
  { at, record }: ReturnType<typeof useInteractiveTab>,
) {
  const [notice, setNotice] = useState<ReturnType<typeof startRefusal>>(null)
  const [storageFailed, setStorageFailed] = useState(false)
  const client = useQueryClient()
  const scope = { projectId, actorId, token }
  const submit = async (confirmed: PendingInteractive, replay: boolean) => {
    if (!active || !brief || !mayAct()) return
    const finish = beginDesignTabWrite(at)
    if (!finish) return
    const saved = 'kind' in record ? EMPTY_INTERACTIVE_REQUESTS : record
    const held = { ...saved, pending: confirmed }
    try {
      if (!changeNativeTab(at, record, held, storedInteractiveRequests)) {
        setStorageFailed(true)
        return
      }
      setNotice(null)
      const accepted = await startInteractive(scope, confirmed.key, interactiveStartOf(confirmed.quote))
      if (!matchesInteractiveReceipt(confirmed, accepted, scope)) return
      const admitted = { id: accepted.id, taskId: accepted.taskId }
      const receipts = [{ ...confirmed, admitted }, ...saved.receipts]
      changeNativeTab(at, held, { pending: null, receipts }, storedInteractiveRequests)
      void client.invalidateQueries({ queryKey: snapshotKey(projectId, viewer), exact: true })
    } catch (error: unknown) {
      const refusal = startRefusal(error, replay)
      if (refusal && changeNativeTab(at, held, { ...saved, pending: null }, storedInteractiveRequests))
        setNotice(refusal)
    } finally {
      finish()
    }
  }
  return { submit, notice, storageFailed }
}

export function useNativeInteractive(props: Props) {
  const { brief } = props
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
  const confirm = (quoteKey: string) => {
    if (!brief || !mayConfirm) return
    const quote = confirmedQuote(client.getQueryState<NativeInteractivePreflight>(termsKey), brief, quoteKey)
    if (quote) void submit({ key: crypto.randomUUID(), quote, admitted: null }, false)
  }
  const recover = () => {
    if (pending) void submit(pending, true)
  }
  return { forFinch, blocked, pending, current, history, notice, sending, terms, confirm, recover }
}
