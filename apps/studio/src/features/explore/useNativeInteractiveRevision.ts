import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import type {
  ManagedExploreFeedback,
  MissionFrame,
  NativeInteractiveBrief,
  NativeInteractiveProgress,
  NativeInteractiveRevisionQuote,
  NativeInteractiveRevisionQuoteRequest,
  NativeInteractiveRevisionReceipt,
  NativeInteractiveRevisionStartRequest,
} from '@sophia/contracts'
import { usePilot } from '../../app/creative-flow-pilot.ts'
import { ApiError } from '../../api/client.ts'
import type { ExploreVersion } from '../../api/managed-explore.ts'
import { getMission } from '../../api/mission.ts'
import {
  isRevisionQuote,
  isRevisionStart,
  preflightRevision,
  quoteRevision,
  readRevisionProgress,
  startRevision,
  type RevisionScope,
} from '../../api/native-interactive-revision.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import { useMounted } from '../../app/useMounted.ts'
import { sha256Hex } from '../artifacts/download.ts'
import { changeNativeTab, prop, readNativeTab, uuid } from './native-design-tab.ts'
import type { DisplayedExploreView } from './PrototypePreview.tsx'
import { useNativeFollowUpTab } from './useNativeFollowUpTab.ts'

export const NATIVE_INTERACTIVE_REVISION = import.meta.env.VITE_SOPHIA_NATIVE_INTERACTIVE_REVISION === '1'

type Quote = Extract<NativeInteractiveRevisionQuote, { state: 'ready' }>
type Reference = { id: string; taskId: string; goalId: string; attemptId: string }
type History = { previous: readonly Reference[] }
type Pending = History & { kind: 'pending'; key: string; body: NativeInteractiveRevisionStartRequest; quote: Quote }
type Admitted = History & Reference & { kind: 'receipt' }
type Intent = Pending | Admitted

function matchesFields(actual: object, expected: object) {
  return Object.entries(expected).every(([key, value]) => Reflect.get(actual, key) === value)
}

function decodePending(value: unknown, previous: History['previous']): Pending | null {
  const key = prop(value, 'key')
  const body = prop(value, 'body')
  const quote = prop(value, 'quote')
  if (!uuid(key) || !isRevisionStart(body) || !isRevisionQuote(quote)) return null
  return matchesFields(body, {
    bindingSha256: quote.bindingSha256,
    grantId: quote.resource.grantId,
    termsId: quote.termsId,
  })
    ? { kind: 'pending', key, body, quote, previous }
    : null
}

function decodeReference(value: unknown): Reference | null {
  const id = prop(value, 'id')
  const taskId = prop(value, 'taskId')
  const goalId = prop(value, 'goalId')
  const attemptId = prop(value, 'attemptId')
  return uuid(id) && uuid(taskId) && uuid(goalId) && uuid(attemptId) ? { id, taskId, goalId, attemptId } : null
}

function decodeHistory(value: unknown): History['previous'] | null {
  if (value === undefined) return []
  if (!Array.isArray(value)) return null
  const previous: Reference[] = []
  for (const saved of value) {
    const reference = decodeReference(saved)
    if (!reference) return null
    previous.push(reference)
  }
  return previous
}

function decode(value: unknown): Intent | null {
  const kind = prop(value, 'kind')
  const previous = decodeHistory(prop(value, 'previous'))
  if (!previous) return null
  if (kind === 'pending') return decodePending(value, previous)
  const reference = decodeReference(value)
  return kind === 'receipt' && reference ? { kind, ...reference, previous } : null
}

function previousReceipt(previous: History['previous']): Admitted | null {
  const latest = previous.at(-1)
  return latest ? { kind: 'receipt', ...latest, previous: previous.slice(0, -1) } : null
}

interface Options {
  at: HeldAt
  scope: RevisionScope & { actorId: string }
  version: ExploreVersion
  rootRunId: string
  rootBrief: NativeInteractiveBrief
  proof: DisplayedExploreView | null
  mayAct: () => boolean
  child: ExploreVersion | undefined
  refresh: () => void
}

const isStale = (error: unknown) =>
  error instanceof ApiError && error.status === 409 && !error.unstructuredHttp && error.code === 'stale_revision'

class PreviewChanged extends Error {}

async function confirmPreview(proof: Options['proof']) {
  if (!proof?.viewId || !(await proof.check())) throw new PreviewChanged()
}

type ReadyTerms = { kind: 'ready'; request: NativeInteractiveRevisionQuoteRequest; quote: Quote; brief: MissionFrame }
type RevisionTerms = ReadyTerms | { kind: 'unavailable' }
type Picked = { feedback: ManagedExploreFeedback; id: string }
type Notice = 'stale' | 'preview' | null

async function currentBrief({ scope, rootBrief }: Options) {
  const mission = await getMission(scope.token, scope.projectId)
  const frame = mission.mission
  if (!frame || mission.projectId !== scope.projectId) return null
  const decision = mission.decided.find(({ id, state }) => id === frame.decisionId && state === 'accepted')
  // The mission reader limits its decision history. The signed B1 frame covers the same accepted Brief.
  const sameBrief = matchesFields(rootBrief, {
    missionRevision: frame.revision,
    decisionId: frame.decisionId,
    sourceId: frame.sourceId,
    sha256: frame.sha256,
  })
  const decisionRevision = decision?.revision ?? (sameBrief ? rootBrief.decisionRevision : null)
  return decisionRevision === null ? null : { frame, decisionRevision }
}

function matchesTarget(
  { scope, rootRunId, version }: Options,
  { binding }: Awaited<ReturnType<typeof preflightRevision>>,
  feedback: ManagedExploreFeedback,
  frame: MissionFrame,
  decisionRevision: number,
) {
  const target = { entrySha256: version.entrySha256, manifestSha256: version.manifestSha256 }
  const owner = { projectId: scope.projectId, actorId: scope.actorId }
  const parent = { artifactId: feedback.artifactId, sessionId: scope.sessionId, versionId: scope.versionId }
  const source = { sourceId: frame.sourceId, sha256: frame.sha256 }
  return (
    matchesFields(binding, { ...owner, lineageRevision: version.number }) &&
    matchesFields(binding.parent, { ...parent, ...target, runId: rootRunId, directionId: version.directionId }) &&
    matchesFields(binding.feedback, { ...owner, ...parent, id: feedback.id, text: feedback.text }) &&
    matchesFields(binding.feedback.target, { ...target, viewId: feedback.target.viewId }) &&
    matchesFields(binding.brief, {
      ...source,
      missionRevision: frame.revision,
      decisionId: frame.decisionId,
      decisionRevision,
    }) &&
    binding.brief.sources.some((item) => matchesFields(item, source))
  )
}

async function readTerms(
  options: Options,
  feedback: ManagedExploreFeedback,
  signal: AbortSignal,
): Promise<RevisionTerms> {
  const { scope, version, proof, mayAct } = options
  await confirmPreview(proof)
  signal.throwIfAborted()
  if (!mayAct()) throw new PreviewChanged()
  const brief = await currentBrief(options)
  signal.throwIfAborted()
  if (!brief) return { kind: 'unavailable' }
  const { frame, decisionRevision } = brief
  const input = {
    feedbackId: feedback.id,
    expectedLineageRevision: version.number,
    missionRevision: frame.revision,
    decisionId: frame.decisionId,
    decisionRevision,
    manifestSha256: version.manifestSha256,
    entrySha256: version.entrySha256,
  }
  const target = await preflightRevision(scope, input, signal)
  if (
    !matchesTarget(options, target, feedback, frame, decisionRevision) ||
    target.binding.feedbackBodySha256 !== (await sha256Hex(new TextEncoder().encode(feedback.text)))
  )
    throw new Error('Revision terms did not match the saved feedback and Brief')
  const request = { ...input, bindingSha256: target.bindingSha256 }
  signal.throwIfAborted()
  if (!mayAct()) throw new PreviewChanged()
  const quote = await quoteRevision(scope, request, signal)
  if (quote.state === 'unavailable') return { kind: 'unavailable' }
  if (quote.bindingSha256 !== request.bindingSha256) throw new Error('Revision quote did not match the checked target')
  return { kind: 'ready', request, quote, brief: frame }
}

function sameReceipt(receipt: NativeInteractiveRevisionReceipt, intent: Pending, { scope, version }: Options) {
  return (
    matchesFields(receipt, {
      projectId: scope.projectId,
      actorId: scope.actorId,
      sessionId: scope.sessionId,
      parentVersionId: scope.versionId,
      directionId: version.directionId,
      bindingSha256: intent.body.bindingSha256,
      termsId: intent.body.termsId,
    }) && matchesFields(receipt.resource, intent.quote.resource)
  )
}

const activelyWorking = ({ stage }: NativeInteractiveProgress) =>
  stage === 'queued' || stage === 'running' || stage === 'stopping' || stage === 'outcome_unknown'

function useRevisionProgress({ at, scope, version, refresh }: Options, admitted: Admitted | null) {
  const client = useQueryClient()
  const queryKey = [
    'finch-revision-progress',
    at.account,
    scope.projectId,
    scope.actorId,
    scope.sessionId,
    scope.versionId,
    admitted?.id,
  ]
  const read = useQuery<NativeInteractiveProgress>({
    queryKey,
    enabled: admitted !== null,
    retry: false,
    gcTime: 0,
    refetchInterval: ({ state }) => {
      if (state.error instanceof ApiError && [401, 403, 404, 422].includes(state.error.status)) return false
      return !state.data || activelyWorking(state.data) ? 2500 : false
    },
    queryFn: async ({ signal }) => {
      if (!admitted) throw new Error('Missing revision receipt')
      const progress = await readRevisionProgress(scope, admitted.id, signal)
      const { result } = progress
      if (
        progress.runId !== admitted.id ||
        progress.attemptId !== admitted.attemptId ||
        progress.taskId !== admitted.taskId ||
        progress.goalId !== admitted.goalId ||
        (result &&
          (result.sessionId !== scope.sessionId ||
            result.parentVersionId !== scope.versionId ||
            result.directionId !== version.directionId ||
            result.versionId === scope.versionId))
      )
        throw new Error('Progress did not match the admitted revision')
      return progress
    },
  })
  const resultId = read.data?.result?.versionId
  useEffect(() => {
    if (resultId) refresh()
  }, [resultId, refresh])
  const currentProgress = () => {
    const current = client.getQueryState<NativeInteractiveProgress>(queryKey)
    return current?.status === 'success' ? current.data : undefined
  }
  const canTryAgain = () => {
    const result = currentProgress()
    return (
      result?.stage === 'ended_without_result' &&
      (result.reason === 'completed_without_result' || result.reason === 'runtime_ended')
    )
  }
  return { read, canTryAgain, currentProgress }
}

function useTerms(options: Options, picked: Picked | null, canCheck: boolean) {
  const { at, scope, child, proof, refresh } = options
  return useQuery({
    queryKey: [
      'finch-revision-terms',
      at.account,
      scope.projectId,
      scope.actorId,
      scope.sessionId,
      scope.versionId,
      picked?.id,
    ],
    enabled: !!picked && !child && canCheck && !!proof?.viewId,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: ({ signal }) => {
      if (!picked) throw new Error('Choose saved feedback first')
      return readTerms(options, picked.feedback, signal).catch((error: unknown) => {
        if (isStale(error)) refresh()
        throw error
      })
    },
  })
}

type Tab = ReturnType<typeof useNativeFollowUpTab<Intent>>

async function submitRevision(options: Options, intent: Pending): Promise<'stale' | null> {
  const { at, scope, mayAct } = options
  try {
    const receipt = await startRevision(scope, intent.key, intent.body)
    if (!sameReceipt(receipt, intent, options) || !mayAct()) return null
    const { id, taskId, goalId, attemptId } = receipt
    changeNativeTab(at, intent, { kind: 'receipt', id, taskId, goalId, attemptId, previous: intent.previous }, decode)
  } catch (error: unknown) {
    // The server checks exact replay before stale terms and lineage. Other replies may conceal an admitted run.
    if (isStale(error) && mayAct() && changeNativeTab(at, intent, previousReceipt(intent.previous), decode))
      return 'stale'
  }
  return null
}

function useRevisionSend(options: Options, tab: Tab, close: () => void) {
  const mounted = useMounted()
  const [notice, setNotice] = useState<Notice>(null)
  const [checking, setChecking] = useState(false)
  const confirming = useRef(false)
  const send = async (intent: Pending) => {
    if (!mounted.current || !options.mayAct()) return
    const finish = tab.begin(intent)
    if (!finish) return
    close()
    setNotice(null)
    try {
      if ((await submitRevision(options, intent)) === 'stale') {
        setNotice('stale')
        options.refresh()
      }
    } finally {
      finish()
    }
  }
  const confirm = async (terms: ReadyTerms, previous: History['previous'], current: () => boolean) => {
    if (confirming.current) return
    confirming.current = true
    setChecking(true)
    try {
      await confirmPreview(options.proof)
      if (!current()) return
      await send({
        kind: 'pending',
        key: crypto.randomUUID(),
        body: { ...terms.request, termsId: terms.quote.termsId, grantId: terms.quote.resource.grantId },
        quote: terms.quote,
        previous,
      })
    } catch {
      setNotice('preview')
    } finally {
      confirming.current = false
      setChecking(false)
    }
  }
  return {
    confirm,
    checking,
    notice,
    clearNotice: () => setNotice(null),
    recover: () => {
      if (tab.record.kind === 'pending') void send(tab.record)
    },
  }
}

function priorReceipts(admitted: Admitted | null): History['previous'] {
  if (!admitted) return []
  const { id, taskId, goalId, attemptId, previous } = admitted
  return [...previous, { id, taskId, goalId, attemptId }]
}

function useRevisionSelection(
  { scope, version, proof, mayAct }: Options,
  saved: readonly ManagedExploreFeedback[],
  canChoose: boolean,
  hasSavedReceipt: (feedback: ManagedExploreFeedback) => boolean,
) {
  const intent = usePilot()?.prototypeIntent
  const address = JSON.stringify([
    scope.actorId,
    scope.projectId,
    scope.sessionId,
    scope.versionId,
    version.manifestSha256,
    version.entrySha256,
  ])
  const receiptId = intent?.feedback?.version === address ? intent.feedback.receiptId : undefined
  const [picked, setPicked] = useState<Picked | null>(null)
  const selection = useRef<Picked | null>(null)
  const select = (next: Picked | null) => {
    selection.current = next
    setPicked(next)
    if (mayAct()) intent?.keep({ feedback: next ? { version: address, receiptId: next.feedback.id } : undefined })
  }
  const resumed =
    !picked && proof?.viewId && receiptId && canChoose
      ? saved.find((feedback) => feedback.id === receiptId && hasSavedReceipt(feedback))
      : undefined
  return { picked, resumed, select, selection }
}

export function useNativeInteractiveRevision(
  options: Options,
  saved: readonly ManagedExploreFeedback[],
  hasSavedReceipt: (feedback: ManagedExploreFeedback) => boolean,
) {
  const { at, child, mayAct, proof } = options
  const tab = useNativeFollowUpTab(at, true, decode)
  const admitted = tab.record.kind === 'receipt' ? tab.record : null
  const progress = useRevisionProgress(options, admitted)
  const canChoose = () => !child && (tab.record.kind === 'empty' || progress.canTryAgain())
  const { picked, resumed, select, selection } = useRevisionSelection(options, saved, canChoose(), hasSavedReceipt)
  const close = () => select(null)
  const selectionCurrent = (feedback: ManagedExploreFeedback) =>
    !!proof?.viewId && mayAct() && canChoose() && hasSavedReceipt(feedback)
  const read = useTerms(options, picked, canChoose() && !!picked && hasSavedReceipt(picked.feedback))
  const send = useRevisionSend(options, tab, close)
  const pick = (feedback: ManagedExploreFeedback) => {
    if (send.checking || !selectionCurrent(feedback)) return false
    send.clearNotice()
    select({ feedback, id: crypto.randomUUID() })
    return true
  }
  return {
    ...send,
    tab,
    canChoose: canChoose(),
    read,
    progress: progress.read,
    currentWorkProgress() {
      const current = readNativeTab(at, decode)
      const checked = progress.currentProgress()
      return current.kind === 'receipt' && current.id === checked?.runId ? checked : undefined
    },
    picked: picked?.feedback ?? resumed,
    resume: resumed ? () => pick(resumed) : undefined,
    close,
    pick,
    confirm: (terms: ReadyTerms) => {
      const feedback = picked?.feedback
      if (!feedback || terms.request.feedbackId !== feedback.id || read.data !== terms || read.isFetching) return
      const current = () => selection.current === picked && selectionCurrent(feedback)
      if (current()) void send.confirm(terms, priorReceipts(admitted), current)
    },
  }
}

export const revisionHeldAt = (at: HeldAt): HeldAt => ({
  ...at,
  path: [...(at.path ?? []), 'native-interactive-revision'],
})

export function revisionTermsFailure(error: unknown) {
  if (error instanceof PreviewChanged) return 'Reopen B1 to check the revision terms.'
  if (isStale(error)) return 'The Brief or version has changed. Check current terms before starting.'
  if (error instanceof ApiError && [401, 403, 404].includes(error.status))
    return 'Revision terms are unavailable for this version.'
  return 'Sophia couldn’t check revision terms.'
}
