// A comment uses the checked whole-view proof. Only the original key/body may be repeated after an unknown result.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import type { ManagedExploreFeedback } from '@sophia/contracts'
import { ApiError } from '../../api/client.ts'
import { readExploreFeedback, saveExploreFeedback, type ExploreFeedbackScope } from '../../api/managed-explore.ts'
import { draftsKey, keepExactTabDraft, readTabDrafts, type HeldAt } from '../../app/held-in-tab.ts'
import { forgetVersionPreviewFeedback } from '../../app/preview-feedback-draft.ts'
import { useMounted } from '../../app/useMounted.ts'
import { changeNativeTab, readNativeTab } from './native-design-tab.ts'
import {
  decodePreviewDraft,
  decodePreviewFeedback,
  feedbackWordsAllowed,
  type PendingPreviewFeedback,
  type PreviewDraft,
  type PreviewFeedbackRecord,
} from './preview-feedback-tab.ts'
import type { DisplayedExploreView } from './PrototypePreview.tsx'
import { useNativeFollowUpTab } from './useNativeFollowUpTab.ts'

interface Options {
  at: HeldAt
  scope: ExploreFeedbackScope
  proof: DisplayedExploreView | null
  offered: boolean
  authorized: () => boolean
}

// The current feedback route returns a typed not_found for a scope refusal. A deployment without
// that route returns an unstructured 404 and gives no evidence that the owner's access changed.
const refused = (error: unknown) =>
  error instanceof ApiError &&
  (error.status === 401 ||
    error.status === 403 ||
    (error.status === 404 && !error.unstructuredHttp && error.code === 'not_found'))
const routeMissing = (error: unknown) => error instanceof ApiError && error.status === 404 && !refused(error)
const stale = (error: unknown) =>
  error instanceof ApiError && !error.unstructuredHttp && error.status === 409 && error.code === 'stale_revision'
type Problem = { kind: 'stale' } | { kind: 'refused' | 'unavailable'; readAt: number }

function useFeedbackHistory({ at, scope, offered, authorized }: Options, setRecord: FeedbackTab['setRecord']) {
  const client = useQueryClient()
  const key = ['managed-preview-feedback', draftsKey(at)] as const
  const read = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => readExploreFeedback(scope, signal),
    enabled: offered && authorized(),
    retry: false,
    gcTime: 0,
  })
  const [lost, setLost] = useState(false)
  const refusal = refused(read.error)
  const denied = refusal || (lost && !read.isSuccess)
  useEffect(() => {
    if (refusal) {
      setLost(true)
      forgetVersionPreviewFeedback(at)
      setRecord(readNativeTab(at, decodePreviewFeedback))
    } else if (read.isSuccess) setLost(false)
  }, [at, read.isSuccess, refusal, setRecord])
  const current = () => client.getQueryState<readonly ManagedExploreFeedback[]>(key)
  const refresh = () => void client.invalidateQueries({ queryKey: key, exact: true })
  return { read, denied, current, refresh }
}

function clearDraft(at: HeldAt, editId: string): void {
  if (decodePreviewDraft(readTabDrafts(at)).editId === editId) keepExactTabDraft(at, null)
}

type History = ReturnType<typeof useFeedbackHistory>
type FeedbackTab = ReturnType<typeof useNativeFollowUpTab<PreviewFeedbackRecord>>

function finishKnownFailure(
  error: unknown,
  intent: PendingPreviewFeedback,
  readAt: number,
  { options, history }: { options: Options; history: History },
): Problem | null {
  const { at, authorized } = options
  const latestReadCount = history.current()?.dataUpdateCount ?? 0
  if (refused(error)) {
    const newerRead = latestReadCount > readAt
    const owned = !newerRead && changeNativeTab(at, intent, null, decodePreviewFeedback)
    if (owned) forgetVersionPreviewFeedback(at)
    history.refresh()
    return owned ? { kind: 'refused', readAt } : null
  }
  if (routeMissing(error)) {
    history.refresh()
    return { kind: 'unavailable', readAt: Math.max(latestReadCount, readAt) }
  }
  return stale(error) && authorized() && changeNativeTab(at, intent, null, decodePreviewFeedback)
    ? { kind: 'stale' }
    : null
}

function useFeedbackSend(options: Options, history: History, tab: FeedbackTab) {
  const { at, scope, authorized } = options
  const mounted = useMounted()
  const [problem, setProblem] = useState<Problem | null>(null)
  const [acknowledged, setAcknowledged] = useState<ManagedExploreFeedback | null>(null)
  const awaitingRead = (kind: 'refused' | 'unavailable') => {
    const current = history.current()
    return problem?.kind === kind && (current?.status !== 'success' || current.dataUpdateCount <= problem.readAt)
  }
  const mayEdit = () => !history.denied && !refused(history.current()?.error) && !awaitingRead('refused')
  const unavailable = () => routeMissing(history.current()?.error) || awaitingRead('unavailable')
  const maySend = () => {
    const read = history.current()
    return (
      mounted.current &&
      authorized() &&
      mayEdit() &&
      !unavailable() &&
      read?.status === 'success' &&
      read.fetchStatus === 'idle'
    )
  }
  const mayAcknowledge = () => authorized() && mayEdit() && !unavailable()
  const send = async (intent: PendingPreviewFeedback) => {
    if (!maySend()) return
    const readAt = history.current()?.dataUpdateCount ?? 0
    const finish = tab.begin(intent)
    if (!finish) return
    setProblem(null)
    try {
      const receipt = await saveExploreFeedback(scope, intent.key, intent.body)
      if (!mayAcknowledge()) return
      const saved = { kind: 'receipt' as const, id: receipt.id, editId: intent.editId }
      if (changeNativeTab(at, intent, saved, decodePreviewFeedback)) {
        clearDraft(at, intent.editId)
        if (mounted.current) setAcknowledged(receipt)
        history.refresh()
      }
    } catch (error: unknown) {
      const next = finishKnownFailure(error, intent, readAt, { options, history })
      if (next && mounted.current) setProblem(next)
    } finally {
      finish()
    }
  }
  return {
    send,
    maySend,
    mayEdit,
    acknowledged,
    denied: history.denied || awaitingRead('refused'),
    unavailable: unavailable(),
    needsReopen: problem?.kind === 'stale',
    reset: () => setProblem(null),
  }
}

function useProofBeforeSave(
  { proof, scope }: Options,
  tab: FeedbackTab,
  { maySend, send, needsReopen }: ReturnType<typeof useFeedbackSend>,
) {
  const mounted = useMounted()
  const checking = useRef(false)
  const [checkingView, showCheckingView] = useState(false)
  const save = async (draft: PreviewDraft & { editId: string }) => {
    if (!maySend() || checking.current || !proof?.viewId || needsReopen || !feedbackWordsAllowed(draft.words)) return
    if (tab.record.kind === 'pending' || tab.record.kind === 'blocked') return
    checking.current = true
    showCheckingView(true)
    try {
      if (!(await proof.check()) || !maySend()) return
      await send({
        kind: 'pending',
        key: crypto.randomUUID(),
        editId: draft.editId,
        body: {
          text: draft.words,
          target: {
            scope: 'version',
            viewId: proof.viewId,
            manifestSha256: scope.manifestSha256,
            entrySha256: scope.entrySha256,
          },
        },
      })
    } finally {
      checking.current = false
      if (mounted.current) showCheckingView(false)
    }
  }
  return { checkingView, save }
}

function pendingTarget(record: FeedbackTab['record'], scope: ExploreFeedbackScope) {
  if (record.kind !== 'pending') return null
  const { target } = record.body
  return target.entrySha256 === scope.entrySha256 && target.manifestSha256 === scope.manifestSha256 ? record : null
}

export function useManagedPreviewFeedback(options: Options) {
  const tab = useNativeFollowUpTab(options.at, true, decodePreviewFeedback)
  const pending = pendingTarget(tab.record, options.scope)
  const history = useFeedbackHistory(options, tab.setRecord)
  const save = useFeedbackSend(options, history, tab)
  const proof = useProofBeforeSave(options, tab, save)
  return {
    ...history,
    ...tab,
    ...save,
    ...proof,
    compatible: tab.record.kind !== 'pending' || pending !== null,
    retry: () => {
      if (pending) void save.send(pending)
    },
  }
}
