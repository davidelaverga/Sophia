// Several conversations, one project (docs/plans/project-conversations.md, Davide's chapter 2): the project's text
// conversations, newest activity first, each with its own history; the one open beside them; and the project's
// context, the same for all of them. Members start one (New conversation) and continue one; viewers read
// (docs/plans/project-conversation-writes.md). The API's A33 (CON-01) answers, or the fixture pages with its shapes;
// the list says what this reader may do there now (`capability`), and every write is checked again when made.
// In three panes (docs/plans/conversations-panes.md): the list, the open one, its context. Under 1180 px the context is
// a panel «Context» opens; on a phone one screen shows at a time, the list or the conversation.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { Membership, WorkspaceActionReadinessV1 } from '@sophia/contracts'
import { Button, Icon } from '@sophia/ui'
import {
  getConversationMessages,
  listConversations,
  type ConversationAsk,
  type ConversationList,
  type ConversationReply,
  type ConversationStarted,
  type ConversationSummary,
  type MessageAsk,
} from '../../api/conversations.ts'
import { ApiError } from '../../api/client.ts'
import { useCommands } from '../../app/useCommands.ts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { modalOnScreen } from '../../app/shortcuts.ts'
import { WIDE } from '../../app/useMedia.ts'
import { Waiting } from '../../app/Waiting.tsx'
import { byActivity, listKey, messagesKey, newestWords, type ThreadHeld } from './conversation-list.ts'
import { workReadiness } from './WorkRecipient.tsx'
import { Rows } from './ConversationRows.tsx'
import { isAddressedWrite, type Held } from './held-write.ts'
import { HeldRetryRefusal } from './HeldConversationRetry.tsx'
import { HeldStartRetry, NewConversation } from './NewConversation.tsx'
import type { SelectedWorkPassage } from '../artifacts/PassageBar.tsx'
import { pilotConversation, simulatedWork, useCreativeFlowPilot } from '../../app/creative-flow-pilot.ts'
import { retainedB2Enabled } from './RetainedB2.tsx'
import { FINCH_WORK_REPLY_READY, finchDiscovery, sameFinchWork, workReplyReadiness } from './finch-work-reply.ts'
import { ADDRESSED_CONVERSATION_INPUTS } from '../../app/vision.ts'
import { WorkPassageQuestion } from './WorkPassageQuestion.tsx'
import { ContextToggle, OpenConversation } from './OpenConversation.tsx'
import { ProjectContext } from './ProjectContext.tsx'
import { listWithout, type Erase } from './EraseHere.tsx'
import {
  goneFrom,
  keepsFor,
  fenceLifts,
  liftFence,
  START,
  awaiting,
  useKept,
  withConversationDraft,
  withDraftMentions,
  withStartArtifact,
  withEntry,
  withErasure,
  withFound,
  withListed,
  withDenied,
  withFence,
  withStanding,
  withoutConversation,
  type Kept,
} from './talk-store.ts'
import { useReadAgain } from './useReadAgain.ts'
import { landed, newestRead, putStarted, releasable, setListsData, shownList, startHeld } from './list-data.ts'
import { keepWithdrawnPurged, listReadSetsOut, orderNow, type ListRead } from './withdrawn-purge.ts'
import { Probes } from './probes.ts'
import { useArrival } from '../studio/project-go.tsx'
import { CONVERSATION, showInAddress } from '../resources/link.ts'
import { useAddressed } from '../resources/useAddressed.ts'
import { fitQuestion } from './new-conversation.ts'
import './conversations.css'

/**
 * The new conversation's form on a question, Sophia asked; a form whose words are on their way keeps them. Words longer
 * than a question may be are cut at a word to fit, with an ellipsis (Codex on #267).
 */
function beginOn(talk: ReturnType<typeof useTalk>, question: string) {
  const title = fitQuestion(question)
  talk.change((k) => {
    if (startHeld(k.start)) return k
    const general = withStartArtifact(k, null)
    const withoutRecipients = withDraftMentions(general, START, null, [])
    return { ...withoutRecipients, start: { ...general.start, fields: { title, text: '', askSophia: true } } }
  })
}

/** Newest activity first, sorted once per answer, with what the reader may do there. */
const sorted = (answer: ListRead) => ({
  all: byActivity(answer.conversations),
  // Where in this view's order the read set out (withdrawn-purge.ts): none noted, before everything.
  readFrom: answer.readFrom ?? 0,
  // The API lists the newest only, and says so (`more`): older ones exist that this list can't open.
  more: answer.more,
  capability: answer.capability,
  notice: answer.policy?.notice ?? null,
})

interface Props {
  projectId: string
  identity: Identity
  membership: Membership | undefined
  /** The project's feed position: the context is read again as it moves. */
  cursor: string | undefined
}

/** Which pane a phone shows: the form or the open conversation where either is, else the list. */
const screenOf = (open: boolean, starting: boolean, screen: 'list' | 'thread') =>
  starting ? 'thread' : open ? screen : 'list'

/**
 * Who reads here: their id, and whether they write. Unknown until both the membership and the list are read (neither,
 * meanwhile): a member writes only where the project's conversations are on (`capability.write`).
 */
const readerOf = (membership: Membership | undefined, write: boolean | undefined) => ({
  me: membership?.actorId ?? '',
  writer: membership && write !== undefined ? membership.role !== 'viewer' && write : undefined,
})

const canRecoverHeld = (
  membership: Membership | undefined,
  state: ConversationList['capability']['state'] | undefined,
  settled: boolean,
) => settled && state === 'read_only' && (membership?.role === 'admin' || membership?.role === 'editor')

/** The project's refusal (403): the reader isn't a current member of it. */
const isRefusal = (err: unknown) => err instanceof ApiError && err.code === 'forbidden'

/** A read whose latest answer is the project's refusal, until a read since answers (r4239350130). */
const refusedRead = (read: { isError: boolean; error: unknown }) => read.isError && isRefusal(read.error)

/** The project's conversations, newest activity first, read again as the feed moves. */
function useList(projectId: string, identity: Identity, cursor: string | undefined) {
  const { change } = useTalk(projectId, identity)
  const list = useQuery({
    queryKey: listKey(projectId, accountOf(identity)),
    // Where in this view's order the read set out: a withdrawal seen after it may be one it didn't know.
    queryFn: ({ signal }) => {
      const readFrom = listReadSetsOut()
      // Refused (403, known from the status alone): fenced as the client learns it, before the query tells the view a
      // task later, so no frame between shows what it held (R-REFUSAL-MEASURE-01).
      return listConversations(identity.token, projectId, signal).then(
        (answer) => ({ ...answer, readFrom }),
        (error: unknown) => {
          if (isRefusal(error)) change((k) => withFence(k, orderNow()))
          throw error
        },
      )
    },
    select: sorted,
    // Refused, it is not asked again: what it held never shows meanwhile (PR #199 r4239350130).
    retry: (failures, err) => failures < 1 && !isRefusal(err),
  })
  useReadAgain(cursor, list.refetch)
  // What a thread read here learns withdrawn leaves the list reads as cached, for as long as the cache lives.
  const queryClient = useQueryClient()
  useEffect(() => {
    keepWithdrawnPurged(queryClient.getQueryCache())
  }, [queryClient])
  // Read, and not being read again: what it holds is the list as it is now.
  return {
    list,
    all: list.data?.all ?? [],
    more: list.data?.more === true,
    capability: list.data?.capability,
    notice: list.data?.notice ?? null,
    readFrom: list.data?.readFrom ?? 0,
    settled: list.isSuccess && !list.isFetching,
    /** Its latest read refused (403), until a read since answers: what it held from before shows nowhere. */
    refused: refusedRead(list),
    /** Read, as it is now, and holding every conversation (no `more`): one missing from it is gone. */
    whole: list.isSuccess && !list.isFetching && !list.data.more,
  }
}

/**
 * The list as read, and what this reader may do with it: who they are, whether they write, what Sophia answers here,
 * and the saved-text notice (before their first message in the project; after it, in the context's help).
 */
function useReader(projectId: string, identity: Identity, membership: Membership | undefined, cursor?: string) {
  const read = useList(projectId, identity, cursor)
  const { capability, notice, all } = read
  const { me, writer } = readerOf(membership, capability?.write)
  const wrote = all.some((c) => c.contributors.some((p) => p.actorId === me))
  return {
    ...read,
    me,
    writer,
    adminWriter: membership?.role === 'admin' && writer === true,
    recoverHeld: canRecoverHeld(membership, capability?.state, read.settled),
    firstNotice: wrote ? null : notice,
    readiness: workReadiness(read.settled, capability?.ask === 'available', capability?.askReason ?? null),
    moderate: capability?.moderate === true,
  }
}

/**
 * What this view keeps for the project and account (useTalk), and the list as shown with it: as read, with a start that
 * landed here held back and that a list of the newest only leaves out (list-data `shownList`). Fenced (talk-store
 * `fence`: a read within the project refused, the list's own included, and no list read set out since has answered),
 * none at all: no row, and so no thread or summary, cached or not, nor Start, until one does, which lifts it (PR #199
 * r4238709217, r4239350130).
 */
function useShown(
  projectId: string,
  identity: Identity,
  reader: { all: readonly ConversationSummary[]; more: boolean; readFrom: number; refused: boolean },
) {
  const talk = useTalk(projectId, identity)
  // The list read itself refused: fenced from the render its answer comes in, and kept so before the browser paints,
  // until a list read set out since answers (PR #199 r4239350130).
  const { change } = talk
  useLayoutEffect(() => {
    if (reader.refused) change((k) => withFence(k, orderNow()))
  }, [reader.refused, change])
  const fenced = reader.refused || (talk.kept.fence !== null && !fenceLifts(talk.kept, reader.readFrom))
  return { talk, fenced, all: fenced ? NONE : shownList(reader.all, talk.kept, reader.more) }
}

/** No conversation shown (fenced). */
const NONE: readonly ConversationSummary[] = []

/** The new conversation's question, focused two frames on: after a closing sheet hands the focus back to its opener. */
const focusQuestion = () =>
  requestAnimationFrame(() =>
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.conv-new .conv-question input')?.focus()),
  )

/** What another view asked Conversations to open (project-go.tsx): a conversation, or words to ask Sophia. */
function useArrivals(
  ask: (id: string) => void,
  writer: boolean | undefined,
  talk: ReturnType<typeof useTalk>,
  start: ReturnType<typeof useStart>,
  screen: { show: () => void; back: () => void },
) {
  const [passage, setPassage] = useState<{ conversationId: string; source: SelectedWorkPassage } | null>(null)
  // One asked for from elsewhere (a report's source, project-go.tsx): open, and shown on a phone too. Words to ask Sophia
  // (a search that found nothing) open the new conversation's form with them, for a member; a viewer sees the list.
  useArrival('conversations', (to) => {
    // Words to ask wait for the membership: a member gets the form, a confirmed viewer the list (Codex on #267).
    if ('ask' in to && writer === undefined) return false
    if (!('ask' in to)) {
      if (to.passage) {
        start.close()
        setPassage({ conversationId: to.conversationId, source: to.passage })
      }
      ask(to.conversationId)
    } else if (writer) {
      beginOn(talk, to.ask)
      if (!start.starting) start.toggle()
      // Already open, the form is not mounted anew, so its own focus does not run: its question takes the focus, after
      // the sheet that asked has given its own back (Codex on #267).
      else focusQuestion()
    }
    // A viewer's words to ask: the list, as promised, on a phone too, from a conversation already open there (Codex
    // on #267 and #276); shown, a phone would take them into the newest conversation.
    if (!('ask' in to) || writer) screen.show()
    else screen.back()
    return undefined
  })
  return { passage, closePassage: () => setPassage(null) }
}

export function ConversationsView({ projectId, identity, membership, cursor }: Props) {
  const reader = useReader(projectId, identity, membership, cursor)
  const { talk, all, fenced } = useShown(projectId, identity, reader)
  const { list, capability, notice, settled, me, writer } = reader
  const { open, choose, ask, missing, picked, waiting } = useChosen(all, settled)
  const panes = usePanes()
  const erased = useErased(talk, panes, { ...reader, seen: list.isSuccess, projectId }, identity)
  const feedAt = useLatest(cursor)
  const start = useStart(projectId, identity, feedAt, talk, (id) => {
    erased.clear()
    choose(id)
    panes.show()
  })
  useStanding(projectId, identity, talk, reader, start.land)
  const { passage, closePassage } = useArrivals(ask, writer, talk, start, panes)
  // The one open, unless the form for a new one is in its place; neither while fenced (its fields kept meanwhile).
  const starting = writer === true && start.starting
  const shown = starting ? undefined : open
  useInAddress({ shown, picked, screen: panes.screen, waiting, starting }, ask, panes.show)
  const openOne = useOpenOne(all, { start, erased, choose, panes })
  return (
    <section
      ref={panes.view}
      className="conversations"
      data-screen={screenOf(Boolean(shown), starting && !fenced, panes.screen)}
      data-context={panes.context || undefined}
      aria-labelledby="conversations-title"
    >
      <ListPane
        reader={accountOf(identity)}
        read={list}
        openId={shown?.id}
        more={newestRead(reader)}
        erased={erased.said}
        {...{ projectId, all, me, missing, capability, fenced }}
        start={writer && !fenced ? start : null}
        retryStart={reader.recoverHeld ? start.form : null}
        identity={identity}
        // With no conversation open (none yet, or the form for a new one), «Context» is the list's.
        context={shown ? null : { open: panes.context, toggle: panes.toggleContext, ref: panes.toggle }}
        onOpen={openOne}
      />
      <Middle
        shown={shown}
        {...{ projectId, identity, cursor, reader, talk, start, panes, fenced }}
        settle={erased.gone}
        existing={{ all, open: (id) => openOne(id, true) }}
      />
      <ProjectContext
        {...{ projectId, identity, cursor, notice, ...useContextFence(projectId, identity, talk, panes, fenced) }}
        conversation={shown}
        erase={reader.moderate ? eraseOf(projectId, identity, erased, talk) : null}
        opened={panes.context}
        onClose={panes.closeContext}
      />
      {panes.context && <div className="conv-scrim" aria-hidden onClick={panes.closeContext} />}
      <PassageArrival {...{ projectId, identity, shown, passage, fenced, reader, talk, onClose: closePassage }} />
    </section>
  )
}

function PassageArrival(props: {
  projectId: string
  identity: Identity
  shown: ConversationSummary | undefined
  passage: NonNullable<ReturnType<typeof useArrivals>['passage']> | null
  fenced: boolean
  reader: ReturnType<typeof useReader>
  talk: ReturnType<typeof useTalk>
  onClose: () => void
}) {
  const { shown, passage, fenced, reader, talk, projectId, identity, onClose } = props
  if (fenced || !shown || passage?.conversationId !== shown.id) return null
  return (
    <WorkPassageQuestion
      {...{ projectId, identity, onClose }}
      conversation={shown}
      passage={passage.source}
      canSend={reader.writer === true && reader.list.isSuccess}
      {...talk.of(shown.id)}
    />
  )
}

/**
 * The way to open one: a row, the form's «Already asked here», or the palette. Each conversation the list shows is a
 * command, «Open conversation: <title>», with no key (palette-conversations.md): offered once what is typed names it,
 * as projects are, so a long list never crowds the blank palette. None while fenced: the list shown is empty then.
 */
function useOpenOne(
  all: readonly ConversationSummary[],
  to: {
    start: ReturnType<typeof useStart>
    erased: ReturnType<typeof useErased>
    choose: (id: string) => void
    panes: ReturnType<typeof usePanes>
  },
) {
  // Opened from the form (the same question), its title takes the focus the form had (Codex on #266).
  const open = (id: string, fromForm = false) => {
    to.start.close()
    to.erased.clear()
    to.choose(id)
    to.panes.show()
    if (fromForm) to.start.arrive(id)
  }
  useCommands(
    all.map((c) => ({
      id: `conversation:${c.id}`,
      words: `Open conversation: ${c.title}`,
      group: 'go' as const,
      typed: true,
      run: () => open(c.id),
    })),
  )
  return open
}

interface MiddleProps {
  shown: ConversationSummary | undefined
  projectId: string
  identity: Identity
  cursor: string | undefined
  reader: ReturnType<typeof useReader>
  talk: ReturnType<typeof useTalk>
  start: ReturnType<typeof useStart>
  panes: ReturnType<typeof usePanes>
  settle: (id: string) => void
  /** Fenced: no conversation, and no form for a new one, until a list read since answers (r4239350130). */
  fenced: boolean
  /** The conversations shown, and the way to one, for the form's «Already asked here» (docs/plans/same-question.md). */
  existing: { all: readonly ConversationSummary[]; open: (id: string) => void }
}

function heldFinchWork(
  talk: MiddleProps['talk'],
  work: { actorId: string; projectId: string; conversationId: string },
): boolean {
  return sameFinchWork(talk.kept.holds[work.conversationId]?.ask.finchReplyScope, work)
}

function useFinchReplyScope(props: MiddleProps) {
  const { shown, projectId, identity, reader, talk } = props
  const reason = reader.capability?.askReason
  const ready = reason === FINCH_WORK_REPLY_READY
  const work = shown?.id ?? ''
  const recovering = heldFinchWork(talk, { actorId: reader.me, projectId, conversationId: work })
  const { finchScope, review, checking, recover } = finchDiscovery({
    reason,
    recovering,
    active: !props.fenced && reader.settled,
    reviewEnabled: retainedB2Enabled,
    adminWriter: reader.adminWriter,
    selected: !!shown && !props.start.starting,
  })
  const pilot = useCreativeFlowPilot(identity, projectId, checking, true)
  const authorized = pilotConversation(pilot.grant, projectId, reader.me, work)
  const current = () => pilotConversation(pilot.current(), projectId, reader.me, work)
  return {
    finchScope,
    readiness: workReplyReadiness(reader.readiness, finchScope, authorized && ready),
    retainedB2: authorized && review ? current : undefined,
    mayAskFinch: authorized && ready ? current : undefined,
    mayRecoverFinch: recover ? current : undefined,
  }
}

function startFieldsForScope(form: ReturnType<typeof useStart>['form'], finchScope: boolean) {
  const { fields, held, artifactVersionId } = form
  const freshTeamStart = finchScope && !held && !artifactVersionId && !fields.title.trim() && !fields.text.trim()
  return freshTeamStart ? { ...fields, askSophia: false } : fields
}

/** The middle pane: the form for a new conversation, or the one open. */
function Middle(props: MiddleProps) {
  const { shown, projectId, identity, cursor, reader, talk, start, panes, settle, existing } = props
  const finch = useFinchReplyScope(props)
  if (props.fenced) return null
  if (start.starting && reader.writer) {
    return (
      <NewConversation
        {...{ projectId, identity }}
        me={reader.me}
        writer={reader.writer}
        notice={reader.firstNotice}
        readiness={workReplyReadiness(reader.readiness, finch.finchScope, false)}
        checking={reader.list.isFetching}
        current={reader.settled}
        onCheck={() => void reader.list.refetch()}
        {...start.form}
        fields={startFieldsForScope(start.form, finch.finchScope)}
        conversations={existing.all}
        onOpenExisting={existing.open}
        cursor={cursor}
      />
    )
  }
  if (!shown) return null
  return (
    <Open
      conversation={shown}
      {...finch}
      checking={reader.list.isFetching}
      passageAccessVerified={reader.settled}
      onCheck={() => void reader.list.refetch()}
      moderate={reader.moderate}
      notice={reader.firstNotice}
      me={reader.me}
      writer={reader.writer}
      recoverHeld={reader.recoverHeld}
      list={reader.list}
      {...{ projectId, identity, cursor, talk, start, panes, settle }}
    />
  )
}

const STEP: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 }

/**
 * Alt+↑/↓ (conversation-moves.md): the conversation above or below the open one, in the list as shown, its filter
 * applied; from anywhere in the view (or around it: the page, its main) but a sheet. A report beside it keeps its keys
 * (Codex P2 on #382). The focus goes where it was: a field to the new field, else the row.
 */
function useAltMoves(view: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const step = STEP[e.key]
      if (!step || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || modalOnScreen()) return
      if (fromTheView(view.current, e.target) && moveBy(view.current, step)) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view])
}

/** A key from the view, or from around it (the page, its main), never from a report or a bar beside it. */
function fromTheView(view: HTMLElement | null, target: EventTarget | null): boolean {
  const from = target instanceof Element ? target : null
  return !from || !view || view.contains(from) || from.contains(view)
}

/** Opens the conversation `step` rows from the open one, the focus where it was; false when there is none. */
function moveBy(view: HTMLElement | null, step: number): boolean {
  const rows = [...(view?.querySelectorAll<HTMLButtonElement>('.conv-row') ?? [])]
  const at = rows.findIndex((r) => r.getAttribute('aria-pressed') === 'true')
  const next = at < 0 ? undefined : rows[at + step]
  if (!next) return false
  const writing = document.activeElement?.closest('.conv-open textarea') instanceof HTMLTextAreaElement
  next.click()
  requestAnimationFrame(() => (writing ? view?.querySelector<HTMLElement>('.conv-open textarea') : next)?.focus())
  return true
}

/** What the list pane shows (ListPane). */
interface ListProps {
  projectId: string
  /** Who reads, known at once (the membership, and so `me`, may come later). */
  reader: string
  read: Parameters<typeof ListState>[0]['read']
  all: readonly ConversationSummary[]
  openId: string | undefined
  me: string
  /** One asked for from elsewhere that the list, read again, doesn't hold. */
  missing: boolean
  /**
   * The list holds the newest only (A33's `more`), this many as read (a start landed here and shown with them is not
   * one of them: list-data `shownList`, said besides them): older conversations exist that it doesn't list. Null: it
   * holds them all.
   */
  more: number | null
  /**
   * The one open, its erasure pressed here, just left (the newest is open now): erased, by its erasure's own reply; gone,
   * as the reads show it absent, which they can't tell from an erasure (CX-0074). Null: nothing to say.
   */
  erased: 'erased' | 'gone' | null
  /** No conversation shown until a list read answers (talk-store `fence`; `all` is then empty). */
  fenced: boolean
  /** What the reader may do here now, as the list says it (advisory: each write is checked again). */
  capability: ConversationList['capability'] | undefined
  start: ReturnType<typeof useStart> | null
  retryStart: ReturnType<typeof useStart>['form'] | null
  identity: Identity
  context: Parameters<typeof ContextToggle>[0]['context'] | null
  onOpen: (id: string) => void
}

/** The left pane: the list's name and New conversation (for members), the list's state, and its rows. */
/**
 * Fenced while the focus was in what the fence takes away (the form for a new conversation, a thread or its composer, a
 * row): it goes to the fence's note, never to the page (PR #199 r4239535715). Where it stays in sight (the list's head),
 * it stays. Whether the focus was last here is told by where it last came in: what is taken away, even a composer hidden
 * a commit before the fence by its own read's refusal, leaves it nowhere, and no event says so.
 */
function useFenceFocus(fenced: boolean) {
  const pane = useRef<HTMLElement>(null)
  const note = useRef<HTMLParagraphElement>(null)
  const was = useRef(fenced)
  const inside = useRef(false)
  useEffect(() => {
    const came = (e: FocusEvent) => {
      const view = pane.current?.parentElement
      inside.current = e.target instanceof Node && view?.contains(e.target) === true
    }
    document.addEventListener('focusin', came)
    return () => document.removeEventListener('focusin', came)
  }, [])
  useLayoutEffect(() => {
    const view = pane.current?.parentElement
    const here = document.activeElement !== null && view?.contains(document.activeElement) === true
    if (fenced && !was.current && inside.current && !here) {
      note.current?.focus()
      // A panel put away in this same commit leaves what was behind it inert until it is gone: once more, then.
      if (document.activeElement !== note.current) requestAnimationFrame(() => note.current?.focus())
    }
    was.current = fenced
  })
  return { pane, note }
}

function ListPane(props: ListProps) {
  const { pane, note } = useFenceFocus(props.fenced)
  const held = props.retryStart?.held
  return (
    <section ref={pane} className="conv-list" aria-label="All conversations">
      <div className="conv-list-head">
        <h2 id="conversations-title">Conversations</h2>
        <div className="conv-list-acts">
          {props.context && <ContextToggle context={props.context} />}
          {props.start && <StartButton start={props.start} />}
        </div>
      </div>
      <ListState read={props.read} count={props.fenced ? null : props.all.length} capability={props.capability} />
      {!props.fenced &&
        props.retryStart &&
        (held && isAddressedWrite(held) ? (
          <HeldStartRetry
            {...props.retryStart}
            {...{ held }}
            projectId={props.projectId}
            identity={props.identity}
            me={props.me}
          />
        ) : (
          <HeldRetryRefusal words={props.retryStart.refused} />
        ))}
      {props.fenced ? (
        <p ref={note} className="conv-note" role="status" tabIndex={-1}>
          This project refused a read of its conversations. None is shown until they can be read again.
        </p>
      ) : (
        <Listed {...props} />
      )}
    </section>
  )
}

/** The list as read: what it says of itself, then its rows. */
function Listed(props: ListProps) {
  const { all } = props
  return (
    <>
      {props.missing && (
        <p className="conv-note" role="status">
          {props.more !== null
            ? 'The conversation asked for isn’t among those listed here (it may be older): the newest is open.'
            : 'The conversation asked for isn’t here: the newest is open.'}
        </p>
      )}
      {props.more !== null && <p className="conv-note">{newestWords(props.more, all.length - props.more)}</p>}
      {props.erased && (
        <p className="conv-note" role="status">
          {props.erased === 'erased' ? 'The conversation was erased.' : 'The conversation isn’t here any more.'}
        </p>
      )}
      {all.length > 0 && (
        <Rows
          {...{ all, me: props.me, reader: props.reader }}
          projectId={props.projectId}
          openId={props.openId}
          onOpen={props.onOpen}
        />
      )}
    </>
  )
}

/** New conversation: a + press beside the list's name, its words in its name and its tip. */
function StartButton({ start }: { start: ReturnType<typeof useStart> }) {
  return (
    <Button
      ref={start.button}
      kind="icon"
      size="md"
      className="icon-button conv-start"
      aria-label="New conversation"
      title="New conversation"
      aria-pressed={start.starting}
      onClick={start.toggle}
    >
      <Icon name="plus" />
    </Button>
  )
}

/**
 * What the panes show where they can't all show: on a phone, the list or the conversation (back to the list puts the
 * focus on the row pressed); under 1180 px, whether the context is open (Esc, Close or a press outside closes it, and the
 * focus goes back to «Context»). Over those widths the panes all show, and these change nothing.
 */
function usePanes() {
  const view = useRef<HTMLElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  // A phone opens on the list; a wider screen on the conversation, which stays when a report beside it leaves room for
  // one pane only.
  const [screen, setScreen] = useState<'list' | 'thread'>(() =>
    window.matchMedia('(max-width: 720px)').matches ? 'list' : 'thread',
  )
  const [context, setContext] = useState(false)
  const closeContext = useCallback(() => {
    setContext(false)
    // Once what was behind it is no longer inert: then «Context» can take the focus.
    requestAnimationFrame(() => toggle.current?.focus())
  }, [])
  const dropContext = useCallback(() => setContext(false), [])
  useContextPanel(view, context, closeContext, dropContext)
  useAltMoves(view)
  const show = () => {
    const from = document.activeElement
    setScreen('thread')
    // Shown now (a phone kept it hidden): it opens at its newest message.
    requestAnimationFrame(() => {
      const thread = view.current?.querySelector('.conv-scroll')
      if (thread) thread.scrollTop = thread.scrollHeight
      // Pressed from the list a phone now hides (the row with it): the focus goes to the conversation's title, never
      // to the page. Where the list stays in sight, the row keeps it. A reader who reached another control before
      // this frame keeps that focus: the hidden row alone is no longer a reason to move it.
      const pressed = from instanceof HTMLElement && from.closest('.conv-list') ? from : null
      const current = document.activeElement
      if (pressed && (current === document.body || (current === pressed && !pressed.checkVisibility()))) {
        view.current?.querySelector<HTMLElement>('.conv-head h3')?.focus({ preventScroll: true })
      }
    })
  }
  const toList = useCallback(() => {
    setContext(false)
    setScreen('list')
  }, [])
  const back = () => {
    toList()
    // After the list shows again: the row of the conversation left, else the filter (that row may be filtered out).
    requestAnimationFrame(() => {
      const at = view.current?.querySelector<HTMLElement>('.conv-row[aria-pressed="true"]')
      ;(at ?? view.current?.querySelector<HTMLElement>('.conv-filter input, .conv-start'))?.focus()
    })
  }
  return {
    view,
    toggle,
    screen,
    show,
    back,
    toList,
    context,
    toggleContext: () => setContext((on) => !on),
    closeContext,
    dropContext,
  }
}

/**
 * The project's context and the fence (PR #199 r4239772110). Fenced, a context open as a panel is put away, with no
 * focus of its own, so the list and its note are in sight; the context's own read refused fences the view at this
 * view's order, as any other refusal does, and the list is read again. Only a list read set out since lifts it.
 */
function useContextFence(
  projectId: string,
  identity: Identity,
  talk: ReturnType<typeof useTalk>,
  panes: ReturnType<typeof usePanes>,
  fenced: boolean,
) {
  const queryClient = useQueryClient()
  const account = accountOf(identity)
  const { change } = talk
  const { dropContext } = panes
  useLayoutEffect(() => {
    if (fenced) dropContext()
  }, [fenced, dropContext])
  const onRefused = useCallback(() => {
    const at = orderNow()
    change((k) => withFence(k, at))
    void queryClient.invalidateQueries({ queryKey: listKey(projectId, account) })
  }, [change, queryClient, projectId, account])
  return { fenced, refusedAt: talk.kept.refusedAt, onRefused }
}

/** Over 1180 px of the view (not of the window: a report beside it narrows it) the context is a pane, not a panel. */
const PANEL = 1180

/**
 * The context as a panel, while it is open: Esc closes it (unless a dialog or another view's key owns the Esc), the
 * list and the conversation behind it are inert, and the room's dock under it (the focus stays in it), and the view
 * grown past a panel's width closes it.
 */
function useContextPanel(view: RefObject<HTMLElement | null>, open: boolean, close: () => void, drop: () => void) {
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof HTMLElement ? e.target : null
      if (e.key !== 'Escape' || e.defaultPrevented || modalOnScreen() || t?.closest('[role="dialog"]')) return
      close()
    }
    const behind = [...(view.current?.querySelectorAll<HTMLElement>('.conv-list, .conv-open, .conv-new') ?? [])]
    // The floating dock is under the panel; the header's (721 px and up) stands above it and stays in reach.
    const docks = () => [...document.querySelectorAll<HTMLElement>('.mini-dock')].filter((el) => !el.closest('.topbar'))
    const cover = (moved = false) => {
      const covered = [...behind, ...docks()]
      // The focus a control of the dock had before the move goes to the panel: restored to the dock, it would be lost
      // once the dock is inert; lost with the dock already (the thread's screen at 720 px shows no idle dock), it is
      // on the page (Codex on #254).
      const at = document.activeElement
      const lost = at === document.body || (at instanceof HTMLElement && covered.some((el) => el.contains(at)))
      if (moved && lost) document.getElementById('conv-context')?.focus({ preventScroll: true })
      for (const el of covered) el.inert = true
    }
    cover()
    // The room's dock is mounted anew when the width crosses the header's breakpoint: covered again (Codex on #254).
    const wide = matchMedia(WIDE)
    // One frame queued at a time, cancelled with the panel: a frame left over would make the page inert again with no
    // panel to clear it (Codex on #254).
    let frame = 0
    const coverAgain = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => cover(true))
    }
    wide.addEventListener('change', coverAgain)
    const width = new ResizeObserver(([entry]) => {
      if (!entry || entry.contentRect.width <= PANEL) return
      const at = document.activeElement
      const panel = document.getElementById('conv-context')
      const closer = panel?.querySelector('.conv-context-close')
      drop()
      // Its Close is gone with the panel: the context, a pane now, takes the focus that was on it. A control that
      // stays in sight keeps it.
      if (panel && (at === document.body || at === closer)) requestAnimationFrame(() => panel.focus())
    })
    if (view.current) width.observe(view.current)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      wide.removeEventListener('change', coverAgain)
      cancelAnimationFrame(frame)
      width.disconnect()
      for (const el of [...behind, ...docks()]) el.inert = false
    }
  }, [view, open, close, drop])
}

/** The open conversation, with what is under way in it kept by the view (talk-store.ts). */
function Open(props: {
  projectId: string
  conversation: ConversationSummary
  /** The list as read: being read again, or its last read failed, what it says of this conversation may be stale. */
  list: { isError: boolean; fetchStatus: 'fetching' | 'paused' | 'idle' }
  identity: Identity
  me: string
  cursor: string | undefined
  writer: boolean | undefined
  recoverHeld: boolean
  readiness: WorkspaceActionReadinessV1
  finchScope: boolean
  retainedB2: (() => boolean) | undefined
  mayAskFinch: (() => boolean) | undefined
  mayRecoverFinch: (() => boolean) | undefined
  checking: boolean
  passageAccessVerified: boolean
  onCheck: () => void
  moderate: boolean
  notice: string | null
  talk: ReturnType<typeof useTalk>
  start: ReturnType<typeof useStart>
  panes: ReturnType<typeof usePanes>
  settle: (id: string) => void
}) {
  const { conversation: c, talk, start, panes, settle, readiness, checking, passageAccessVerified, onCheck } = props
  const readback = useThreadReadback(talk, props.projectId, props.identity, c.id, settle)
  return (
    <OpenConversation
      key={c.id}
      projectId={props.projectId}
      conversation={c}
      list={props.list}
      identity={props.identity}
      me={props.me}
      cursor={props.cursor}
      writer={props.writer}
      recoverHeld={props.recoverHeld}
      {...{ readiness, checking, passageAccessVerified, onCheck }}
      retainedB2={props.retainedB2}
      mayAskFinch={props.mayAskFinch}
      mayRecoverFinch={props.mayRecoverFinch}
      moderate={props.moderate}
      notice={props.notice}
      {...talk.of(c.id, props.finchScope)}
      arrived={start.arrived === c.id}
      onArrived={start.clearArrived}
      onBack={panes.back}
      context={{ open: panes.context, toggle: panes.toggleContext, ref: panes.toggle }}
      deniedAt={talk.kept.denied[c.id]}
      {...readback}
    />
  )
}

function useThreadReadback(
  talk: ReturnType<typeof useTalk>,
  projectId: string,
  identity: Identity,
  id: string,
  settle: (id: string) => void,
) {
  const queryClient = useQueryClient()
  const { change } = talk
  const list = listKey(projectId, accountOf(identity))
  // Its own read within the project (CX-0074): refused, the reader isn't a current member: fenced (talk-store
  // `fence`), nothing settled, and the list read again now; not found, to a current member: gone, settled; answered by a
  // read set out after a refusal: it stands. Each the same between renders, so each is called once per answer.
  const onDenied = useCallback(() => {
    const at = orderNow()
    change((k) => withDenied(k, id, at))
    void queryClient.invalidateQueries({ queryKey: list })
  }, [change, id, queryClient, list])
  const onFound = useCallback((from: number) => change((k) => withFound(k, id, from)), [change, id])
  const onGone = useCallback(() => settle(id), [settle, id])
  return { onDenied, onFound, onGone }
}

/**
 * The open conversation: the newest at first, then kept, so one that moves to the top meanwhile never takes its place.
 * One that leaves the list gives its place to the newest, which is kept in turn. One chosen while the list is still
 * coming (asked for from elsewhere) waits for it.
 */
function useChosen(all: readonly ConversationSummary[], settled: boolean) {
  const [chosen, setChosen] = useState<string | null>(null)
  // Opened by a person (a row, the form, another view, the address), not the newest by default (conversation-address.md).
  const [picked, setPicked] = useState(false)
  // One asked for from elsewhere (`ask`) waits for the list read again before the newest takes its place, and then
  // says it isn't there (`missing`) rather than opening another in silence.
  const [wanted, setWanted] = useState<string | null>(null)
  const held = all.some((c) => c.id === chosen)
  if (all[0] && !held && (wanted === null || settled)) setChosen(all[0].id)
  return {
    open: all.find((c) => c.id === chosen) ?? all[0],
    choose: (id: string) => {
      setWanted(null)
      setChosen(id)
      setPicked(true)
    },
    ask: (id: string) => {
      setWanted(id)
      setChosen(id)
      setPicked(true)
    },
    missing: wanted !== null && settled && !all.some((c) => c.id === wanted),
    // The one asked for isn't in the list yet while it is still on its way (pending, failed, read again).
    waiting: wanted !== null && !settled && !all.some((c) => c.id === wanted),
    picked,
  }
}

/**
 * The open conversation in the address (conversation-address.md): an address naming one opens it, on a phone too; one a
 * person opened is written there while it is on screen, and taken away for the list or the form. The newest open by
 * default never writes it, and a fragment under another prefix is left alone. While the one named waits for the list
 * (still coming, or unreadable for now), the address keeps it (Codex P2 on #375).
 */
function useInAddress(
  open: {
    shown: ConversationSummary | undefined
    picked: boolean
    screen: 'list' | 'thread'
    waiting: boolean
    /** The form for a new one stands in the thread's place: the address goes, waiting or not. */
    starting: boolean
  },
  ask: (id: string) => void,
  show: () => void,
) {
  const named = useAddressed(CONVERSATION)
  const follow = useRef({ ask, show })
  useEffect(() => {
    follow.current = { ask, show }
  })
  useEffect(() => {
    if (named.id === null) return
    follow.current.ask(named.id)
    follow.current.show()
  }, [named.id, named.seq])
  const written = open.picked && open.screen === 'thread' ? (open.shown?.id ?? null) : null
  const kept = open.waiting && !open.starting && open.screen === 'thread'
  useEffect(() => {
    if (!open.picked || kept || (written === null && !window.location.hash.startsWith(CONVERSATION))) return
    showInAddress(written, CONVERSATION)
  }, [open.picked, written, kept])
}

/**
 * What is under way in each conversation, kept per project and account (talk-store.ts): its draft, its message on its
 * way or sent with no reply, the refusal that answered it, and since when Sophia was asked there.
 */
function useTalk(projectId: string, identity: Identity) {
  const { kept, change, latest } = useKept(projectId, accountOf(identity))
  const of = (id: string, finchTeamDefault = false) => ({
    /** Erased since (its reply, or a whole list without it): an answer that comes late keeps nothing of it. */
    gone: () => latest().erased[id] === true,
    draft: kept.drafts[id] ?? '',
    askSophia: kept.asks[id] ?? (!finchTeamDefault && !(simulatedWork(identity) && ADDRESSED_CONVERSATION_INPUTS)),
    onAskSophia: (on: boolean) => change((k) => ({ ...k, asks: withEntry(k.asks, id, on) })),
    onDraft: (text: string) => change((k) => withConversationDraft(k, id, text, finchTeamDefault)),
    /** Clears a draft only if it still holds what was sent: words written since stay. */
    onClearIf: (text: string) =>
      change((k) => ((k.drafts[id] ?? '').trim() === text.trim() ? { ...k, drafts: withEntry(k.drafts, id, '') } : k)),
    held: kept.holds[id] ?? null,
    onHeld: (next: Held<MessageAsk> | null) => change((k) => ({ ...k, holds: withEntry(k.holds, id, next) })),
    refused: kept.refusals[id] ?? null,
    onRefused: (words: string | null) => change((k) => ({ ...k, refusals: withEntry(k.refusals, id, words) })),
    asked: kept.asked[id] ?? null,
    onAsked: (reply: ConversationReply) =>
      change((k) => ({
        ...k,
        asked: withEntry(k.asked, id, { replyId: reply.id, messageId: reply.messageId, here: Date.now() }),
      })),
    /** The request `replyId` ended (answered, or said why not): that wait goes; one asked since stays. */
    onAnswered: (replyId: string) =>
      change((k) => (k.asked[id]?.replyId === replyId ? { ...k, asked: withEntry(k.asked, id, null) } : k)),
  })
  return { of, kept, change, latest }
}

/** Where an admin erases here: the view keeps each conversation's erasure intent, and settles it (useErased). */
function eraseOf(
  projectId: string,
  identity: Identity,
  erased: ReturnType<typeof useErased>,
  talk: ReturnType<typeof useTalk>,
): Erase {
  return {
    projectId,
    identity,
    arm: erased.arm,
    onErased: erased.on,
    held: (id) => talk.kept.erasures[id] ?? null,
    // Let go, in doubt from now in this view's order (talk-store `doubted`): a read set out later says.
    onHeld: (id, next) => talk.change((k) => withErasure(k, id, next, orderNow())),
  }
}

/**
 * A conversation erased here: what the view kept for it goes (its draft, its message held, its wait, its erasure), the
 * list shows again (a phone's one screen, the context put away), and the list says it was erased until another is
 * opened. The focus, armed as Erase is pressed, waits for the conversation to leave the list (its reply, the feed
 * first, or any read without it), then for the list to be in sight (on a phone it shows only then), and lands on the
 * row open now, unless the person moved it elsewhere meanwhile (focusLater; CX-0015). Only its reply, or a whole list
 * read without it (`whole`: read now, no `more`; useSeen), settles it: what was kept for it goes, and the list says it was
 * erased if the person is still where the erase left them. A list that failed, is still being read, or lists the
 * newest only proves nothing: one missing from it may be older, and its erasure stays held. A reply (or a feed) that
 * comes after they opened another conversation never moves them, their focus or their draft.
 */
function useErased(
  talk: ReturnType<typeof useTalk>,
  panes: ReturnType<typeof usePanes>,
  read: Listed,
  identity: Identity,
) {
  const { all } = read
  // What is said of one erased here once settled: erased, only by its erasure's own reply (which, coming after the
  // reads showed it gone, says so then); else gone, as the reads show it absent, which they can't tell from an
  // erasure (CX-0074).
  const [said, setSaid] = useState<'erased' | 'gone' | null>(null)
  const landing = useRef<{ id: string; land: (el: HTMLElement | null) => void } | null>(null)
  // Erased here, and the view not taken elsewhere since: its reply may say so; and the one said now.
  const saying = useRef<string | null>(null)
  const told = useRef<string | null>(null)
  // It left the list: now the list is to show, and the focus to land once it does.
  const [due, setDue] = useState(false)
  const { toList, view, screen, context } = panes
  const letGo = useLetGo(talk.change, read.projectId, accountOf(identity))
  // Settled, by a whole list without it, its read within the project answering not found, or its reply, whichever
  // first: what was kept for it goes (useLetGo), and it is said, once.
  const settle = useCallback(
    (id: string, how: 'erased' | 'gone' = 'gone') => {
      letGo(id)
      if (how === 'erased' && told.current === id) return setSaid(how)
      if (saying.current !== id) return
      saying.current = null
      told.current = id
      setSaid(how)
    },
    [letGo],
  )
  // Out of the list as read, whatever the read: the list is where the focus goes (the newest is open in its place).
  useEffect(() => {
    const at = landing.current
    if (!at || due || all.some((c) => c.id === at.id)) return
    toList()
    setDue(true)
  }, [all, due, toList])
  useSeen(talk, read, settle, useProbes(identity, read.projectId, settle, talk))
  useEffect(() => {
    const at = landing.current
    if (!due || !at || screen !== 'list' || context) return
    landing.current = null
    setDue(false)
    at.land(
      view.current?.querySelector<HTMLElement>('.conv-row[aria-pressed="true"]') ??
        view.current?.querySelector<HTMLElement>('.conv-filter, .conv-start') ??
        null,
    )
  }, [due, screen, context, view])
  return {
    said,
    // Another conversation opened (or one started): the erase leaves them where they are now.
    clear: () => {
      landing.current = null
      saying.current = null
      told.current = null
      setSaid(null)
    },
    arm: (id: string, land: (el: HTMLElement | null) => void) => {
      landing.current = { id, land }
      saying.current = id
    },
    /** Its erasure's own reply: erased. */
    on: (id: string) => settle(id, 'erased'),
    /** Absent from a read within the project, to a current member: gone. */
    gone: (id: string) => settle(id, 'gone'),
  }
}

/**
 * What goes with a conversation settled gone: what was kept for it, its messages as read with it (before that read
 * goes: PR #199 r4237298613), and its row from the list as read (its data only: a list whose reads fail still says so).
 */
function useLetGo(change: (f: (k: Kept) => Kept) => void, projectId: string, account: string) {
  const queryClient = useQueryClient()
  return useCallback(
    (id: string) => {
      const thread = queryClient.getQueryData<ThreadHeld>(messagesKey(id, account))
      const ids = (thread?.pages ?? []).flatMap((p) => p.messages.map((m) => m.id))
      change((k) => withoutConversation(k, id, ids))
      setListsData(queryClient, listKey(projectId, account), (list) =>
        list.conversations.some((c) => c.id === id) ? (listWithout(list, id) ?? list) : list,
      )
      queryClient.removeQueries({ queryKey: messagesKey(id, account) })
    },
    [change, queryClient, projectId, account],
  )
}

/** The list as read: its conversations, whether it was read, and whether whole (no `more`) and read now. */
interface Listed {
  all: readonly ConversationSummary[]
  seen: boolean
  whole: boolean
  /** Where in this view's order the read held set out (withdrawn-purge `listReadSetsOut`). */
  readFrom: number
  /** The project whose list it is: read again when a direct read answers not found (useProbes). */
  projectId: string
}

/**
 * What waits on a list read set out since, once one answers: the reader is a current member, so the fence (talk-store
 * `fence`) lifts, and each conversation refused before it is read again within the project, whose answer says what it
 * is now (PR #199 r4238709217; CX-0073, CX-0074). A read refused, failing or from before changes nothing.
 */
function useSince(talk: ReturnType<typeof useTalk>, read: Listed, probes: Probes) {
  const { kept, change, latest } = talk
  const { readFrom } = read
  useEffect(() => {
    const now = latest()
    if (!fenceLifts(now, readFrom)) return
    change((k) => liftFence(k, readFrom))
    for (const id of Object.keys(now.denied)) probes.start(id)
  }, [kept, readFrom, latest, change, probes])
}

/**
 * Every list read is seen. Out of a whole list read now, a conversation seen before is gone, erased here or by anyone
 * else (PR #199 r4235397313): an erasure held here settles, and whatever was kept for it, or read of it, goes with it.
 * A list of the newest only leaving one out proves nothing.
 */
function useSeen(talk: ReturnType<typeof useTalk>, read: Listed, settle: (id: string) => void, probes: Probes) {
  useSince(talk, read, probes)
  const { kept, change } = talk
  const { all, seen, whole } = read
  useEffect(() => {
    if (!seen) return
    const now = all.map((c) => c.id)
    for (const id of now) probes.stop(id)
    for (const id of goneFrom(kept, now)) {
      if (whole) settle(id)
      else probes.start(id)
    }
    if (withListed(kept, now, whole) !== kept) change((k) => withListed(k, now, whole))
  }, [seen, whole, all, kept, settle, probes, change])
}

/**
 * The conversations left out of a list of the newest only that something is kept for here, read directly within the
 * project (probes.ts). Answered, it stands. Not found (to a current member, in the same snapshot): gone, settled. Refused
 * (not a current member): the view is fenced, and nothing is settled (talk-store `denied`). No read goes while fenced.
 * Every read stops with the view.
 */
function useProbes(
  identity: Identity,
  projectId: string,
  settle: (id: string) => void,
  talk: { latest: () => Kept; change: (f: (k: Kept) => Kept) => void },
): Probes {
  const queryClient = useQueryClient()
  const account = accountOf(identity)
  const { latest, change } = talk
  const probes = useMemo(
    () =>
      new Probes({
        // Answering, it says where in this view's order it set out: a doubt or a refusal from before it ends.
        read: (id, signal) => {
          const from = orderNow()
          return getConversationMessages(identity.token, projectId, id, null, signal).then(() => from)
        },
        keeps: (id) => {
          const k = latest()
          if (k.fence) return false
          return keepsFor(k, id) || queryClient.getQueryData(messagesKey(id, account)) !== undefined
        },
        settle,
        deny: (id) => {
          const at = orderNow()
          change((k) => withDenied(k, id, at))
          void queryClient.invalidateQueries({ queryKey: listKey(projectId, account) })
        },
        found: (id, from) => {
          if (typeof from === 'number') change((k) => withStanding(withFound(k, id, from), [id], from))
        },
        notFound: (err) => err instanceof ApiError && err.code === 'not_found',
        denied: (err) => err instanceof ApiError && err.code === 'forbidden',
      }),
    [identity.token, projectId, settle, latest, change, queryClient, account],
  )
  // Opened with the view, closed as it goes: a remount (StrictMode's setup, cleanup, setup) leaves it open.
  useEffect(() => {
    probes.open()
    return () => probes.stopAll()
  }, [probes])
  return probes
}

/** Where the focus goes as the form goes: back to New conversation when put away, not when a row is pressed. */
function useFocusBack(starting: boolean) {
  const button = useRef<HTMLButtonElement>(null)
  const back = useRef(false)
  useEffect(() => {
    if (starting || !back.current) return
    back.current = false
    button.current?.focus()
  }, [starting])
  return { button, back }
}

/**
 * A value as it is now, for what lands later (set after each commit, not while rendering): where this page's feed stands
 * as a start's receipt lands, which its first message must be current at to go into the thread (putStarted). The
 * receipt is stamped with its own position, never this one (PR #199 r4237924424).
 */
function useLatest<T>(value: T) {
  const latest = useRef(value)
  useEffect(() => {
    latest.current = value
  }, [value])
  return latest
}

/**
 * New conversation: its form in place of the open one, its words, intent and refusal kept with the rest (they wait
 * while it is away). Started, the conversation is put in the list and its messages at once (then read again); it opens
 * only if the person is still on the form: one who moved on meanwhile is never pulled into it.
 */
function useStart(
  projectId: string,
  identity: Identity,
  feedAt: { readonly current: string | undefined },
  talk: ReturnType<typeof useTalk>,
  open: (id: string) => void,
) {
  const [starting, setStarting] = useState(() => talk.kept.startArtifact.versionId !== null)
  // Whether the person is on the form now, for a start that lands later (set after each commit, not while rendering).
  const onForm = useRef(false)
  useEffect(() => {
    onForm.current = starting
  }, [starting])
  const [arrived, setArrived] = useState<string | null>(null)
  const clearArrived = useCallback(() => setArrived(null), [])
  const { button, back } = useFocusBack(starting)
  const { kept, change } = talk
  // The form's state, noted at once as it opens or goes: a start that lands in between never reads it stale.
  const setForm = (shown: boolean) => {
    onForm.current = shown
    setStarting(shown)
  }
  // A start that landed opens only for one still on the form: one who moved on meanwhile is never pulled into it.
  const arrive = (id: string) => {
    if (!onForm.current) return
    open(id)
    setArrived(id)
    setForm(false)
  }
  const { started, land } = useLanding(projectId, identity, feedAt, talk, arrive)
  const cancel = () => {
    back.current = true
    setForm(false)
  }
  const form = {
    fields: kept.start.fields,
    artifactVersionId: kept.startArtifact.versionId,
    onClearArtifact: () => change((k) => withStartArtifact(k, null)),
    onFields: (fields: ConversationAsk) => change((k) => ({ ...k, start: { ...k.start, fields } })),
    held: startHeld(kept.start),
    onHeld: (held: Held<ConversationAsk> | null) => change((k) => ({ ...k, start: { ...k.start, held } })),
    refused: kept.start.heldBack ? HELD_BACK : (kept.refusals[START] ?? null),
    onRefused: (words: string | null) => change((k) => ({ ...k, refusals: withEntry(k.refusals, START, words) })),
    onStarted: started,
    onCancel: cancel,
  }
  return {
    starting,
    arrived,
    clearArrived,
    /** The conversation opened from the form takes the focus on its title, as a started one does. */
    arrive: setArrived,
    button,
    toggle: () => (starting ? cancel() : setForm(true)),
    close: () => setForm(false),
    form,
    land,
  }
}

/**
 * A start's receipt landing: as it comes (`started`: listed, and its first message written where putStarted's gates
 * let it, unless list-data `landed` holds it back), or once held back and now free (`land`, list-data `releasable`):
 * kept reachable by its title only, its wait claimed only as a fresh read shows it (`landed`); the list read again.
 * Either is opened (`arrive`) only for one still on the form.
 */
function useLanding(
  projectId: string,
  identity: Identity,
  feedAt: { readonly current: string | undefined },
  talk: ReturnType<typeof useTalk>,
  arrive: (id: string) => void,
) {
  const queryClient = useQueryClient()
  const account = accountOf(identity)
  return {
    started: (receipt: ConversationStarted) => {
      const put = () => putStarted(queryClient, projectId, account, receipt, feedAt.current)
      if (landed(talk, receipt, put)) arrive(receipt.conversation.id)
    },
    land: (receipt: ConversationStarted, words: ConversationAsk) => {
      const put = () => void queryClient.invalidateQueries({ queryKey: listKey(projectId, account) })
      if (landed(talk, receipt, put, words)) arrive(receipt.conversation.id)
    },
  }
}

/**
 * The conversations in doubt here (talk-store `doubted`: an erasure let go without being known erased): a list read is
 * asked for, and each that a read set out since lists stands (`withStanding`; a direct read answering does the same:
 * useProbes). A whole list without one lets it go (useSeen). A start's receipt held back for one lands once it is free
 * (list-data `releasable`). Asked again as the doubt changes, and each time the view comes back while it lasts.
 */
function useStanding(
  projectId: string,
  identity: Identity,
  talk: ReturnType<typeof useTalk>,
  read: { all: readonly ConversationSummary[]; readFrom: number },
  land: ReturnType<typeof useStart>['land'],
) {
  const queryClient = useQueryClient()
  const { kept, change, latest } = talk
  const doubt = awaiting(kept).join(' ')
  useEffect(() => {
    if (doubt) void queryClient.invalidateQueries({ queryKey: listKey(projectId, accountOf(identity)) })
  }, [doubt, queryClient, projectId, identity])
  const { all, readFrom } = read
  useEffect(() => {
    if (!doubt) return
    const listed = all.map((c) => c.id)
    change((k) => withStanding(k, listed, readFrom))
  }, [doubt, all, readFrom, change])
  // Read as it is now, not as this render saw it: it lands once, whatever runs the effect again (StrictMode included).
  const free = releasable(kept) !== null
  useEffect(() => {
    const back = free ? releasable(latest()) : null
    if (back) land(back.receipt, back.fields)
  }, [free, land, latest])
}

/** What the form says while its start's receipt is held back for an erasure of that conversation pressed here. */
const HELD_BACK = 'Started, while you erase that conversation: it opens here only if the erase doesn’t go through.'

/** An API that serves no conversations (A33 switched off) answers the list with 404: not a failure to try again. */
const unserved = (error: unknown) => error instanceof ApiError && error.status === 404

/**
 * What the list's read says: waiting, not served here, failed (out of date when some were read), or none yet; and,
 * to a member who would write, why they can't now (the project's conversations not on, or read-only).
 */
function ListState(props: {
  read: {
    isPending: boolean
    isError: boolean
    isSuccess: boolean
    error: unknown
    refetch: () => Promise<unknown>
  }
  /** How many are shown; null while none may be (fenced): neither «out of date» nor «none yet» is said then. */
  count: number | null
  capability: ConversationList['capability'] | undefined
}) {
  const { read, count, capability } = props
  if (read.isError && unserved(read.error)) {
    return <p className="conv-note">Conversations aren’t available here yet.</p>
  }
  return (
    <>
      <Waiting words="Reading the conversations…" waiting={read.isPending} />
      {capability?.state === 'off' && <p className="conv-note">Conversations aren’t turned on for this project yet.</p>}
      {capability?.state === 'read_only' && (
        <p className="conv-note">Conversations here are read-only for now: they can be read, and messages withdrawn.</p>
      )}
      {read.isError && (
        <p className="conv-note" role="alert">
          {count !== null && count > 0 ? 'This may be out of date.' : 'The conversations can’t be read now.'}{' '}
          <button type="button" className="text-button" onClick={() => void read.refetch()}>
            Try again
          </button>
        </p>
      )}
      {read.isSuccess && count === 0 && <p className="conv-note">No conversations in this project yet.</p>}
    </>
  )
}
