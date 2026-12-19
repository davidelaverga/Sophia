import { useRef, useState } from 'react'
import { skipToken, useQuery, useQueryClient, type QueryClient, type UseQueryResult } from '@tanstack/react-query'
import type {
  InteractiveWorkAvailability,
  InteractiveWorkPassage,
  InteractiveWorkPassageChoice,
  NativeInteractiveProgress,
} from '@sophia/contracts'
import { parseConversationMessageSent, parseInteractiveWorkAvailability } from '@sophia/contracts/validate'
import { ApiError, callApi } from '../../api/client.ts'
import { listConversations } from '../../api/conversations.ts'
import { pilotConversation, pilotExplore, usePilot } from '../../app/creative-flow-pilot.ts'
import { draftsKey, type HeldAt } from '../../app/held-in-tab.ts'
import { useMounted } from '../../app/useMounted.ts'
import { CONVERSATIONS } from '../../app/vision.ts'
import { listKey, messagesKey } from '../conversations/conversation-list.ts'
import { useHeldWrite, type Held } from '../conversations/held-write.ts'
import { currentGeneration } from '../conversations/talk-store.ts'
import { useProjectGo } from '../studio/project-go.tsx'
import type { RevisionScope } from '../../api/native-interactive-revision.ts'
import { NamedWorkQuestionSheet, WorkQuestionDestination } from './NamedWorkQuestionSheet.tsx'
import {
  beginWorkQuestion,
  clearSubmittedWorkDraft,
  keepWorkDraft,
  ownsWorkQuestion,
  readWorkDraft,
  restoredWorkQuestion,
  settleWorkQuestion,
  workPassageKey,
  type Draft,
  type Question,
  type QuestionDelivery,
} from './native-interactive-work-tab.ts'
import type { DisplayedExploreView } from './PrototypePreview.tsx'
import './native-interactive-work-question.css'

interface Props {
  account: string
  scope: RevisionScope & { actorId: string; manifestSha256: string }
  proof: DisplayedExploreView | null
  mayAct: () => boolean
  checkRelated: (runId: string) => boolean
  attemptNumber: (runId: string) => number | undefined
  related: RelatedWork | undefined
}

const stages = {
  queued: 'was queued when last checked.',
  running: 'was running when last checked.',
  draft_ready: 'was available when last checked.',
}

interface RelatedWork {
  runId: string
  stage: keyof typeof stages
}

export function eligibleRelated(progress: NativeInteractiveProgress | undefined): RelatedWork | undefined {
  return progress && (progress.stage === 'queued' || progress.stage === 'running' || progress.stage === 'draft_ready')
    ? { runId: progress.runId, stage: progress.stage }
    : undefined
}

const questionPath = ({ projectId, sessionId, versionId }: RevisionScope) =>
  `/api/v1/projects/${projectId}/explore/sessions/${sessionId}/versions/${versionId}/work-question` as const

function readAvailability(
  scope: Props['scope'],
  conversationId: string,
  relatedRunId: string,
  options: { signal?: AbortSignal; includePassages?: true; passage?: InteractiveWorkPassage | null } = {},
) {
  const search = new URLSearchParams({ conversationId, relatedRunId, manifestSha256: scope.manifestSha256 })
  const { signal, includePassages, passage } = options
  if (includePassages) search.set('includePassages', 'labeled')
  if (passage) {
    search.set('passageMessageId', passage.messageId)
    search.set('passageSourceId', passage.sourceId)
  }
  return callApi(
    `${questionPath(scope)}?${search}`,
    { token: scope.token, method: 'GET', memberRead: true, ...(signal ? { signal } : {}) },
    parseInteractiveWorkAvailability,
  )
}

async function discoverPassages(
  scope: Props['scope'],
  conversationId: string,
  relatedRunId: string,
  signal: AbortSignal,
) {
  try {
    return await readAvailability(scope, conversationId, relatedRunId, { signal, includePassages: true })
  } catch (error) {
    // Older APIs reject the discovery parameter. Their original metadata-only address is still usable.
    if (!(error instanceof ApiError) || error.status !== 400) throw error
    return readAvailability(scope, conversationId, relatedRunId, { signal })
  }
}

const workAvailabilityKey = (at: HeldAt, destination: string, relatedRunId: string | undefined) =>
  ['interactive-question-availability', draftsKey(at), destination, relatedRunId] as const

class WorkAddressRefused extends Error {}

function isWorkAddressRefusal(error: unknown) {
  return (
    error instanceof WorkAddressRefused ||
    (error instanceof ApiError && [401, 403, 404, 410, 422].includes(error.status))
  )
}

function refreshRefusedWorkAddress(query: QueryClient, at: HeldAt, ask: Question) {
  const filter = { queryKey: workAvailabilityKey(at, ask.conversationId, ask.relatedRunId), exact: true } as const
  // Cancel the older projection before replacing it. The next live read alone can restore choices.
  void query.cancelQueries(filter, { revert: false, silent: true })
  query.setQueryData<InteractiveWorkAvailability>(filter.queryKey, { available: false })
  void query.invalidateQueries(filter)
}

export function NativeInteractiveWorkQuestion(props: Props) {
  const { scope, account, related, proof } = props
  const go = useProjectGo()
  const pilot = usePilot()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  if (!CONVERSATIONS || !go || !proof?.viewId || !pilotExplore(pilot?.grant)) return null
  const at: HeldAt = {
    account,
    part: 'managed-explore',
    project: scope.projectId,
    path: ['interactive-work-question', scope.actorId, scope.sessionId, scope.versionId, scope.manifestSha256],
  }
  if (!open && !related && !readWorkDraft(at) && !restoredWorkQuestion(at, scope.manifestSha256)) return null
  return (
    <>
      <button ref={button} className="pill" type="button" onClick={() => setOpen(true)}>
        Ask Sophia about B1 in Work
      </button>
      {open && (
        <QuestionSheet
          key={draftsKey(at)}
          {...props}
          at={at}
          destinationAllowed={(id) => questionInPilot(pilot?.grant, scope, id)}
          destinationCurrent={(id) => questionInPilot(pilot?.current(), scope, id)}
          close={() => setOpen(false)}
          returnTo={() => button.current}
          onSent={(conversationId) => {
            setOpen(false)
            go({ view: 'conversations', conversationId })
          }}
        />
      )}
    </>
  )
}

function questionInPilot(
  grant: NonNullable<ReturnType<typeof usePilot>>['grant'] | undefined,
  scope: Props['scope'],
  id: string,
) {
  if (grant?.kind === 'isolated') return pilotExplore(grant)
  return pilotConversation(grant, scope.projectId, scope.actorId, id)
}

interface SheetProps extends Props {
  at: HeldAt
  destinationAllowed: (id: string) => boolean
  destinationCurrent: (id: string) => boolean
  close: () => void
  returnTo: () => HTMLButtonElement | null
  onSent: (conversationId: string) => void
}

function pilotReceiptUnavailable(error: unknown): error is ApiError {
  if (!(error instanceof ApiError)) return false
  if (error.status === 401 || error.status === 403) return true
  return error.status === 404 && error.code === 'not_found' && error.retry === 'never' && !error.unstructuredHttp
}

async function postQuestion(
  { scope, at, destinationCurrent, mayAct }: SheetProps,
  delivery: QuestionDelivery | null,
  key: string,
  {
    recovering,
    recheckPilot,
    onRefusal,
  }: {
    recovering: boolean
    recheckPilot: (() => void) | undefined
    onRefusal: (ask: Question) => void
  },
) {
  if (!delivery || delivery.key !== key || !ownsWorkQuestion(at, delivery))
    throw new ApiError(0, 'work_question_not_held', 'This tab couldn’t keep the Work question', 'never')
  const body = delivery.ask
  const mayRenew = () => mayAct() && destinationCurrent(body.conversationId)
  const received = await callApi(
    questionPath(scope),
    { token: scope.token, key, body, ...(recheckPilot && { mayRenew }) },
    parseConversationMessageSent,
  ).catch((error: unknown) => {
    if (!ownsWorkQuestion(at, delivery)) throw error
    // A pilot refusal can arrive before receipt lookup and cannot settle an earlier unanswered question.
    if (recovering && recheckPilot && pilotReceiptUnavailable(error)) {
      recheckPilot()
      throw new ApiError(error.status, error.code, error.message, 'same_admission_key', { cause: error })
    }
    if (isWorkAddressRefusal(error)) onRefusal(body)
    throw error
  })
  if (received.sophia !== 'asked' || !received.reply || received.message.text !== body.text)
    throw new Error('Not confirmed. The prototype question receipt didn’t match the request.')
  return received
}

async function checkBeforeSend(
  { scope, proof, checkRelated }: SheetProps,
  ask: Question,
  held: boolean,
  canSend: () => boolean,
) {
  if (!canSend() || !(await proof?.check()) || !canSend()) throw new Error('Prototype access changed')
  // Recovery requests the original receipt under the held key, even if fresh egress is unavailable.
  if (!held) {
    const current = () => checkRelated(ask.relatedRunId)
    const check = () => readAvailability(scope, ask.conversationId, ask.relatedRunId, { passage: ask.passage })
    if (!current()) throw new Error('Work qualification changed')
    if (!(await check()).available) throw new WorkAddressRefused()
    if (!current()) throw new Error('Work qualification changed')
  }
  if (!canSend()) throw new Error('Prototype access changed')
}

interface QuestionState {
  held: Held<Question> | null
  refusal: string | null
  draftRevision: number
}

const EMPTY_QUESTION: QuestionState = { held: null, refusal: null, draftRevision: 0 }

// The signed-in account cache follows a live delivery when the sheet closes or the pilot gate hides it.
function useQuestionState({ at, scope }: SheetProps) {
  const client = useQueryClient()
  const key = ['interactive-work-question', draftsKey(at)] as const
  const { data = EMPTY_QUESTION } = useQuery<QuestionState>({
    queryKey: key,
    queryFn: skipToken,
    initialData: () => ({ ...EMPTY_QUESTION, held: restoredWorkQuestion(at, scope.manifestSha256) }),
    gcTime: Infinity,
  })
  const latest = () => client.getQueryData<QuestionState>(key)
  const update = (change: (state: QuestionState) => QuestionState) =>
    client.setQueryData<QuestionState>(key, (previous) => previous && change(previous))
  return { data, latest, update }
}

type QuestionView = ReturnType<typeof useQuestionState>

function useQuestionWrite(
  props: SheetProps,
  { data: { held, refusal }, update }: QuestionView,
  current: () => boolean,
  onRefusal: (ask: Question) => void,
) {
  const { at } = props
  const pilot = usePilot()
  const delivery = useRef<QuestionDelivery | null>(null)
  const settled = useRef(false)
  const say = (words: string | null) => {
    if (current()) update((state) => ({ ...state, refusal: words }))
  }
  const write = useHeldWrite(
    held,
    (next) => {
      if (!current()) return
      if (next?.sending) {
        delivery.current = beginWorkQuestion(at, next, held)
        settled.current = false
        if (delivery.current) update((state) => ({ ...state, held: next }))
        return
      }
      if (!delivery.current || !settleWorkQuestion(at, delivery.current, next !== null)) return
      settled.current = next === null
      update((state) => ({ ...state, held: next, draftRevision: state.draftRevision + 1 }))
    },
    (key) =>
      postQuestion(props, delivery.current, key, {
        recovering: held !== null,
        recheckPilot: pilot?.grant?.kind === 'signed' ? pilot.recheck : undefined,
        onRefusal,
      }),
    {
      words: refusal,
      onWords: say,
      say: (error) =>
        error.code === 'work_question_not_held'
          ? 'This tab couldn’t keep the question for retry. Nothing was sent.'
          : 'Work didn’t accept the question. Check access to this prototype and conversation.',
    },
    true,
  )
  return { write, say, delivery, settled }
}

function useSend(props: SheetProps, view: QuestionView) {
  const { at, scope, mayAct, onSent } = props
  const query = useQueryClient()
  const mounted = useMounted()
  const generation = useRef(currentGeneration())
  const sending = useRef(false)
  const [checking, setChecking] = useState(false)
  const current = () => generation.current === currentGeneration()
  const onPage = () => mounted.current && current()
  const refresh = (ask: Question) => {
    // The exact projection belongs to the authenticated address. A reopened sheet may already be using it.
    if (current()) refreshRefusedWorkAddress(query, at, ask)
  }
  const {
    data: { held },
    latest,
    update,
  } = view
  const { write, say, delivery, settled } = useQuestionWrite(props, view, current, refresh)
  const maySend = (id: string) => onPage() && mayAct() && props.destinationCurrent(id)
  const finish = (conversationId: string) => {
    const sent = delivery.current
    if (!current() || !settled.current || !sent) return
    const advance = clearSubmittedWorkDraft(at, sent)
    update((state) => ({ ...state, draftRevision: state.draftRevision + 1 }))
    void query.invalidateQueries({ queryKey: listKey(scope.projectId, at.account) })
    void query.invalidateQueries({ queryKey: messagesKey(conversationId, at.account) })
    if (advance && onPage()) onSent(conversationId)
  }
  const send = async (ask: Question) => {
    if (sending.current) return
    sending.current = true
    setChecking(true)
    say(null)
    try {
      await checkBeforeSend(props, ask, !!held, () => maySend(ask.conversationId))
      // A reopened sheet may have pressed while this one was checking the preview or address.
      if (latest()?.held !== held || !(await write.run(ask))) return
      finish(ask.conversationId)
    } catch (error) {
      if (isWorkAddressRefusal(error)) refresh(ask)
      else if (onPage()) say('Work or prototype access changed. Check access before sending again.')
    } finally {
      sending.current = false
      if (mounted.current) setChecking(false)
    }
  }
  return { write, checking, send }
}

function displayedDraft(draft: Draft | null, held: Held<Question> | null) {
  if (!held) return draft ?? { destination: '', text: '', relatedRunId: undefined, passage: null }
  const { conversationId, text, relatedRunId, passage } = held.ask
  return { destination: conversationId, text, relatedRunId, passage }
}

function useDraft({ at, related }: SheetProps, { held, draftRevision }: QuestionState) {
  const [editing, setEditing] = useState<{ draft: Draft | null; revision: number }>(() => ({
    draft: readWorkDraft(at),
    revision: draftRevision,
  }))
  // The field applies keystrokes synchronously. A delivery settlement re-reads the exact tab draft.
  let { draft } = editing
  if (editing.revision !== draftRevision) {
    draft = readWorkDraft(at)
    setEditing({ draft, revision: draftRevision })
  }
  const { destination, text, relatedRunId: savedRunId, passage } = displayedDraft(draft, held)
  const relatedRunId = savedRunId ?? related?.runId
  const currentRelated = related?.runId === relatedRunId ? related : undefined
  const remember = (data: Draft | null) => {
    const next = data?.destination || data?.text ? data : null
    setEditing({ draft: next, revision: draftRevision })
    keepWorkDraft(at, next)
  }
  return {
    draft,
    destination,
    text,
    relatedRunId,
    currentRelated,
    passage,
    choose: (next: string) => relatedRunId && remember({ destination: next, text, relatedRunId, passage }),
    change: (next: string) => relatedRunId && remember({ destination, text: next, relatedRunId, passage }),
    choosePassage: (next: InteractiveWorkPassage | null) =>
      relatedRunId && remember({ destination, text, relatedRunId, passage: next }),
    discard: () => remember(null),
  }
}

function useConversations({ at, scope }: Pick<SheetProps, 'at' | 'scope'>) {
  const conversations = useQuery({
    queryKey: ['interactive-question-conversations', scope.projectId, scope.actorId, at.account],
    queryFn: ({ signal }) => listConversations(scope.token, scope.projectId, signal),
    refetchOnMount: 'always',
    retry: false,
  })
  const readable = conversations.isFetchedAfterMount && conversations.isSuccess
  const exact = readable && conversations.data.projectId === scope.projectId
  const rows = exact && conversations.data.capability.write ? conversations.data.conversations : []
  return { conversations, rows }
}

function qualifiedAddress(read: UseQueryResult<InteractiveWorkAvailability>, ready: boolean) {
  if (ready && read.isFetchedAfterMount && read.isSuccess && read.data.available) return read.data
  return undefined
}

type LabeledPassage = InteractiveWorkPassageChoice & { post: NonNullable<InteractiveWorkPassageChoice['post']> }

function passageState(
  passage: InteractiveWorkPassage | null,
  choices: readonly InteractiveWorkPassageChoice[] | undefined,
) {
  const passages = choices?.filter((item): item is LabeledPassage => !!item.post)
  const selectedPassage = passages?.find((choice) => workPassageKey(choice) === workPassageKey(passage))
  return { passages, selectedPassage, selectionEligible: !passage || !!selectedPassage }
}

function useDestination(
  { at, scope, destinationAllowed }: SheetProps,
  { destination, currentRelated, relatedRunId, passage }: ReturnType<typeof useDraft>,
  locked: boolean,
) {
  const { conversations, rows: candidates } = useConversations({ at, scope })
  const rows = candidates.filter(({ id }) => destinationAllowed(id))
  const picked = rows.some(({ id }) => id === destination)
  const available = useQuery({
    queryKey: workAvailabilityKey(at, destination, relatedRunId),
    queryFn: ({ signal }) => discoverPassages(scope, destination, relatedRunId ?? '', signal),
    enabled: picked && !!currentRelated && !locked,
    refetchOnMount: 'always',
    retry: false,
  })
  const reading = conversations.isFetching || available.isFetching
  const address = qualifiedAddress(available, picked && !reading)
  const selection = passageState(passage, address?.passages)
  return {
    rows,
    ...selection,
    checkedAddress: !!address,
    checkingPassages: reading,
    checkPassages: () => {
      if (picked) void available.refetch()
    },
    ready: !!currentRelated && !!address && selection.selectionEligible,
    status: questionStatus({
      reading,
      readFailed: conversations.isError,
      hasConversations: rows.length > 0,
      sameRelated: !!currentRelated,
      picked,
      unavailable: available.isError || available.data?.available === false,
    }),
  }
}

function describedAttempt(
  runId: string | undefined,
  related: RelatedWork | undefined,
  attemptNumber: Props['attemptNumber'],
) {
  if (!runId) return undefined
  const number = attemptNumber(runId)
  if (number === undefined) return 'Finch B2 attempt number is unavailable.'
  const label = `Finch B2 · Revision attempt ${number}`
  return related ? `${label} ${stages[related.stage]}` : label
}

function questionFromDraft(draft: ReturnType<typeof useDraft>, manifestSha256: string): Question | null {
  const { relatedRunId, destination: conversationId, passage, text } = draft
  return relatedRunId ? { conversationId, manifestSha256, relatedRunId, passage, text: text.trim() } : null
}

function QuestionSheet(props: SheetProps) {
  const { close, returnTo, scope, attemptNumber } = props
  const view = useQuestionState(props)
  const { held } = view.data
  const { write, checking, send } = useSend(props, view)
  const draft = useDraft(props, view.data)
  const { currentRelated, relatedRunId, destination, text } = draft
  const locked = !!held
  const target = useDestination(props, draft, locked)
  const attempt = describedAttempt(relatedRunId, currentRelated, attemptNumber)
  const busy = checking || write.busy
  const ready = !!text.trim() && (locked || target.ready) && !busy && props.destinationAllowed(destination)
  const submit = () => {
    const ask = held?.ask ?? questionFromDraft(draft, scope.manifestSha256)
    if (ask) void send(ask)
  }
  return (
    <NamedWorkQuestionSheet
      id="native-interactive-work-question"
      title="Ask about B1 in Work"
      className="native-interactive-work-question"
      close={() => {
        view.update((state) => ({ ...state, refusal: null }))
        close()
      }}
      returnTo={returnTo}
    >
      <p>You’re viewing Finch B1, version 1.</p>
      {attempt && <p>{attempt}</p>}
      <p>Sophia checks the task stage when preparing the reply.</p>
      <p>The Work question and any reply are visible to project members.</p>
      <QuestionFields {...{ draft, target, locked, busy }} />
      {write.unknown && (
        <p role="status">Send isn’t confirmed. Retrying checks this question in the same Work conversation.</p>
      )}
      {write.refused && <p role="alert">{write.refused}</p>}
      <QuestionActions {...{ draft, locked, busy, ready, submit }} />
    </NamedWorkQuestionSheet>
  )
}

type DraftView = ReturnType<typeof useDraft>

function QuestionFields({
  draft,
  target,
  locked,
  busy,
}: {
  draft: DraftView
  target: ReturnType<typeof useDestination>
  locked: boolean
  busy: boolean
}) {
  const { destination, text, currentRelated, choose, change, passage } = draft
  const readOnly = locked || busy || !currentRelated
  return (
    <>
      <WorkQuestionDestination
        destination={destination}
        rows={target.rows}
        locked={locked}
        fixedDraft={readOnly || Boolean(destination && (text || passage))}
        choose={choose}
      />
      <PassagePicker {...{ draft, target, locked, readOnly }} />
      <label className="work-passage-field">
        Your question
        <textarea
          value={text}
          onChange={(event) => change(event.target.value)}
          rows={4}
          maxLength={4000}
          readOnly={readOnly}
        />
      </label>
      {!locked && target.status && <p role="status">{target.status}</p>}
    </>
  )
}

function postLabel({ post }: LabeledPassage) {
  const postNumber = `Work post ${post.number}`
  return post.postedBy ? `${postNumber} · Posted by ${post.postedBy}` : postNumber
}

function choiceLabel(choice: LabeledPassage) {
  const { text } = choice
  const words = Array.from(text)
  const excerpt = words.length > 96 ? `${words.slice(0, 96).join('')}…` : text
  return `${postLabel(choice)} · ${excerpt}`
}

function passageNotice(target: ReturnType<typeof useDestination>) {
  if (target.checkingPassages) return 'Checking the selected Work passage…'
  if (target.passages) return 'This passage is no longer available. Choose an eligible passage or No source passage.'
  return 'The selected Work passage could not be checked. Check again or choose No source passage.'
}

function emptyPassageNotice(target: ReturnType<typeof useDestination>) {
  if (target.passages) return 'No eligible shared passage is available here.'
  if (target.checkedAddress) return 'Shared passage selection is unavailable here.'
  return 'No source passage is attached.'
}

function chooseFromWorkPassages(
  choose: DraftView['choosePassage'],
  passages: readonly InteractiveWorkPassageChoice[] | undefined,
  value: string,
) {
  if (!value) {
    choose(null)
    return
  }
  const choice = passages?.find((item) => workPassageKey(item) === value)
  if (choice) choose({ messageId: choice.messageId, sourceId: choice.sourceId })
}

function SelectedPassage({
  passage,
  target,
  readOnly,
}: {
  passage: InteractiveWorkPassage | null
  target: ReturnType<typeof useDestination>
  readOnly: boolean
}) {
  if (!passage) return null
  const { selectedPassage, checkingPassages, checkPassages } = target
  if (selectedPassage)
    return (
      <figure className="interactive-work-excerpt">
        <figcaption>{postLabel(selectedPassage)}</figcaption>
        <blockquote>{selectedPassage.text}</blockquote>
      </figure>
    )
  return (
    <>
      <p role="status">{passageNotice(target)}</p>
      <button className="text-button" type="button" disabled={readOnly || checkingPassages} onClick={checkPassages}>
        Check Work passage again
      </button>
    </>
  )
}

function PassagePicker({
  draft,
  target,
  locked,
  readOnly,
}: {
  draft: DraftView
  target: ReturnType<typeof useDestination>
  locked: boolean
  readOnly: boolean
}) {
  const { passage, choosePassage } = draft
  const { passages, selectedPassage } = target
  if (locked)
    return <p>{passage ? 'Retry keeps the original shared Work passage.' : 'No source passage is attached.'}</p>
  if (!passage && !passages?.length) return <p>{emptyPassageNotice(target)}</p>

  return (
    <>
      <label className="work-passage-field">
        Shared Work passage
        <select
          value={workPassageKey(passage)}
          disabled={readOnly}
          onChange={(event) => chooseFromWorkPassages(choosePassage, passages, event.target.value)}
        >
          <option value="">No source passage</option>
          {passage && !selectedPassage && <option value={workPassageKey(passage)}>Previously selected passage</option>}
          {passages?.map((choice) => (
            <option key={workPassageKey(choice)} value={workPassageKey(choice)}>
              {choiceLabel(choice)}
            </option>
          ))}
        </select>
      </label>
      <SelectedPassage {...{ passage, target, readOnly }} />
    </>
  )
}

function QuestionActions({
  draft,
  locked,
  busy,
  ready,
  submit,
}: {
  draft: DraftView
  locked: boolean
  busy: boolean
  ready: boolean
  submit: () => void
}) {
  return (
    <>
      <button className="pill primary" type="button" disabled={!ready} onClick={submit}>
        {busy ? 'Checking and sending…' : locked ? 'Retry Send' : 'Send question'}
      </button>
      {!locked && draft.draft && (
        <button className="text-button" type="button" disabled={busy} onClick={draft.discard}>
          Discard draft
        </button>
      )}
    </>
  )
}

function questionStatus({
  reading,
  readFailed,
  hasConversations,
  sameRelated,
  picked,
  unavailable,
}: {
  reading: boolean
  readFailed: boolean
  hasConversations: boolean
  sameRelated: boolean
  picked: boolean
  unavailable: boolean
}) {
  if (!sameRelated)
    return 'This question’s related revision is unavailable. Reopen B1 to check it, or discard the draft.'
  if (reading) return 'Checking Work access…'
  if (readFailed) return 'Work conversations couldn’t be read. Reopen this question to check access again.'
  if (!hasConversations) return 'No existing Work conversation is available.'
  if (picked && unavailable)
    return 'This conversation can’t receive a question about this prototype. Reopen the sheet to check access again.'
  return null
}
