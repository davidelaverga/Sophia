// The chat's foot, at the bottom of the side panel: one message bar with its Send inside, as a chat has it. It writes
// to the room's discussion always, and to Sophia while the person can talk to her now; a switch at its start says
// which (docs/plans/room-discussion.md). Until her conversation is open, the way in (Chat with Sophia) sits above it
// (chat-view.ts). Whatever comes and goes (the consent, the status line, an error) sits above too, so the bar keeps
// its place, level with the dock. Enter sends; Shift+Enter starts a new line.
import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type {
  Snapshot,
  SophiaPresence,
  WorkspaceActionReadinessV1,
  WorkspaceMessageDestinationV1,
} from '@sophia/contracts'
import { Icon, Tip } from '@sophia/ui'
import { barCount, barFits } from './bar-length.ts'
import { startChat } from './chat-start.ts'
import {
  chatEntry,
  chatLine,
  chatStartWords,
  footError,
  waitsOnRoom,
  type ChatEntry,
  type ChatMoment,
} from './chat-view.ts'
import { createPortal } from 'react-dom'
import { ContinuityChoice } from './ContinuityChoice.tsx'
import { PendingMessages } from './PendingMessage.tsx'
import { usePendingRows } from './usePendingRows.ts'
import { barTarget, offlineBarWords, TARGET_WORDS, type Target } from './discussion-view.ts'
import { EMPTY_ROOM_DRAFT, sameRoomTarget, type RoomDraft } from './room-draft.ts'
import { MentionPicker, useMentions } from './MentionPicker.tsx'
import { ReplyingTo, useReplyBar, type Replying } from './ReplyingTo.tsx'
import { useRoomMessage } from './useRoomMessage.ts'
import { useRoomChatSend } from './useRoomChatSend.ts'
import { useWordsOffered } from './words-offered.ts'
import { getSnapshot } from '../../api/client.ts'
import { startExchange } from '../../api/exchange.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { roomBarMounted } from '../../app/type-tip.ts'
import { useOnline } from '../personal/online.ts'
import { snapshotKey } from '../studio/useProjectFeed.ts'
import type { ProjectRoom } from '../voice/useProjectRoom.ts'

interface Props {
  projectId: string
  identity: Identity
  snapshot: Snapshot | undefined
  room: ProjectRoom
  draft: RoomDraft
  onDraft: (draft: RoomDraft, expected?: RoomDraft) => void
  member: boolean
  onDismissPassage?: () => void
  /** Closes the panel, so the room's dock shows: where the panel covers it, its controls are out of reach. */
  onShowRoom: () => void
  /** The room's message being answered (A20, the vision flag's), and how to stop answering it. */
  replying?: Replying | null
  /** The saved draft’s parent, drawn from the current room discussion. */
  restoredReply?: Replying | null
  onStopReplying?: () => void
  /** A message goes from the bar: what came while the tab was hidden is behind the person (WhileAway.tsx). */
  onSend?: (() => void) | undefined
  /** Where the room's message on its way is drawn: the discussion's end (chat-pace.md); none, it isn't drawn. */
  pendingSlot?: HTMLElement | null
  /** This person's actor id, to know their own message in the discussion when the feed brings it first. */
  me?: string
}

/** Send, said first to whoever waits on it. */
const telling = (send: () => Promise<void>, onSend: (() => void) | undefined) =>
  onSend
    ? () => {
        onSend()
        return send()
      }
    : send

/** The room's message being answered, if any (A20): the bar moves to the room, and the reply goes with the message. */
function useReply(
  props: Props,
  bar: { target: Target; preview: Replying | null; replyAvailable: boolean; replySelectionPending: boolean },
  field: RefObject<HTMLTextAreaElement | null>,
) {
  const replying = bar.replySelectionPending ? null : bar.preview
  const picked = replying === props.replying ? replying : null
  const stop = () => {
    if (!bar.replyAvailable) return
    if (!bar.replySelectionPending && props.draft.target?.recipient === 'room' && props.draft.target.replyTo) {
      props.onDraft({ ...props.draft, target: { recipient: 'room', replyTo: null } }, props.draft)
    }
    props.onStopReplying?.()
  }
  useReplyBar(replying, picked, field, stop)
  return {
    replying: bar.target === 'room' ? replying : null,
    underWay: {
      id: replying?.id ?? null,
      done: () => {
        // A receipt for an earlier message must leave a newer draft addressed to the same parent intact.
        if (props.draft.text.trim() === '') stop()
      },
    },
    /** ✕: the reply goes and its button with it, so the focus goes to the field, the words kept. */
    stopHere: () => {
      stop()
      field.current?.focus({ preventScroll: true })
    },
  }
}

function useChatStart({ projectId, identity, room }: Pick<Props, 'projectId' | 'identity' | 'room'>) {
  const queryClient = useQueryClient()
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const askSophia = async () => {
    const fresh = await getSnapshot(identity.token, projectId)
    if (fresh.room.sophia.exchange !== 'none') return
    await startExchange(identity.token, fresh.room.id, crypto.randomUUID(), {
      expectedRoomRevision: fresh.room.revision,
      allowVision: false,
    })
  }
  /**
   * Joins in text mode and opens Sophia's exchange if none is open (chat-start.ts). Resolves to whether it went
   * through. Not in the call: the room says why (its note shows above this button too), and Sophia is not asked in.
   */
  const start = async (): Promise<boolean> => {
    if (starting) return false
    setStarting(true)
    setError(null)
    try {
      const { textMode, setTextMode, textModeNow, join } = room
      const ports = { textMode, setTextMode, textModeNow, join, askSophia }
      if (!(await startChat(ports))) return false
      await queryClient.invalidateQueries({ queryKey: snapshotKey(projectId, identity.name) })
      return true
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'The conversation could not start.')
      return false
    } finally {
      setStarting(false)
    }
  }
  return { starting, start, error }
}

interface StartProps {
  starting: boolean
  /**
   * The room: the button waits until the project has loaded and while a join is under way (a second join for the same
   * person would make LiveKit drop the first).
   */
  room: Pick<ProjectRoom, 'ready' | 'status'>
  member: boolean
  /** This person is in the call: then there is nothing to join, and nothing to warn of. */
  inRoom: boolean
  onStart: () => void
}

/**
 * The way in, above the message bar: it joins in text mode and asks Sophia into the conversation. Out of the call it
 * says it joins, and its line, read with it, what the others see (chatStartWords).
 */
function ChatStart({ starting, room, inRoom, onStart, member }: StartProps) {
  const ready = member && room.ready && room.status !== 'joining'
  const { label, note } = chatStartWords(inRoom, starting)
  const noteId = useId()
  return (
    <div className="chat-way">
      <button
        type="button"
        className="pill warm chat-start"
        // «Write to Sophia» sends the focus here (useAimFocus, write-to-sophia-focus.md).
        data-sophia-way
        disabled={starting || !ready}
        aria-describedby={note ? noteId : undefined}
        // Enter presses on keydown and repeats while held: the Enter that brought the focus here is not a second press.
        onKeyDown={(e) => {
          if (e.repeat) e.preventDefault()
        }}
        onClick={onStart}
      >
        {label}
      </button>
      {note && (
        <p id={noteId} className="chat-start-note">
          {note}
        </p>
      )}
    </div>
  )
}

interface BarProps {
  field: RefObject<HTMLTextAreaElement | null>
  /** Who it writes to, and the other one it can switch to (null: the room is the only one). */
  target: Target
  other: Target | null
  onSwitch: (target: Target) => void
  confirming: boolean
  description: string
  readOnly: boolean
  draft: string
  onDraft: (text: string) => void
  canSend: boolean
  send: () => Promise<void>
}

/** Who the bar writes to: a switch when there are two, words when the room is the only one. */
function TargetSwitch({
  target,
  other,
  onSwitch,
  confirming,
}: Pick<BarProps, 'target' | 'other' | 'onSwitch' | 'confirming'>) {
  if (confirming) return <span className="bar-target">Choose recipient</span>
  const words = TARGET_WORDS[target].label
  if (!other) return <span className="bar-target">{words}</span>
  const change = other === 'room' ? 'Change recipient to the room' : 'Change recipient to Sophia'
  return (
    <button
      type="button"
      className="bar-target has-tip"
      aria-label={`${words}. ${change}`}
      onClick={() => onSwitch(other)}
    >
      {words}
      <Tip label={change} side="top" />
    </button>
  )
}

/** How full the bar is once it nears the most one message holds, and past it by how much (as Personal's Count). */
function BarCount({ count }: { count: { length: number; most: number } }) {
  const over = count.length - count.most
  return (
    <p id="bar-count" className={`bar-count${over >= 0 ? ' full' : ''}`}>
      {count.length.toLocaleString('en-US')} / {count.most.toLocaleString('en-US')}
      {over > 0 ? ` · ${over.toLocaleString('en-US')} over` : over === 0 && ' · the most one message holds'}
    </p>
  )
}

function MessageBar({
  field,
  draft,
  onDraft,
  canSend,
  send,
  target,
  other,
  onSwitch,
  confirming,
  description,
  readOnly,
}: BarProps) {
  const count = barCount(target, draft)
  // Mounted, the room's bar lets the typing tip watch the page (type-anywhere-tip.md); gone, the watch stops.
  useEffect(() => roomBarMounted(), [])
  return (
    <>
      {/* Its own line over the bar: beside Send it would squeeze the field in the chat's narrow panel. */}
      {count && <BarCount count={count} />}
      <div className="message-bar" data-target={target}>
        <TargetSwitch target={target} other={other} onSwitch={onSwitch} confirming={confirming} />
        <label htmlFor="converse-draft" className="sr-only">
          {confirming ? 'Recovered room draft' : TARGET_WORDS[target].placeholder.replace('…', '')}
        </label>
        <textarea
          ref={field}
          id="converse-draft"
          data-chat-entry
          // Stray typing lands here (shortcuts.ts): a message begun without clicking the bar is still a message.
          data-typing-sink
          rows={1}
          // No maxLength: it counts UTF-16 units, not characters, and cuts a paste without a word. Past the most, the
          // count over the bar says how far over (room-message-length.md).
          aria-describedby={count ? `${description} bar-count` : description}
          value={draft}
          readOnly={readOnly}
          placeholder={confirming ? 'Recovered draft' : TARGET_WORDS[target].placeholder}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              if (canSend) void send()
            }
          }}
        />
        <button
          type="button"
          className="send has-tip"
          aria-label="Send"
          aria-describedby={description}
          disabled={!canSend}
          onClick={() => void send()}
        >
          <Icon name="send" />
          <Tip label="Send" keys="Enter" side="top" align="end" />
        </button>
      </div>
    </>
  )
}

interface LineProps {
  /** Sophia's presence while the bar is the way in, else undefined: the line is the bar's. */
  presence: SophiaPresence | undefined
  moment: ChatMoment
  /** The way back to voice: offered in the call only, since outside it there is no voice to go back to. */
  voice: boolean
  busy: boolean
  onVoice: () => void
  onShowRoom: () => void
}

/**
 * One line above the foot's control: why Send waits or that typing reaches Sophia, and the way back to voice. A line
 * that waits on the dock (waitsOnRoom) offers to show the room, where the panel covers it.
 */
function ChatLine({ presence, moment, voice, busy, onVoice, onShowRoom }: LineProps) {
  const text = presence ? chatLine(presence, moment) : null
  if (!text && !voice) return null
  return (
    <p className="chat-line" role="status">
      {text}
      {presence && waitsOnRoom(presence, moment) && (
        <button type="button" className="text-button chat-show-room" onClick={onShowRoom}>
          Show the room
        </button>
      )}
      {voice && (
        <button type="button" className="text-button" disabled={busy} onClick={onVoice}>
          Voice mode
        </button>
      )}
    </p>
  )
}

/** The foot's error (footError): announced when it is the chat's own, shown for the eye when it is the room's. */
function FootError({ error }: { error: { text: string; live: boolean } | null }) {
  if (!error) return null
  return (
    <p className="outcome" role={error.live ? 'status' : undefined} aria-hidden={error.live ? undefined : true}>
      {error.text}
    </p>
  )
}

/** After Chat with Sophia, the bar that takes the button's place takes the focus too: the person asked to type. */
function useTypeNext(entry: ChatEntry, field: RefObject<HTMLTextAreaElement | null>) {
  const asked = useRef(false)
  useEffect(() => {
    if (entry !== 'bar' || !asked.current) return
    asked.current = false
    field.current?.focus({ preventScroll: true })
  }, [entry, field])
  return asked
}

/**
 * What Send does and whether it can: to Sophia once she can take it; to the room once a message is written. A held
 * message (begun for Sophia, who can't take it now) sends nowhere until the person moves it; offline, nothing goes.
 */
function sendingTo(
  bar: { target: Target; held: boolean },
  at: {
    chat: { ready: boolean; busy: boolean; send: () => Promise<void> }
    toRoom: { state: string; send: () => Promise<void> }
    roomWritable: boolean
    starting: boolean
    draft: string
    online: boolean
  },
) {
  // Past the most a message holds, nothing goes: the count over the bar says how far over (bar-length.ts).
  const written = !!at.draft.trim() && barFits(bar.target, at.draft)
  if (bar.held || !at.online) return { can: false, send: () => Promise.resolve() }
  if (bar.target === 'sophia') {
    return { can: at.chat.ready && !at.chat.busy && !at.starting && written, send: at.chat.send }
  }
  return { can: at.roomWritable && !['sending', 'unknown'].includes(at.toRoom.state) && written, send: at.toRoom.send }
}

/**
 * What the bar's line says of the room's message. Offline (navigator.onLine false; a true proves nothing), what waits
 * in place of what it said, with no Try again that could only wait, beside what the room's note above already says
 * (offlineBarWords, costuras seam #8).
 */
function useFootWords(
  toRoom: { words: string | null; state: string; held: string | null },
  draft: string,
  roomNote: { text: string } | null,
) {
  const online = useOnline()
  // A message whose reply was lost says so on its own row, with Try again (PendingMessage): not twice.
  if (online) return { online, words: toRoom.state === 'unknown' ? null : toRoom.words, unknown: false }
  const field = { going: toRoom.state === 'sending', held: toRoom.held, written: draft.trim() !== '' }
  return { online, words: offlineBarWords(field, toRoom.words, roomNote?.text ?? null), unknown: false }
}

/** Back to voice from the chat's line: the pressed link goes; the focus stays at the bar. */
const backToVoice = (room: ProjectRoom, field: RefObject<HTMLTextAreaElement | null>) => () => {
  void room.setTextMode(false)
  field.current?.focus({ preventScroll: true })
}

/** The room's messages on their way, drawn at the discussion's end (chat-pace.md), until the discussion holds them. */
function OnItsWay({ toRoom, of, offline }: { toRoom: ReturnType<typeof useRoomMessage>; of: Props; offline: boolean }) {
  const rows = usePendingRows(toRoom, of.snapshot, of.me ?? null)
  if (!of.pendingSlot) return null
  return createPortal(<PendingMessages rows={rows} offline={offline} />, of.pendingSlot)
}

function roomScopeLine(destination: WorkspaceMessageDestinationV1, readiness: WorkspaceActionReadinessV1) {
  if (destination.recipient === 'sophia') {
    return 'Live exchange · Your typed message goes to Sophia. Her typed reply goes to you.'
  }
  return readiness.state === 'unverified'
    ? 'Room discussion · Visible to project members. Checking access…'
    : 'Room discussion · Visible to project members.'
}

function roomDraftReady(
  draft: RoomDraft,
  chat: ReturnType<typeof useRoomChatSend>,
  roomReady: boolean,
  replyAvailable: boolean,
): WorkspaceActionReadinessV1 {
  if (!draft.target) return { state: 'unverified' }
  if (draft.target.recipient === 'room') {
    if (!roomReady) return { state: 'unverified' }
    return replyAvailable ? { state: 'available' } : { state: 'unavailable', reason: 'reply_unavailable' }
  }
  if (!sameRoomTarget(draft.target, chat.currentTarget)) return { state: 'unavailable', reason: 'exchange_changed' }
  return chat.ready ? { state: 'available' } : { state: 'unavailable', reason: 'exchange_unavailable' }
}

function RoomScope({
  id,
  target,
  recovered,
  readiness,
  newExchange,
  roomWritable,
  select,
  discard,
  cancelReply,
}: {
  id: string
  target: Target
  recovered: boolean
  readiness: WorkspaceActionReadinessV1
  newExchange: boolean
  roomWritable: boolean
  select: (recipient: Target) => void
  discard: (() => void) | undefined
  cancelReply: (() => void) | undefined
}) {
  if (cancelReply) return <HeldReplyScope id={id} onReturn={cancelReply} />
  const destination: WorkspaceMessageDestinationV1 =
    target === 'room'
      ? { surface: 'room_chat', recipient: 'room', audience: 'project_members' }
      : { surface: 'room_chat', recipient: 'sophia', audience: 'live_exchange' }
  return (
    <p id={id} className="chat-line" role="status">
      {recovered ? 'Choose who receives this recovered draft.' : roomScopeLine(destination, readiness)}
      {readiness.state === 'unavailable' && readiness.reason.startsWith('exchange_') && (
        <>
          <span> Your draft is held for its original exchange.</span>
          {roomWritable && (
            <button type="button" className="text-button" onClick={() => select('room')}>
              Move it to the room
            </button>
          )}
        </>
      )}
      <UnavailableReplyDraft readiness={readiness} discard={discard} />
      {recovered && roomWritable && (
        <button type="button" className="text-button" onClick={() => select('room')}>
          Choose room discussion
        </button>
      )}
      {newExchange && (
        <button type="button" className="text-button" onClick={() => select('sophia')}>
          {recovered ? 'Choose live Sophia' : 'Use current exchange'}
        </button>
      )}
    </p>
  )
}

function HeldReplyScope({ id, onReturn }: { id: string; onReturn: () => void }) {
  return (
    <p id={id} className="chat-line" role="status">
      Finish your current draft before replying to the room.{' '}
      <button type="button" className="text-button" onClick={onReturn}>
        Return to draft
      </button>
    </p>
  )
}

function UnavailableReplyDraft({
  readiness,
  discard,
}: {
  readiness: WorkspaceActionReadinessV1
  discard: (() => void) | undefined
}) {
  if (readiness.state !== 'unavailable' || readiness.reason !== 'reply_unavailable') return null
  return (
    <>
      <span>The original reply target is unavailable.</span>
      {discard && (
        <button type="button" className="text-button" onClick={discard}>
          Discard draft
        </button>
      )}
    </>
  )
}

/** Just above the bar: what is being answered (A20), and whom the message will name (A37). */
function AboveBar(props: {
  reply: { replying: Replying | null; stopHere: () => void }
  mentions: ReturnType<typeof useMentions>
}) {
  return (
    <>
      <ReplyingTo replying={props.reply.replying} onStop={props.reply.stopHere} />
      {props.mentions.offered && <MentionPicker {...props.mentions} />}
    </>
  )
}

/**
 * Typed turns use the same admitted exchange and lifecycle handlers as voice, with no microphone required. The same
 * bar writes to the room's discussion, always (useRoomMessage).
 */
function roomReply({ draft, replying, restoredReply, member }: Props) {
  const replyTo = draft.target?.recipient === 'room' ? draft.target.replyTo : null
  const preview = replying?.id === replyTo ? replying : (restoredReply ?? null)
  const replySelectionPending = Boolean(replying && replying.id !== replyTo)
  const visibleReply = !replyTo || preview !== null
  const readable = member && visibleReply
  return {
    replyTo,
    preview,
    replySelectionPending,
    visibleReply,
    readable,
    readOnly: !readable || replySelectionPending,
  }
}

function useRoomRecipient(props: Props, chat: ReturnType<typeof useRoomChatSend>, bar: boolean) {
  const { draft, onDraft, snapshot } = props
  const written = draft.text.trim() !== ''
  const recovered = written && !draft.target
  const chosen = written || bar ? (draft.target?.recipient ?? null) : null
  const target = barTarget(chosen, bar && chat.mine)
  const roomTarget = { recipient: 'room', replyTo: null } as const
  const reply = roomReply(props)
  const { replySelectionPending, visibleReply } = reply
  const select = (recipient: Target) => {
    const selected = recipient === 'sophia' ? chat.currentTarget : roomTarget
    if (!selected || !visibleReply || replySelectionPending) return
    onDraft({ text: draft.text, target: selected }, draft)
    if (recipient === 'sophia') props.onStopReplying?.()
  }
  const roomReady = props.member && snapshot !== undefined
  return {
    written,
    recovered,
    target,
    select,
    ...reply,
    text: reply.readable ? draft.text : '',
    roomReady,
    readiness: roomDraftReady(draft, chat, roomReady, visibleReply),
    edit: (text: string) => {
      if (!visibleReply || replySelectionPending) return
      const fallback = target.target === 'room' ? roomTarget : chat.currentTarget
      onDraft({ text, target: draft.target ?? (recovered ? null : fallback) }, draft)
    },
  }
}

function useRoomDiscussion(
  props: Props,
  recipient: ReturnType<typeof useRoomRecipient>,
  field: RefObject<HTMLTextAreaElement | null>,
) {
  const { draft, onDraft, projectId, identity } = props
  const { target, recovered, roomReady, replyTo, replySelectionPending, visibleReply, preview } = recipient
  const reply = useReply(
    props,
    {
      target: target.target,
      preview,
      replyAvailable: visibleReply,
      replySelectionPending,
    },
    field,
  )
  const online = useOnline()
  const roomWritable = roomReady && online
  const roomBound = !replySelectionPending && !recovered && target.target === 'room'
  const mentions = useMentions(projectId, identity, roomBound)
  const restore = (text: string, sentReply: string | null) => {
    const updated = { text, target: { recipient: 'room', replyTo: sentReply } } as const
    onDraft(updated, text ? undefined : draft)
  }
  const toRoom = useRoomMessage(projectId, identity, roomBound ? draft.text : '', restore, {
    reply: { ...reply.underWay, id: replyTo },
    mentions: mentions.underWay,
    allowed: roomWritable,
    mayRestore: roomBound,
  })
  return { mentions, reply, toRoom, roomWritable }
}

function useRoomComposer(props: Props, field: RefObject<HTMLTextAreaElement | null>) {
  const { projectId, identity, snapshot, room, draft, onDraft } = props
  useWordsOffered(draft, onDraft)
  const { starting, start, error: startError } = useChatStart({ projectId, identity, room })
  const chat = useRoomChatSend(props, Boolean(props.replying))
  const inRoom = room.status === 'live' || room.status === 'reconnecting'
  const entry = chatEntry(inRoom, chat.presence)
  const asked = useTypeNext(entry, field)
  const bar = entry === 'bar'
  const recipient = useRoomRecipient(props, chat, bar)
  const discussion = useRoomDiscussion(props, recipient, field)
  const begin = async () => {
    if (!recipient.written && draft.target) onDraft(EMPTY_ROOM_DRAFT, draft)
    asked.current = true
    if (!(await start())) asked.current = false
  }
  const moment = { starting, live: room.status === 'live', mine: chat.mine, textMode: room.textMode }
  const error = footError(room.error, inRoom, chat.error, bar ? null : startError)
  const foot = useFootWords(discussion.toRoom, draft.text, error)
  return { chat, bar, recipient, discussion, begin, moment, error, foot, inRoom, snapshot }
}

function PendingComposerContext({
  delivery,
  dismissPassage,
  focus,
}: {
  delivery: ReturnType<typeof useRoomChatSend>['delivery']
  dismissPassage: (() => void) | undefined
  focus: () => void
}) {
  return (
    <>
      {delivery.recovered && (
        <p className="outcome" role="status">
          Not confirmed: a previous typed message to Sophia may have arrived.{' '}
          <button
            type="button"
            className="text-button"
            onClick={() => {
              delivery.dismiss()
              focus()
            }}
          >
            Dismiss
          </button>
        </p>
      )}
      {dismissPassage && (
        <p className="outcome" role="status">
          A report passage is ready for Sophia. Finish your current draft to open it.{' '}
          <button
            type="button"
            className="text-button"
            onClick={() => {
              dismissPassage()
              focus()
            }}
          >
            Dismiss passage
          </button>
        </p>
      )}
    </>
  )
}

export function Composer(props: Props) {
  const field = useRef<HTMLTextAreaElement>(null)
  const view = useRoomComposer(props, field)
  const { chat, bar, recipient, discussion, begin, moment, error, foot, inRoom, snapshot } = view
  const { target } = recipient
  const { projectId, identity, room, onShowRoom } = props
  return (
    <div className="composer">
      <ContinuityChoice projectId={projectId} identity={identity} cursor={snapshot?.cursor} withBar={bar} />
      <ChatLine
        presence={bar && target.target === 'sophia' ? chat.presence : undefined}
        moment={moment}
        voice={room.textMode && !moment.starting && inRoom}
        busy={chat.busy}
        onVoice={backToVoice(room, field)}
        onShowRoom={onShowRoom}
      />
      <OnItsWay toRoom={discussion.toRoom} of={props} offline={!foot.online} />
      <FootError error={error} />
      {props.member && (
        <PendingComposerContext
          delivery={chat.delivery}
          dismissPassage={props.onDismissPassage}
          focus={() => field.current?.focus({ preventScroll: true })}
        />
      )}
      {foot.words && (
        <p className="outcome" role="status">
          {foot.words}
        </p>
      )}
      {!bar && (
        <ChatStart
          starting={moment.starting}
          room={room}
          member={props.member}
          inRoom={inRoom}
          onStart={() => void begin()}
        />
      )}
      <AboveBar reply={discussion.reply} mentions={discussion.mentions} />
      <RoomMessageFields props={props} view={view} field={field} />
    </div>
  )
}

function RoomMessageFields({
  props,
  view,
  field,
}: {
  props: Props
  view: ReturnType<typeof useRoomComposer>
  field: RefObject<HTMLTextAreaElement | null>
}) {
  const { draft } = props
  const { recipient, moment, foot, chat, discussion } = view
  const { target, readiness, recovered, replySelectionPending, readOnly, text, written, roomReady, select, edit } =
    recipient
  const { roomWritable, toRoom } = discussion
  const description = useId()
  const exchangeChanged = readiness.state === 'unavailable' && readiness.reason === 'exchange_changed'
  const sending = sendingTo(target, {
    chat,
    toRoom,
    starting: moment.starting,
    draft: draft.text,
    online: foot.online,
    roomWritable,
  })
  const shownReadiness: WorkspaceActionReadinessV1 = written
    ? readiness
    : { state: roomReady ? 'available' : 'unverified' }
  return (
    <>
      <RoomScope
        id={description}
        target={target.target}
        recovered={recovered}
        readiness={shownReadiness}
        roomWritable={roomWritable}
        discard={discardStaleReply(props, discussion, field)}
        cancelReply={replySelectionPending ? discussion.reply.stopHere : undefined}
        newExchange={chat.ready && (recovered || exchangeChanged)}
        select={(to) => {
          select(to)
          field.current?.focus({ preventScroll: true })
        }}
      />
      <MessageBar
        field={field}
        draft={text}
        readOnly={readOnly}
        confirming={recovered}
        description={description}
        onDraft={edit}
        canSend={!replySelectionPending && readiness.state === 'available' && sending.can}
        send={telling(sending.send, props.onSend)}
        target={target.target}
        other={!replySelectionPending && roomWritable && readiness.state !== 'unavailable' ? target.other : null}
        onSwitch={select}
      />
    </>
  )
}

/** Discard only the unsent draft. The discussion's pending receipt has its own admission key and recovery. */
function discardStaleReply(
  props: Props,
  discussion: ReturnType<typeof useRoomDiscussion>,
  field: RefObject<HTMLTextAreaElement | null>,
) {
  if (!props.member) return undefined
  return () => {
    props.onDraft({ text: '', target: { recipient: 'room', replyTo: null } }, props.draft)
    props.onStopReplying?.()
    discussion.mentions.underWay.done()
    field.current?.focus({ preventScroll: true })
  }
}
