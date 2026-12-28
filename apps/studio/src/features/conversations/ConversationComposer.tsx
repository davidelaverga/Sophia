import { LocalSlideAction, localSlideRequest } from './LocalSlideReturn.tsx'
import { useQueryClient } from '@tanstack/react-query'
import { type KeyboardEvent, type ReactNode, type RefObject, useId, useLayoutEffect, useRef, useState } from 'react'
import type { WorkspaceActionReadinessV1 } from '@sophia/contracts'
import { Icon, isQuestion, NextAskHint, nextAskKey, questionKey } from '@sophia/ui'
import { ApiError } from '../../api/client.ts'
import { LiveAskRecoveryScopeUnavailable, LiveAskRefusal } from '../../api/creative-flow-live.ts'
import {
  recoverFinchConversationMessage,
  sendConversationMessage,
  type MessageAsk,
  type MessageSent,
} from '../../api/conversations.ts'
import { pilotConversation, simulatedWork, usePilot } from '../../app/creative-flow-pilot.ts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { SLOW_NOTE, useSlow } from '../../app/useSlow.ts'
import { usesAddressedInput } from '../../app/vision.ts'
import { CREATIVE_FLOW_RESEARCH_EXPLORE, LIVE_WORK_ASK } from '../../app/native-resources.ts'
import { offlineWords, useOnline } from '../personal/online.ts'
import { liveSelectionKey } from '../resources/useLiveWorkSelection.ts'
import { ReplyArtifact } from './ReplyArtifact.tsx'
import { visibleArtifact, type useConversationArtifact } from './conversation-artifact.ts'
import { useComposerMentions } from './composer-mentions.tsx'
import {
  firstWords,
  lastSaid,
  LISTS,
  messagesKey,
  withLastMessage,
  withMessage,
  type ReadPages,
} from './conversation-list.ts'
import { isAddressedWrite, useHeldWrite, type Held } from './held-write.ts'
import { passageWriteFailure } from './WorkPassageQuestion.tsx'
import { useSimulatedAskBinding } from './useSimulatedAskBinding.ts'
import { LiveWorkAskControl, useLiveAskAction, usePrepareLiveAsk } from './LiveWorkAsk.tsx'
import { WorkRecipient, workDestination } from './WorkRecipient.tsx'
import { finchReplyTeamOnly, plainFinchAsk, sameFinchWork } from './finch-work-reply.ts'
import { LOCAL_WORK_RESEARCH, WorkResearch } from './WorkResearch.tsx'
import { currentGeneration } from './talk-store.ts'
import { setListsData } from './list-data.ts'
import type { Suggestion } from './next-ask.ts'
import { useNextAsk, type NextAskSource } from './useNextAsk.ts'

interface Props {
  projectId: string
  conversationId: string
  identity: Identity
  me: string
  draft: string
  onDraft: (text: string) => void
  context: {
    reply: { id: string; label: string | null; remove: (() => void) | undefined } | null
    artifact: ReturnType<typeof useConversationArtifact>
    slot: string | null
    onArtifact: ((version: string | null) => void) | undefined
  }
  /** Whether this message asks Sophia, kept with the draft (talk-store.ts). */
  askSophia: boolean
  onAskSophia: (on: boolean) => void
  /** The conversation has been read: until then, nothing is sent into it (its receipt would have no page to join). */
  canSend: boolean
  readiness: WorkspaceActionReadinessV1
  mayAskFinch?: (() => boolean) | undefined
  mayRecoverFinch?: (() => boolean) | undefined
  checking: boolean
  passageAccessVerified: boolean
  onCheck: () => void
  /** The saved-text notice, said above the field before the reader's first message in the project. */
  notice: string | null
  /** Clears the draft if it still holds these words, as the view holds it now (not as this field last saw it). */
  onClearIf: (text: string) => void
  held: Held<MessageAsk> | null
  onHeld: (next: Held<MessageAsk> | null) => void
  /** The conversation erased since, as the view knows it now: a receipt that comes late keeps nothing of it. */
  gone: () => boolean
  /** The refusal that answered the last press here, kept by the view. */
  refused: string | null
  onRefused: (words: string | null) => void
  /** A message recorded: Sophia was asked to answer it, or not. */
  onSent: (sent: MessageSent) => void
  /** What the next ask is read from: the thread, the conversation's open questions, the project's brief. */
  next: NextAskSource
}

/** The field's name, and its placeholder when nothing is suggested. */
const FIELD = 'Continue this conversation'

/** What a hint's key cap says: why (its tip) and what Tab does (its description). */
interface KeyHint {
  why: string
  description: string
}

/** The field's keys: the suggestion's (accept, put away) at the empty field, Tab at a question asks Sophia too, then
 * Enter sends, Shift+Enter a line. */
function useFieldKeys(
  draft: string,
  state: { shown: Suggestion | null; asked: boolean },
  on: { accept: () => void; putAway: () => void; ask: () => void; send: () => void },
) {
  return (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const { key, shiftKey, altKey, ctrlKey, metaKey } = e
    const press = { key, shiftKey, altKey, ctrlKey, metaKey, isComposing: e.nativeEvent.isComposing }
    const move = nextAskKey(press, draft, state.shown !== null) ?? questionKey(press, draft, state.asked)
    if (move) {
      e.preventDefault()
      if (move === 'accept') on.accept()
      else if (move === 'ask') on.ask()
      else on.putAway()
      return
    }
    if (key !== 'Enter' || shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    on.send()
  }
}

/** What a refused write says, in words a person can act on. */
export function writeFailure(err: ApiError): string {
  if (err instanceof LiveAskRefusal) return err.message
  if (err.code === 'forbidden') return 'That isn’t yours to write here.'
  return 'That didn’t go through. Try again.'
}

function liveScope({ identity, projectId, me }: Pick<Props, 'identity' | 'projectId' | 'me'>) {
  return { token: identity.token, projectId, subject: me }
}

function finchReceiptFailure(error: ApiError): string {
  if (error.code === 'invalid_state') return 'No saved message was found. Your draft is still here.'
  if (error.code === 'request_erased') return 'The original message was withdrawn. Your draft is still here.'
  return writeFailure(error)
}

function finchWorkOf({ projectId, me, conversationId }: Props) {
  return { actorId: me, projectId, conversationId }
}

function pendingFinchRecovery(props: Props): boolean {
  const ask = props.held?.ask
  if (!ask) return false
  if (ask.finchReplyScope) return true
  const scoped = props.mayAskFinch !== undefined || finchReplyTeamOnly(props.readiness)
  return scoped && plainFinchAsk(ask)
}

function recoveringFinch(props: Props): boolean {
  return sameFinchWork(props.held?.ask.finchReplyScope, finchWorkOf(props)) && props.mayRecoverFinch?.() === true
}

function useFinchRecoveryCheck(props: Props) {
  const { identity, projectId, me, conversationId } = props
  const mountedScope = useRef<symbol | null>(null)
  useLayoutEffect(() => {
    mountedScope.current = Symbol()
    return () => {
      mountedScope.current = null
    }
  }, [identity.token, projectId, me, conversationId])
  return () => {
    const scope = mountedScope.current
    const generation = currentGeneration()
    return () =>
      scope !== null &&
      scope === mountedScope.current &&
      generation === currentGeneration() &&
      !props.gone() &&
      recoveringFinch(props)
  }
}

function useMessageReceipt(props: Props, refreshBinding: (() => unknown) | null) {
  const { identity, conversationId, held, onHeld } = props
  const { artifact } = props.context
  const heldFinch = Boolean(held?.ask.finchReplyScope)
  const captureRecovery = useFinchRecoveryCheck(props)
  const refusal = {
    words: props.refused,
    onWords: props.onRefused,
    say: heldFinch ? finchReceiptFailure : held?.ask.knowledgePassage ? passageWriteFailure : writeFailure,
  }
  return useHeldWrite<MessageAsk, MessageSent>(
    held,
    onHeld,
    (key, ask) => {
      const current = heldFinch ? captureRecovery() : null
      const reply = current
        ? recoverFinchConversationMessage(identity.token, conversationId, key, ask, current)
        : sendConversationMessage(identity.token, conversationId, key, ask)
      return reply.catch((error: unknown) => {
        if (current?.() === false) throw error
        if (ask.artifactVersionId) artifact.refresh()
        if (ask.askSophia || ask.knowledgePassage) props.onCheck()
        if (ask.simulationSelection) refreshBinding?.()
        throw error
      })
    },
    refusal,
    heldFinch || isAddressedWrite(held) || !!held?.ask.liveSelection,
  )
}

function messageAdmission(props: Props, addressed: boolean, online: boolean, mentionsReady: boolean) {
  const { reply, artifact } = props.context
  const unavailable = reply?.label === null || !visibleArtifact(artifact)
  return {
    unavailable,
    canAsk:
      (!addressed || simulatedWork(props.identity) || props.mayAskFinch !== undefined) &&
      props.readiness.state === 'available',
    admitted: online && props.canSend && !unavailable && artifact.ready && mentionsReady,
  }
}

type PassageRetryReadiness = 'offline' | 'thread' | 'checking' | 'unverified' | 'available'

/** An addressed passage retry needs current project access independently of the ordinary reply capability. */
function passageRetryReadiness(props: Props, online: boolean, admitted: boolean): PassageRetryReadiness | null {
  if (!props.held?.ask.knowledgePassage) return null
  if (!online) return 'offline'
  if (!admitted) return 'thread'
  if (props.checking) return 'checking'
  return props.passageAccessVerified ? 'available' : 'unverified'
}

function draftAsk(
  text: string,
  asking: boolean,
  addressed: boolean,
  { reply, artifact }: Props['context'],
  mentions: MessageAsk['mentions'],
): MessageAsk {
  if (!addressed) return { text, askSophia: asking }
  return {
    text,
    askSophia: false,
    addressingVersion: 1,
    replyToMessageId: reply?.id ?? null,
    ...(artifact.versionId ? { artifactVersionId: artifact.versionId } : {}),
    ...(mentions ? { mentions } : {}),
  }
}

function useMaySendWork(props: Props) {
  const { projectId, me, conversationId, identity } = props
  const pilot = usePilot()
  return (intent: MessageAsk) => {
    if (intent.finchReplyScope) return props.held ? recoveringFinch(props) : props.mayAskFinch?.() === true
    if (intent.liveSelection) return pilotConversation(pilot?.current(), projectId, me, conversationId)
    if (intent.simulationSelection) return simulatedWork(identity)
    return true
  }
}

function useLiveMessage(props: Props, write: ReturnType<typeof useMessageReceipt>) {
  const scope = liveScope(props)
  const { checking, prepare } = usePrepareLiveAsk(scope, props.conversationId, props.canSend)
  const client = useQueryClient()
  const pilot = usePilot()
  const refresh = (error: unknown): never => {
    if (error instanceof LiveAskRecoveryScopeUnavailable) pilot?.recheck()
    void client.invalidateQueries({ queryKey: liveSelectionKey(scope), exact: true })
    props.onCheck()
    throw error
  }
  const send = async (intent: MessageAsk) => {
    const { text, liveSelection } = intent
    if (!liveSelection || !LIVE_WORK_ASK) return undefined
    const generation = currentGeneration()
    const prepared = await prepare(text, liveSelection, props.held !== null).catch((error: unknown) => {
      if (generation === currentGeneration() && !props.gone()) {
        props.onRefused(error instanceof ApiError ? writeFailure(error) : 'The live Ask could not be checked.')
        void client.invalidateQueries({ queryKey: liveSelectionKey(scope), exact: true })
        props.onCheck()
      }
      return undefined
    })
    if (!prepared?.valid() || props.gone() || generation !== currentGeneration()) return undefined
    return write.run(intent, (key) => prepared.dispatch(key).catch(refresh))
  }
  return { checking, send }
}

function useSaveMessage(
  props: Props,
  addressed: boolean,
  mentions: ReturnType<typeof useComposerMentions>,
  refreshBinding: (() => unknown) | null,
) {
  const { conversationId, identity, onSent } = props
  const clear = props.held?.ask.knowledgePassage ? undefined : props.onClearIf
  const queryClient = useQueryClient()
  const write = useMessageReceipt(props, refreshBinding)
  const maySend = useMaySendWork(props)
  const live = useLiveMessage(props, write)
  const run = (intent: MessageAsk) => (intent.liveSelection ? live.send(intent) : write.run(intent))
  const sending = useRef(false)
  /** The draft, or a quick ask's words (Sophia asked, the draft left as it is). */
  const send = async (ask: MessageAsk, fromDraft: boolean, saved?: (id: string) => void) => {
    // Undefined too for an account forgotten meanwhile: its receipt never comes back into the cache.
    const intent = messageIntent(props, ask)
    if (sending.current || !maySend(intent)) return false
    sending.current = true
    const sent = await run(intent).finally(() => {
      sending.current = false
    })
    if (!sent) return false
    // The conversation erased while this was on its way: its receipt (its words) goes into no page and no list.
    if (props.gone()) return false
    // The receipt's message shows at once, and stays should reading the conversation again fail; then the list moves
    // too (its order, who wrote there).
    const pages = messagesKey(conversationId, accountOf(identity))
    const now = queryClient.setQueryData<ReadPages<MessageSent['message']>>(pages, (read) =>
      withMessage(read, sent.message),
    )
    void queryClient.invalidateQueries({ queryKey: pages })
    // Its row says it at once, before the list is read again (or should that read fail), but only while the thread
    // holds it as its newest message with words: withdrawn meanwhile, a later one said since, or the thread not held
    // here, the row says nothing from this receipt (Codex, CX-0022), and the list's own read says what is so.
    const last = lastSaid(now)
    if (last?.id === sent.message.id) {
      // Its data only: a list whose reads are failing still says so (PR #199 r4237298620).
      setListsData(queryClient, LISTS, (read) => ({
        ...read,
        conversations: withLastMessage(read.conversations, conversationId, last, now),
      }))
    }
    void queryClient.invalidateQueries({ queryKey: LISTS })
    onSent(sent)
    saved?.(sent.message.id)
    // Asked of the view: this field may be gone by now, and the words written since are the view's.
    if (fromDraft) clearAcceptedDraft(sent.message.text ?? ask.text, clear, addressed ? mentions : null)
    return true
  }
  return { write: { ...write, busy: write.busy || live.checking }, send }
}

function messageIntent(props: Props, ask: MessageAsk): MessageAsk {
  if (props.held) return props.held.ask
  if (props.mayAskFinch && plainFinchAsk(ask)) return { ...ask, finchReplyScope: finchWorkOf(props) }
  return ask
}

function ordinarySendAllowed(
  props: Props,
  write: ReturnType<typeof useMessageReceipt>,
  state: { asks: boolean; canAsk: boolean; admitted: boolean; passage: PassageRetryReadiness | null },
) {
  const held = props.held?.ask
  if (state.passage) return state.passage === 'available'
  if (held?.liveSelection || (held?.simulationSelection && !simulatedWork(props.identity))) return false
  return state.admitted && (!state.asks || state.canAsk || Boolean(write.unknown?.simulationSelection))
}

function canAskWithoutContext(admitted: boolean, slot: string | null, mentions: readonly string[]) {
  return admitted && slot === null && mentions.length === 0
}

/** The message's write: the held intent again, or the draft as a new one; the draft cleared only if unchanged. */
function useWorkAdmission(props: Props, addressed: boolean, asks: boolean) {
  const { projectId, me, conversationId, identity } = props
  const { artifact, slot } = props.context
  const mentions = useComposerMentions(
    { projectId, me, conversationId, identity, slot },
    addressed && visibleArtifact(artifact),
    props.held,
  )
  const pilot = usePilot()
  const simulated = simulatedWork(identity)
  const simulation = useSimulatedAskBinding({ projectId, token: identity.token, me }, simulated)
  const { write, send } = useSaveMessage(props, addressed, mentions, simulation.refresh)
  const online = useOnline()
  const message = messageAdmission(props, addressed, online, mentions.ready)
  const ordinary = ordinaryAskContext(
    addressed,
    (simulated || props.mayAskFinch !== undefined) && asks,
    slot,
    mentions.ids.length,
  )
  const liveAllowed = LIVE_WORK_ASK && pilotConversation(pilot?.grant, projectId, me, conversationId)
  const live = useLiveAskAction(
    liveScope(props),
    {
      draft: props.draft,
      admitted: liveAllowed,
      mayRead: () => pilotConversation(pilot?.current(), projectId, me, conversationId),
      available: canAskWithoutContext(message.admitted && !write.busy, slot, mentions.ids),
      canRecover: online && props.canSend,
      held: props.held,
    },
    send,
  )
  return { mentions, simulation, online, write, send, liveAllowed, live, ...message, ...ordinary }
}

/** Keep the original held intent and key, and clear the draft only when its words were recorded. */
function useMessageWrite(props: Props, addressed: boolean, asks: boolean) {
  const { draft } = props
  const admission = useWorkAdmission(props, addressed, asks)
  const {
    write,
    send,
    online,
    liveAllowed,
    live,
    mentions,
    simulation,
    addressedDraft,
    contextConflict,
    unavailable,
    admitted,
  } = admission
  const canAsk = admission.canAsk && simulation.available && !contextConflict
  const passage = passageRetryReadiness(props, online, admitted)
  const allowed = pendingFinchRecovery(props)
    ? admitted && recoveringFinch(props)
    : ordinarySendAllowed(props, write, { asks, canAsk, admitted, passage })
  const ready = allowed && (write.unknown?.text ?? draft).trim() !== ''
  const go = async () => {
    if (write.busy || !ready) return
    const original = write.unknown
    if (!original && asks && props.mayAskFinch && !props.mayAskFinch()) return
    if (passage && !original?.knowledgePassage) return
    const intent = draftAsk(draft.trim(), asks, addressedDraft, props.context, mentions.ids)
    await send(original ?? withSimulationSelection(intent, simulation.observed), true)
  }
  /** A quick ask: whether it is in, or went unanswered or refused (null when it wasn't sent at all). */
  const quick = async (words: string) =>
    admitted && canAsk && !write.busy && !write.unknown && (!props.mayAskFinch || props.mayAskFinch())
      ? await send(withSimulationSelection({ text: words, askSophia: true }, simulation.observed), false)
      : null
  const offline = !online
  const liveReady = live?.ready === true
  const line = lineOf(
    write,
    offline,
    draft,
    hideHeldTarget(unavailable, write.unknown, liveAllowed) && !liveReady,
    allowed || liveReady,
  )
  return {
    busy: write.busy,
    ready,
    go,
    quick,
    ...line,
    simulationUnavailable: !simulation.available,
    contextConflict,
    held: write.unknown,
    offline,
    passage,
    live,
    mentions: mentions.controls,
    researchMentionFree: mentions.ids.length === 0,
    local: { send, admitted, blocked: write.busy },
  }
}

function hideHeldTarget(unavailable: boolean, held: MessageAsk | null, liveAllowed: boolean) {
  return unavailable || (!!held?.liveSelection && !liveAllowed)
}

function ordinaryAskContext(addressed: boolean, explicitAsk: boolean, slot: string | null, mentions: number) {
  const ordinaryAsk = addressed && explicitAsk
  return {
    addressedDraft: addressed && !ordinaryAsk,
    contextConflict: ordinaryAsk && (slot !== null || mentions > 0),
  }
}

function withSimulationSelection(intent: MessageAsk, observed: string | undefined): MessageAsk {
  return intent.askSophia && observed ? { ...intent, simulationSelection: observed } : intent
}

function clearAcceptedDraft(
  text: string,
  clear: Props['onClearIf'] | undefined,
  mentions: ReturnType<typeof useComposerMentions> | null,
) {
  if (!clear || (mentions && !mentions.clearIf(mentions.ids, text))) return
  clear(text)
}

/**
 * What the field's line says, and whether politely: offline, what waits (offlineWords), in place of what the last press
 * met; else that press's end.
 */
function lineOf(
  write: { busy: boolean; unknown: MessageAsk | null; refused: string | null },
  offline: boolean,
  draft: string,
  hideHeldWords: boolean,
  allowed: boolean,
): { words: string | null; polite: boolean } {
  if (hideHeldWords && write.unknown) {
    return { words: 'Not confirmed. Retry when the original target is available.', polite: true }
  }
  if (write.unknown?.finchReplyScope) {
    return {
      words: allowed
        ? 'Message not confirmed. Check whether it was saved.'
        : 'Message not confirmed. The receipt can be checked when this Work is available.',
      polite: true,
    }
  }
  const held = write.unknown ? firstWords(write.unknown.text) : null
  const waits = offline ? offlineWords({ going: write.busy, held, written: draft.trim() !== '' }) : null
  if (waits) return { words: waits, polite: true }
  if (held !== null) {
    return {
      words: allowed
        ? `Not confirmed: “${held}”. Retry uses the original request.`
        : 'Not confirmed. Retry when the original destination is available.',
      polite: true,
    }
  }
  return { words: write.refused, polite: false }
}

/**
 * The field's suggestion (docs/plans/next-ask.md): none while a message is held, a refusal stands or the conversation is
 * not read; shown only at an empty field; Tab puts it in with «Ask Sophia» on.
 */
function useComposerNext(props: Props, quiet: boolean, go: () => Promise<void>) {
  const next = useNextAsk(
    props.next,
    props.conversationId,
    props.identity,
    quiet || props.refused !== null || !props.canSend,
  )
  const shown = props.draft === '' ? next.suggestion : null
  // A question written while Sophia is not asked (and nothing held): Tab asks her too (docs/plans/question-asks.md).
  const asked = quiet || props.askSophia
  const onKey = useFieldKeys(
    props.draft,
    { shown, asked },
    {
      accept: () => {
        if (!shown) return
        props.onDraft(shown.words)
        props.onAskSophia(true)
      },
      putAway: next.putAway,
      ask: () => props.onAskSophia(true),
      send: () => void go(),
    },
  )
  return { id: next.id, shown, hint: hintOf(shown, !asked && isQuestion(props.draft)), quick: next.quick, onKey }
}

/** The key cap's words: the suggestion's at the empty field, or a question's while Sophia is not asked; else none. */
function hintOf(shown: Suggestion | null, question: boolean): KeyHint | null {
  if (shown)
    return {
      why: shown.why,
      // Why, too, for the keyboard and a screen reader (Codex on #262); a suggestion ending in «?» takes no full stop.
      description: `Suggested: ${/[?.!]$/u.test(shown.words) ? shown.words : `${shown.words}.`} ${shown.why}. Tab puts it in the field; Escape puts it away.`,
    }
  if (question)
    return { why: 'A question: Tab asks Sophia too', description: 'A question: Tab asks Sophia to answer it too.' }
  return null
}

/** The field and its presses: the suggestion's key cap beside the words, «Ask Sophia», Send. */
function FieldBox(props: {
  draft: string
  onDraft: (text: string) => void
  grows: RefObject<HTMLTextAreaElement | null>
  readOnly: boolean
  separateDraft: string | undefined
  next: ReturnType<typeof useComposerNext>
  children: ReactNode
}) {
  const { shown, hint, id } = props.next
  return (
    <div className="conv-field-box">
      <textarea
        aria-label={FIELD}
        placeholder={shown?.words ?? FIELD}
        aria-describedby={props.separateDraft ?? (hint ? id : undefined)}
        ref={props.grows}
        rows={1}
        value={props.draft}
        readOnly={props.readOnly}
        onChange={(e) => props.onDraft(e.target.value)}
        onKeyDown={props.separateDraft ? undefined : props.next.onKey}
      />
      {hint && <NextAskHint id={id} description={hint.description} why={hint.why} />}
      {props.children}
    </div>
  )
}

function ReplyContext({ reply }: Pick<Props['context'], 'reply'>) {
  if (!reply) return null
  return (
    <div className="conv-reply-target">
      <p role="status">{reply.label ?? 'This reply target is unavailable.'}</p>
      {reply.remove && (
        <button type="button" className="text-button" onClick={reply.remove}>
          Cancel reply
        </button>
      )}
    </div>
  )
}

/** Restore focus when checking reply availability made the quick-ask row disappear. */
function useQuickAsk(
  surface: RefObject<HTMLDivElement | null>,
  quick: ReturnType<typeof useMessageWrite>['quick'],
  held: boolean,
  checking: boolean,
) {
  const [returnTo, setReturnTo] = useState<{ words: string; press: HTMLButtonElement } | null>(null)
  useLayoutEffect(() => {
    if (!returnTo) return
    const active = document.activeElement
    if (active !== document.body && active !== returnTo.press) {
      setReturnTo(null)
      return
    }
    if (!held && checking) return
    quickAskFocus(surface.current, held, returnTo.words)?.focus({ preventScroll: true })
    setReturnTo(null)
  }, [returnTo, held, checking, surface])
  return async (words: string, press: HTMLButtonElement) => {
    if ((await quick(words)) === false) setReturnTo({ words, press })
  }
}

function quickAskFocus(surface: HTMLDivElement | null, held: boolean, words: string) {
  if (!surface) return null
  if (held) return surface.querySelector<HTMLButtonElement>('.conv-send')
  const chip = [...surface.querySelectorAll<HTMLButtonElement>('.conv-quick button')].find(
    (button) => button.textContent === words,
  )
  return chip ?? surface.querySelector('textarea')
}

const contextReadOnly = ({ context, held }: Props) =>
  context.reply?.label === null || !visibleArtifact(context.artifact) || (!!context.artifact.versionId && held !== null)

function ComposeContext({ props, mentions, addressed }: { props: Props; mentions: ReactNode; addressed: boolean }) {
  const { reply, artifact, onArtifact } = props.context
  if (!addressed && !reply && !artifact.versionId && !onArtifact) return null
  return (
    <div className="conv-compose-context">
      <ReplyContext reply={reply} />
      <div className="conv-compose-tools" role="group" aria-label="Message context">
        <ReplyArtifact
          projectId={props.projectId}
          identity={props.identity}
          artifact={artifact}
          onSelect={onArtifact}
        />
        {visibleArtifact(artifact) && mentions}
      </div>
    </div>
  )
}

export function ConversationComposer(props: Props) {
  const addressed = usesAddressedInput(props.held)
  const asks =
    props.held?.ask.askSophia ??
    (props.askSophia &&
      (!addressed || simulatedWork(props.identity) || props.mayAskFinch !== undefined || props.draft.trim() !== ''))
  const write = useMessageWrite(props, addressed, asks)
  const slow = useSlow(write.busy)
  return (
    <form
      className="conv-compose"
      aria-label="Conversation composer"
      onSubmit={(e) => {
        e.preventDefault()
        void write.go()
      }}
    >
      {props.notice && <p className="conv-note conv-notice">{props.notice}</p>}
      <MessageSurface {...{ props, addressed, asks, write }} />
      <SlideControl {...{ props, addressed, write }} />
      <LiveWorkAskControl action={write.live} />
      <ResearchControl {...{ props, write, addressed }} />
      {asks && !write.held && write.simulationUnavailable && (
        <p className="conv-note">Connect an eligible simulated OpenAI binding in Resources to ask Sophia.</p>
      )}
      {write.contextConflict && (
        <p className="conv-note">
          Remove the reply target, attachment or mentions to send an ordinary question to Sophia.
        </p>
      )}
      <Note words={write.words} slow={slow} polite={write.polite} />
    </form>
  )
}

function SlideControl({
  props,
  addressed,
  write,
}: {
  props: Props
  addressed: boolean
  write: ReturnType<typeof useMessageWrite>
}) {
  if (!import.meta.env.DEV) return null
  const { send, admitted, blocked } = write.local
  const text = props.draft.trim()
  if (
    !localSlideRequest(text) ||
    addressed ||
    !admitted ||
    props.held ||
    blocked ||
    props.context.slot ||
    props.mayAskFinch
  )
    return null
  return (
    <LocalSlideAction
      projectId={props.projectId}
      identity={props.identity}
      conversationId={props.conversationId}
      save={(saved) => send({ text, askSophia: false }, true, saved)}
    />
  )
}

function ResearchControl({
  props,
  write,
  addressed,
}: {
  props: Props
  write: ReturnType<typeof useMessageWrite>
  addressed: boolean
}) {
  const research = useResearchAccess(props, addressed)
  if (!research) return null
  const available =
    props.canSend &&
    props.context.slot === null &&
    write.researchMentionFree &&
    !write.busy &&
    !write.offline &&
    !write.held
  return <WorkResearch key={props.conversationId} {...props} available={available} {...research} />
}

function useResearchAccess({ projectId, me, conversationId }: Props, addressed: boolean) {
  const pilot = usePilot()
  const local = LOCAL_WORK_RESEARCH && addressed && pilot?.grant?.kind === 'isolated'
  if (local) return { funded: false, mayStart: () => pilot.current()?.kind === 'isolated' }
  if (!CREATIVE_FLOW_RESEARCH_EXPLORE || !pilotConversation(pilot?.grant, projectId, me, conversationId)) return null
  return {
    funded: true,
    mayStart: () => pilotConversation(pilot?.current(), projectId, me, conversationId),
  }
}

const PASSAGE_RETRY_WORDS: Record<PassageRetryReadiness, string> = {
  offline: 'Reconnect to retry the original request.',
  thread: 'Read this conversation again before retrying.',
  checking: 'Checking conversation access…',
  unverified: 'Conversation access couldn’t be confirmed.',
  available: 'Retry uses the original question and passage.',
}

function PassageRetryContext({
  id,
  state,
  onCheck,
}: {
  id: string
  state: PassageRetryReadiness
  onCheck: () => void
}) {
  return (
    <div className="conv-destination">
      <strong id={`${id}-purpose`}>Ask Sophia about the original Knowledge passage</strong>
      <p className="conv-destination-note" id={id} role="status" data-tip-clear>
        <span>Visible to project members. {PASSAGE_RETRY_WORDS[state]}</span>
        {state === 'unverified' && (
          <button type="button" className="text-button" onClick={onCheck}>
            Check conversation access
          </button>
        )}
      </p>
      <span id={`${id}-draft`}>Your conversation draft stays separate.</span>
    </div>
  )
}

function ComposerRecipient({
  props,
  addressed,
  asks,
  write,
  passageId,
  checkPassageAccess,
}: {
  props: Props
  addressed: boolean
  asks: boolean
  write: ReturnType<typeof useMessageWrite>
  passageId: string
  checkPassageAccess: () => void
}) {
  const { passage, offline, live } = write
  if (passage) return <PassageRetryContext id={passageId} state={passage} onCheck={checkPassageAccess} />
  if (pendingFinchRecovery(props)) return <FinchReceiptRecipient {...props} />
  return (
    <WorkRecipient
      destination={workDestination(asks)}
      readiness={props.readiness}
      teamOnly={
        finchReplyTeamOnly(props.readiness) ||
        (addressed && ((!simulatedWork(props.identity) && !props.mayAskFinch) || props.context.slot !== null))
      }
      fixed={props.held !== null}
      online={!offline}
      checking={props.checking}
      separateAskAvailable={live?.sendsDraft === true}
      onChoose={props.onAskSophia}
      onCheck={props.onCheck}
    />
  )
}

function FinchReceiptRecipient({ held, onHeld, onAskSophia, onRefused }: Props) {
  return (
    <div className="conv-destination">
      <strong>Message Sophia</strong>
      <button
        type="button"
        className="text-button"
        disabled={held?.sending === true}
        onClick={() => {
          onHeld(null)
          onAskSophia(false)
          onRefused(null)
        }}
      >
        Keep draft and choose Message team
      </button>
    </div>
  )
}

function MessageSurface({
  props,
  addressed,
  asks,
  write,
}: {
  props: Props
  addressed: boolean
  asks: boolean
  write: ReturnType<typeof useMessageWrite>
}) {
  const { draft, onDraft } = props
  const { busy, ready, quick, held, offline, passage, mentions } = write
  const sophiaAvailable = !addressed && props.readiness.state === 'available'
  const next = useComposerNext(props, props.held !== null || !sophiaAvailable, write.go)
  const surface = useRef<HTMLDivElement>(null)
  const passageId = useId()
  const grows = useGrowing(draft)
  const ask = useQuickAsk(surface, quick, held !== null, props.checking)
  const checkPassageAccess = () => {
    surface.current?.querySelector<HTMLButtonElement>('.conv-send')?.focus({ preventScroll: true })
    props.onCheck()
  }
  return (
    <div ref={surface} className="conv-compose-surface" data-addressed={addressed || undefined}>
      {!passage && <ComposeContext props={props} mentions={mentions} addressed={addressed} />}
      <ComposerRecipient {...{ props, addressed, asks, write, passageId, checkPassageAccess }} />
      <FieldBox
        draft={draft}
        grows={grows}
        readOnly={contextReadOnly(props)}
        separateDraft={passage ? `${passageId}-draft` : undefined}
        next={next}
        onDraft={(text) => {
          if (addressed && !simulatedWork(props.identity) && !props.mayAskFinch && draft.trim() === '' && !props.held)
            props.onAskSophia(false)
          onDraft(text)
        }}
      >
        <SendButton
          ready={ready}
          busy={busy}
          label={sendLabel(busy, held, asks)}
          hidden={!!held?.liveSelection}
          description={passage ? `${passageId}-purpose ${passageId}` : undefined}
        />
      </FieldBox>
      {props.canSend && sophiaAvailable && (
        <QuickAsks
          asks={next.quick}
          away={draft.trim() !== '' || held !== null || offline}
          busy={busy}
          onAsk={(w, press) => void ask(w, press)}
        />
      )}
    </div>
  )
}

/**
 * Under the field: what the last press met, or that the wait goes on, said at once; offline, what waits, said politely
 * from a line there before it speaks (a live region added with its words is often not read), out of sight while empty.
 */
function Note({ words, slow, polite }: { words: string | null; slow: boolean; polite: boolean }) {
  const said = words ?? (slow ? SLOW_NOTE : null)
  return (
    <>
      {said && !polite && (
        <p className="conv-note" role="alert">
          {said}
        </p>
      )}
      <p className={polite ? 'conv-note' : 'sr-only'} role="status">
        {polite ? said : null}
      </p>
    </>
  )
}

/** Grows a field with its words where the browser has no `field-sizing: content` (up to its CSS max-height). */
function useGrowing(words: string) {
  const field = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = field.current
    if (!el || CSS.supports('field-sizing', 'content')) return
    el.style.height = 'auto'
    el.style.height = `${String(el.scrollHeight)}px`
  }, [words])
  return field
}

/**
 * The quick asks, under the empty field: each sends its words with Sophia asked; those asked lately and the one the
 * field suggests are left out (next-ask.ts). Away (words written, a message waiting), the row keeps its height unseen,
 * and emptied it keeps it too, so the thread above never jumps.
 */
function QuickAsks(props: {
  asks: readonly string[]
  away: boolean
  busy: boolean
  onAsk: (words: string, press: HTMLButtonElement) => void
}) {
  return (
    <div className="conv-quick" role="group" aria-label="Ask Sophia in one press" data-away={props.away || undefined}>
      {props.asks.map((words) => (
        <button
          key={words}
          type="button"
          aria-disabled={props.busy || undefined}
          onClick={(e) => props.onAsk(words, e.currentTarget)}
        >
          {words}
        </button>
      ))}
    </div>
  )
}

function sendLabel(busy: boolean, held: MessageAsk | null, asks: boolean): string {
  if (held?.finchReplyScope) return 'Check sent message'
  if (busy) return 'Sending…'
  if (held) return 'Send original request again'
  return asks ? 'Send to Sophia' : 'Send to team'
}

/** Send: an arrow, lit once there is something to send; its name says when it is on its way. */
function SendButton({
  ready,
  busy,
  label,
  hidden,
  description,
}: {
  ready: boolean
  busy: boolean
  label: string
  hidden: boolean
  description: string | undefined
}) {
  if (hidden) return null
  return (
    <button
      type="submit"
      className="conv-send"
      data-ready={(ready && !busy) || undefined}
      data-busy={busy || undefined}
      aria-disabled={!ready || busy || undefined}
      aria-describedby={description}
    >
      {busy ? (
        <svg className="conv-send-arc" width="14" height="14" viewBox="0 0 14 14" aria-hidden>
          <path
            d="M7 1.5a5.5 5.5 0 1 1-5.5 5.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <Icon name="send" />
      )}
      <span className="sr-only">{label}</span>
    </button>
  )
}
