import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { StaticDesignWorkAvailability, StaticDesignWorkQuestion } from '@sophia/contracts'
import { parseConversationMessageSent } from '@sophia/contracts/validate'
import { ApiError, callApi } from '../../api/client.ts'
import { listConversations } from '../../api/conversations.ts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { keepHeld, keepTabDrafts, readHeld, readTabDrafts, type HeldAt } from '../../app/held-in-tab.ts'
import { Sheet } from '../../app/Sheet.tsx'
import { isTopDialog } from '../../app/useDialog.ts'
import { CONVERSATIONS } from '../../app/vision.ts'
import { listKey, messagesKey } from '../conversations/conversation-list.ts'
import { useHeldWrite, type Held } from '../conversations/held-write.ts'
import { currentGeneration } from '../conversations/talk-store.ts'
import { useProjectGo } from '../studio/project-go.tsx'

interface Props {
  projectId: string
  requestId: string
  versionId: string | null
  versionNumber?: number | undefined
  identity: Identity
  visible: boolean
}

type QuestionPath = `/api/v1/projects/${string}/native-static-designs/${string}/question`

function restored(at: HeldAt, versionId: string | null): Held<StaticDesignWorkQuestion> | null {
  const value = readHeld(at)
  if (typeof value !== 'object' || value === null) return null
  const key: unknown = Reflect.get(value, 'key')
  const ask: unknown = Reflect.get(value, 'ask')
  if (typeof key !== 'string' || typeof ask !== 'object' || ask === null) return null
  const text: unknown = Reflect.get(ask, 'text')
  const conversationId: unknown = Reflect.get(ask, 'conversationId')
  const relatedRevisionId: unknown = Reflect.get(ask, 'relatedRevisionId')
  if (
    typeof conversationId !== 'string' ||
    typeof text !== 'string' ||
    (relatedRevisionId !== null && typeof relatedRevisionId !== 'string') ||
    Reflect.get(ask, 'viewedVersionId') !== versionId
  )
    return null
  return { key, ask: { conversationId, viewedVersionId: versionId, relatedRevisionId, text }, sending: false }
}

function availability(value: unknown): StaticDesignWorkAvailability {
  if (typeof value !== 'object' || value === null) throw new Error('Design question availability was unreadable')
  const available: unknown = Reflect.get(value, 'available')
  const relatedRevisionId: unknown = Reflect.get(value, 'relatedRevisionId')
  if (typeof available !== 'boolean' || (relatedRevisionId !== undefined && typeof relatedRevisionId !== 'string'))
    throw new Error('Design question availability was unreadable')
  return available && typeof relatedRevisionId === 'string' ? { available, relatedRevisionId } : { available }
}

export function NativeDesignWorkQuestion(props: Props) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const go = useProjectGo()
  if (!props.visible || !go || !CONVERSATIONS) return null
  const scope = JSON.stringify([props.projectId, props.requestId, props.versionId, 'ask-in-work'])
  const at: HeldAt = { account: accountOf(props.identity), part: 'native-static-design', project: scope }
  const close = () => setOpen(false)
  const label = 'Ask Sophia about this design'
  return (
    <>
      <button
        ref={button}
        className="text-button native-design-work-ask"
        type="button"
        aria-label={label}
        onClick={() => setOpen(true)}
      >
        {props.versionId ? 'Ask' : label}
      </button>
      {open && (
        <QuestionSheet
          key={JSON.stringify([at.account, scope])}
          {...props}
          at={at}
          close={close}
          returnTo={() => button.current}
        />
      )}
    </>
  )
}

interface SheetProps extends Props {
  at: HeldAt
  close: () => void
  returnTo: () => HTMLButtonElement | null
}

interface Draft {
  destination: string
  text: string
  relatedRevisionId?: string | null | undefined
}

const emptyDraft: Draft = { destination: '', text: '' }

function readDraft(at: HeldAt): Draft {
  const saved = readTabDrafts(at)
  if (typeof saved !== 'object' || saved === null) return emptyDraft
  const destination: unknown = Reflect.get(saved, 'destination')
  const text: unknown = Reflect.get(saved, 'text')
  const revision: unknown = Reflect.get(saved, 'relatedRevisionId')
  if (typeof destination !== 'string' || typeof text !== 'string') return emptyDraft
  const relatedRevisionId = typeof revision === 'string' || revision === null ? revision : undefined
  return { destination, text, relatedRevisionId }
}

function keepDraft(at: HeldAt, draft: Draft) {
  keepTabDrafts(at, draft.destination || draft.text ? draft : null)
}

function useWorkQuestionAvailability(
  { projectId, requestId, versionId, identity, at }: SheetProps,
  destination: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['design-question-availability', projectId, requestId, versionId, destination, at.account],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({ conversationId: destination })
      if (versionId) query.set('viewedVersionId', versionId)
      return callApi(
        `${questionPath(projectId, requestId)}?${query}`,
        { token: identity.token, method: 'GET', signal, memberRead: true },
        availability,
      )
    },
    enabled,
    refetchOnMount: 'always',
    retry: false,
  })
}

function useAuthorizedWorkConversations({ projectId, identity, at }: SheetProps) {
  const conversations = useQuery({
    queryKey: ['design-question-conversations', projectId, at.account],
    queryFn: ({ signal }) => listConversations(identity.token, projectId, signal),
    refetchOnMount: 'always',
    retry: false,
  })
  const writable = conversations.isFetchedAfterMount && conversations.isSuccess && conversations.data.capability.write
  const rows = writable ? conversations.data.conversations : []
  return { conversations, rows }
}

function useDestination(props: SheetProps, destination: string, locked: boolean) {
  const { conversations, rows } = useAuthorizedWorkConversations(props)
  const selected = rows.find((row) => row.id === destination)
  const status = useWorkQuestionAvailability(props, destination, !!selected && !locked)
  const ready = !!selected && status.isFetchedAfterMount && status.isSuccess && status.data.available
  const unavailable = !!selected && !locked && (status.isError || (status.isSuccess && !status.data.available))
  return {
    conversations,
    rows,
    selected,
    ready,
    unavailable,
    relatedRevisionId: ready ? (status.data.relatedRevisionId ?? null) : null,
  }
}

function useQuestionDraft(props: SheetProps, held: Held<StaticDesignWorkQuestion> | null) {
  const { at } = props
  const [draft, setDraft] = useState(() => readDraft(at))
  const destination = held?.ask.conversationId ?? draft.destination
  const text = held?.ask.text ?? draft.text
  const data = useDestination(props, destination, !!held)
  useEffect(() => {
    if (held || !data.ready || draft.relatedRevisionId !== undefined) return
    const bound = { ...draft, relatedRevisionId: data.relatedRevisionId }
    keepDraft(at, bound)
    setDraft(bound)
  }, [held, data.ready, data.relatedRevisionId, draft, at])
  const remember = (next: Draft) => {
    keepDraft(at, next)
    setDraft(next)
  }
  const remembered = draft.relatedRevisionId === undefined ? data.relatedRevisionId : draft.relatedRevisionId
  const relatedRevisionId = held ? held.ask.relatedRevisionId : remembered
  const scopeChanged = !held && data.ready && relatedRevisionId !== data.relatedRevisionId
  return {
    destination,
    text,
    data,
    relatedRevisionId,
    scopeChanged,
    choose: (next: string) =>
      remember({ destination: next, text, relatedRevisionId: text ? draft.relatedRevisionId : undefined }),
    change: (next: string) => remember({ destination, text: next, relatedRevisionId: draft.relatedRevisionId }),
    discard: () => remember(emptyDraft),
  }
}

const questionPath = (projectId: string, requestId: string): QuestionPath =>
  `/api/v1/projects/${projectId}/native-static-designs/${requestId}/question`

function writeFailure(error: ApiError): string {
  if (error.code === 'work_question_not_held') return 'This tab couldn’t keep the question for retry. Nothing was sent.'
  if (error.status === 403)
    return 'Work can’t answer about this design now. Check the selected version and available resource.'
  return 'The question couldn’t be sent. Check the Work conversation and try again.'
}

function useQuestionSend({ projectId, requestId, versionId, identity, at, close }: SheetProps) {
  const go = useProjectGo()
  const query = useQueryClient()
  const [held, setHeld] = useState(() => restored(at, versionId))
  const [refusal, setRefusal] = useState<string | null>(null)
  const sending = useRef(false)
  const generation = useRef(currentGeneration())
  const live = useRef(false)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])

  const hold = (next: Held<StaticDesignWorkQuestion> | null) => {
    if (generation.current !== currentGeneration()) return
    keepHeld(at, next)
    if (live.current) setHeld(next)
  }
  const write = useHeldWrite(
    held,
    hold,
    (key, body) => {
      if (restored(at, versionId)?.key !== key) {
        throw new ApiError(0, 'work_question_not_held', 'The Work question could not be kept', 'never')
      }
      return callApi(
        questionPath(projectId, requestId),
        { token: identity.token, key, body },
        parseConversationMessageSent,
      )
    },
    { words: refusal, onWords: setRefusal, say: writeFailure },
    true,
  )

  const send = async (ask: StaticDesignWorkQuestion) => {
    if (sending.current) return
    sending.current = true
    try {
      if (!(await write.run(ask))) return
      if (generation.current === currentGeneration()) keepTabDrafts(at, null)
      void query.invalidateQueries({ queryKey: listKey(projectId, at.account) })
      void query.invalidateQueries({ queryKey: messagesKey(ask.conversationId, at.account) })
      if (live.current) {
        close()
        go?.({ view: 'conversations', conversationId: ask.conversationId })
      }
    } finally {
      sending.current = false
    }
  }
  return { held, write, send }
}

type Destinations = ReturnType<typeof useDestination>

function Destination({
  destination,
  choose,
  locked,
  data,
}: {
  destination: string
  choose: (value: string) => void
  locked: boolean
  data: Destinations
}) {
  if (locked) return <p>{data.selected?.title ?? 'Previously selected Work conversation'}</p>
  return (
    <label className="work-passage-field">
      Existing Work conversation
      <select value={destination} onChange={(event) => choose(event.target.value)}>
        <option value="">Choose a conversation</option>
        {destination && !data.selected && <option value={destination}>Previously selected Work conversation</option>}
        {data.rows.map((row) => (
          <option key={row.id} value={row.id}>
            {row.title}
          </option>
        ))}
      </select>
    </label>
  )
}

function QuestionStatus({
  data,
  locked,
  scopeChanged,
}: {
  data: Destinations
  locked: boolean
  scopeChanged: boolean
}) {
  if (scopeChanged)
    return <p role="status">The draft’s approved context has changed. Discard it to start a new question.</p>
  if (data.conversations.isError) return <p role="status">Work conversations couldn’t be read.</p>
  if (data.conversations.isSuccess && data.rows.length === 0 && !locked)
    return <p role="status">No existing Work conversation is available.</p>
  if (data.unavailable)
    return <p role="status">An approved Work reply resource or the design evidence is unavailable.</p>
  return null
}

function subjectName(
  versionId: string | null,
  versionNumber: number | undefined,
  relatedRevisionId: string | null,
): string {
  if (!versionId) return 'About the accepted Brief, its approved sources and this design’s current stage.'
  const which = versionNumber ? `version ${versionNumber}` : 'the version you were viewing'
  return relatedRevisionId
    ? `About ${which}, its approved sources and the stage of its approved revision.`
    : `About ${which}, its approved sources and the original design’s stage.`
}

function closeQuestionOnEscape(event: KeyboardEvent<HTMLDivElement>, close: () => void) {
  if (
    event.key !== 'Escape' ||
    event.defaultPrevented ||
    !(event.target instanceof Node) ||
    !event.currentTarget.contains(event.target) ||
    !isTopDialog(event.currentTarget)
  )
    return
  // React bubbles keys from the portal into the Brief. Give this Escape to the active sheet only.
  event.preventDefault()
  event.stopPropagation()
  close()
}

function QuestionSheet(props: SheetProps) {
  const { close, returnTo, versionId, versionNumber } = props
  const { held, write, send } = useQuestionSend(props)
  const { destination, text, data, relatedRevisionId, scopeChanged, choose, change, discard } = useQuestionDraft(
    props,
    held,
  )
  const locked = !!held
  const ready = (locked || (data.ready && !scopeChanged)) && !!text.trim() && !write.busy
  const submit = () =>
    ready &&
    void send({ conversationId: destination, viewedVersionId: versionId, relatedRevisionId, text: text.trim() })
  const button = write.busy ? 'Sending…' : write.unknown ? 'Retry Send' : 'Send question'
  return createPortal(
    <Sheet
      title="Ask about this design in Work"
      id="native-design-work-question"
      onClose={close}
      returnTo={returnTo}
      onKeyDown={(event) => closeQuestionOnEscape(event, close)}
    >
      <p>{subjectName(versionId, versionNumber, relatedRevisionId)}</p>
      <p>The Work conversation and any reply are visible to project members.</p>
      <Destination {...{ destination, choose, locked, data }} />
      <label className="work-passage-field">
        Your question
        <textarea
          value={text}
          onChange={(event) => change(event.target.value)}
          rows={4}
          maxLength={4000}
          readOnly={locked}
        />
      </label>
      <QuestionStatus {...{ data, locked, scopeChanged }} />
      {write.unknown && (
        <p role="status">Send isn’t confirmed. Retrying checks this question in the same Work conversation.</p>
      )}
      {write.refused && <p role="alert">{write.refused}</p>}
      <button className="pill primary" type="button" disabled={!ready} onClick={submit}>
        {button}
      </button>
      {!locked && (destination || text) && (
        <button className="text-button" type="button" onClick={discard}>
          Discard draft
        </button>
      )}
    </Sheet>,
    document.body,
  )
}
