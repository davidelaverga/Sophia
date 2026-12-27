// The room's side panel, as meeting apps have it: the chat and the brief beside the stage, one at a time, opened
// from the stage's corner and closed from the panel's own header (or Esc). Both stay mounted while hidden, so an
// unsent message or a brief edit in progress is never lost. On a phone the panel covers the room.
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Icon, Tabs, Tip, type IconName } from '@sophia/ui'
import { useBeside } from '../../app/panel/useBeside.ts'
import { ShortcutScope } from '../../app/shortcuts.ts'
import type { Snapshot } from '@sophia/contracts'
import { authorLabel } from '../conversation/conversation-view.ts'
import { DOCK } from '../voice/dock-words.ts'
import { noteRole } from '../voice/call-end.ts'
import type { ProjectRoom } from '../voice/useProjectRoom.ts'
import {
  changedUnseen,
  focusOnOpen,
  focusStep,
  isNew,
  PANEL_TITLE,
  PANELS,
  PEEK_MS,
  peekOf,
  seenNow,
  type Panel,
  type Peek,
  type Seen,
} from './side-panel.ts'
import { useKnownNames } from './useKnownNames.ts'

interface PanelProps {
  open: Panel | null
  coversStage: boolean
  /** The corner toggle that opened the panel, or last swapped it: closing hands the focus back to it. */
  opener: Panel | null
  /** «Write to Sophia» presses, counted: each sends the focus to her way in (useAimFocus). */
  aim?: number
  /** A tab inside the panel, its Close or Esc. */
  onOpen: (panel: Panel | null) => void
  onClose?: () => void
  chat: ReactNode
  /** Everyone in the call, with an admin's acts on each (host-controls.md). */
  people: ReactNode
  brief: ReactNode
  /**
   * The call's switches (microphone, and camera or screen while on). The head shows them where the panel covers
   * the room, so what this person is sending is never out of sight; beside the room, the dock already does.
   */
  call: ReactNode
  /**
   * Said under the head where the panel covers the dock that says it: what stopped a device, or why the call ended or
   * failed (panelNote).
   */
  note: string | null
  /** The RoomDock's call note, announced here while the stage is inert. */
  roomNote: string | null
}

/** The control a panel's focus goes to as it opens (focusOnOpen): the message bar, or the panel's tab. */
function openingTarget(open: Panel, root: HTMLElement | null): HTMLElement | null {
  const entry = root?.querySelector<HTMLElement>('[data-chat-entry]') ?? null
  const kind = !entry ? null : entry instanceof HTMLTextAreaElement ? 'bar' : 'start'
  const lands = focusOnOpen(open, window.matchMedia('(pointer: fine)').matches, kind)
  return lands === 'bar' ? entry : (root?.querySelector<HTMLElement>(`#side-tab-${open}`) ?? null)
}

/** A linked panel or a viewport change can cover the stage without opening a new tab. */
function focusWhenStageCovered(open: Panel, root: HTMLElement, studio: Element | null) {
  // The browser may already have cleared focus from the newly inert stage.
  const active = document.activeElement
  if (active === document.body || studio?.querySelector('.room-stage')?.contains(active)) {
    root.querySelector<HTMLElement>(`#side-tab-${open}`)?.focus({ preventScroll: true })
  }
}

/**
 * Opening moves focus in: to the message bar where a keyboard is at hand, else to the tab (no keyboard jumps up on a
 * phone, and Chat with Sophia is never focused by an opening, for a stray Space to press: only «Write to Sophia», a
 * press toward her, puts the focus there, useAimFocus). Closing hands it back to the corner toggle that opened the
 * panel, or last swapped it, also after another tab was chosen inside (focusStep).
 */
function usePanelFocus(
  open: Panel | null,
  opener: Panel | null,
  coversStage: boolean,
  panel: RefObject<HTMLElement | null>,
) {
  const previous = useRef({ open, coversStage: false })
  useEffect(() => {
    const move = focusStep(previous.current.open, open, opener)
    const justCovered = coversStage && !previous.current.coversStage
    previous.current = { open, coversStage }
    const root = panel.current
    if (!root) return
    const studio = root.closest('.studio')
    if (move) {
      const target =
        'in' in move
          ? openingTarget(move.in, root)
          : studio?.querySelector<HTMLElement>(`.panel-toggles [data-panel="${move.back}"]`)
      target?.focus({ preventScroll: true })
    } else if (justCovered && open) {
      focusWhenStageCovered(open, root, studio)
    }
  }, [open, opener, coversStage, panel])
}

/**
 * After each «Write to Sophia» press, the focus goes to her way in (Join in text to chat with Sophia), whether the press
 * opened the chat or found it open (write-to-sophia-focus.md). Declared after usePanelFocus, it runs after the opening's
 * own focus and wins. Where there is no way in to press (in her conversation already, or the room not ready), the focus
 * stays where it was. The count at mount is taken as seen, so a panel mounted again moves nothing.
 */
function useAimFocus(aim: number, panel: RefObject<HTMLElement | null>) {
  const seen = useRef(aim)
  useEffect(() => {
    if (aim === seen.current) return
    seen.current = aim
    panel.current?.querySelector<HTMLElement>('[data-sophia-way]:not(:disabled)')?.focus({ preventScroll: true })
  }, [aim, panel])
}

/**
 * Esc closes the panel from inside it (its own handler) and from nowhere: with the focus on no control, as after a
 * click on the messages, a letter goes to the chat's foot (shortcuts.ts) and Esc is the one key that closes. A
 * control outside the panel keeps its own keys.
 */
function useEscFromNowhere(open: Panel | null, onOpen: (panel: Panel | null) => void) {
  // A project kept out of sight for its call takes no keys, Esc included (ShortcutScope).
  const scoped = useContext(ShortcutScope)
  useEffect(() => {
    if (!open || !scoped) return undefined
    const onKey = (e: KeyboardEvent) => {
      const at = e.target instanceof HTMLElement ? e.target : null
      // The controls that open it are its own: pressed there again or closed from there, it is the same.
      const nowhere =
        !at || at === document.body || at === document.documentElement || at.closest('.panel-toggles') !== null
      if (e.key === 'Escape' && !e.defaultPrevented && nowhere) onOpen(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onOpen, scoped])
}

/** The control of the stage's corner that opens it. */
const toggleOf = (panel: Element | null, which: Panel | null): Element | null =>
  (which && panel?.closest('.studio')?.querySelector(`.panel-toggles [data-panel="${which}"]`)) || null

/**
 * Where the panel's top (its head, the call's switches, the note) ends on screen, as --panel-top on the shell: where
 * the panel covers the room, someone at the door is shown under it, never over the tabs or Close.
 */
function usePanelTop(open: Panel | null, top: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = top.current
    const shell = el?.closest<HTMLElement>('.shell')
    if (!open || !el || !shell) return undefined
    const set = () =>
      shell.style.setProperty('--panel-top', `${String(Math.ceil(el.getBoundingClientRect().bottom))}px`)
    const observer = new ResizeObserver(set)
    observer.observe(el)
    window.addEventListener('resize', set)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', set)
      shell.style.removeProperty('--panel-top')
    }
  }, [open, top])
}

export function SidePanel({
  open,
  coversStage,
  opener,
  aim = 0,
  onOpen,
  onClose,
  chat,
  people,
  brief,
  call,
  note,
  roomNote,
}: PanelProps) {
  const body: Record<Panel, ReactNode> = { chat, people, brief }
  const panel = useRef<HTMLElement>(null)
  const top = useRef<HTMLDivElement>(null)
  useBeside(panel, open !== null, () => toggleOf(panel.current, opener ?? open))
  usePanelFocus(open, opener, coversStage, panel)
  useAimFocus(aim, panel)
  useEscFromNowhere(open, onOpen)
  usePanelTop(open, top)
  return (
    <aside
      ref={panel}
      className="side-panel"
      // A letter typed on the panel's tabs or buttons is text for the chat's foot, not a shortcut (shortcuts.ts).
      data-typing-scope
      hidden={!open}
      aria-label={open ? PANEL_TITLE[open] : undefined}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        onOpen(null)
      }}
    >
      <div ref={top} className="side-panel-top">
        <PanelHead open={open} onOpen={onOpen} onClose={onClose ?? (() => onOpen(null))} />
        {/* Its own row, which wraps: the head keeps its tabs and Close whatever is on (a phone's 390 px). */}
        <div className="side-panel-call">{call}</div>
        <PanelCallNote note={note} announcement={coversStage ? roomNote : null} />
      </div>
      {PANELS.map((p) => (
        <div
          key={p}
          id={`side-${p}`}
          className="side-panel-body"
          role="tabpanel"
          aria-labelledby={`side-tab-${p}`}
          hidden={open !== p}
        >
          {body[p]}
        </div>
      ))}
    </aside>
  )
}

/** When the stage is inert, the panel owns the room announcement. Chat keeps the visible call error in its footer. */
function PanelCallNote({ note, announcement }: { note: string | null; announcement: string | null }) {
  const polite = announcement !== null && noteRole(announcement) === 'status'
  const className = note === announcement ? 'side-panel-note' : 'sr-only'
  return (
    <>
      {note && note !== announcement && (
        <p className="side-panel-note" aria-hidden>
          {note}
        </p>
      )}
      {announcement && !polite && (
        <p className={className} role="alert">
          {announcement}
        </p>
      )}
      <p className={polite ? className : 'sr-only'} role="status">
        {polite ? announcement : null}
      </p>
    </>
  )
}

/** The panel's tabs (arrow keys move between them) and its Close. */
function PanelHead({ open, onOpen, onClose }: Pick<PanelProps, 'open' | 'onOpen' | 'onClose'>) {
  return (
    <header className="side-panel-head">
      {open && (
        <Tabs
          label="Side panel"
          className="side-tabs"
          items={PANELS.map((p) => ({ id: p, label: PANEL_TITLE[p], controls: `side-${p}` }))}
          value={open}
          onChange={onOpen}
          idFor={(p) => `side-tab-${p}`}
        />
      )}
      <button type="button" className="round has-tip side-panel-close" onClick={onClose}>
        <span className="sr-only side-panel-close-name">Close</span>
        <span className="side-panel-room-name">Show Sophia’s room</span>
        <Icon name="close" />
        <Tip label="Close" keys="Esc" side="bottom" align="end" />
      </button>
    </header>
  )
}

interface ToggleProps {
  open: Panel | null
  briefReturn?: string | undefined
  /** Opens this panel, swaps to it, or closes it when it is the one open (useRoomPanel). */
  onToggle: (panel: Panel) => void
  /** New messages since the chat was last in view. */
  unread: boolean
  /** The brief changed since it was last in view. */
  updated: boolean
  /** A new message from someone else, for a moment (useChatPeek); none, nothing is said. */
  peek?: Peek | null
}

const ICON: Record<Panel, IconName> = { chat: 'chat', people: 'people', brief: 'brief' }
const KEY: Record<Panel, string> = { chat: 'C', people: 'P', brief: 'B' }

/** The stage's corner: the chat and the brief, each a toggle, with a dot for what is new. */
export function PanelToggles({ open, onToggle, unread, updated, peek = null, briefReturn }: ToggleProps) {
  const dot: Record<Panel, boolean> = { chat: unread, people: false, brief: updated }
  return (
    <>
      <ChatPeek peek={peek} onOpen={() => onToggle('chat')} />
      <TogglesRow open={open} onToggle={onToggle} dot={dot} briefReturn={briefReturn} />
    </>
  )
}

/**
 * A new message beside the closed chat (chat-pace.md): who wrote it and its first line, for a moment; a press opens the
 * chat. Said politely as it comes, from a line mounted all along, so only what arrives is read, never the history.
 */
function ChatPeek({ peek, onOpen }: { peek: Peek | null; onOpen: () => void }) {
  return (
    <div className="chat-peek-line" role="status">
      {peek && (
        <button key={peek.id} type="button" className="chat-peek" onClick={onOpen}>
          <span className="sr-only">New message from </span>
          <span className="chat-peek-author">{peek.author}</span>
          <span className="chat-peek-text">{peek.line}</span>
        </button>
      )}
    </div>
  )
}

function TogglesRow({
  open,
  onToggle,
  dot,
  briefReturn,
}: Pick<ToggleProps, 'open' | 'onToggle' | 'briefReturn'> & { dot: Record<Panel, boolean> }) {
  return (
    <div className="panel-toggles">
      {PANELS.map((p) => {
        const back = p === 'brief' && open === null ? briefReturn : undefined
        return (
          <button
            key={p}
            type="button"
            className={back ? 'round native-preview-return' : 'round has-tip'}
            data-panel={p}
            aria-pressed={back ? undefined : open === p}
            aria-label={back ?? (dot[p] ? `${PANEL_TITLE[p]}, something new` : PANEL_TITLE[p])}
            onClick={() => onToggle(p)}
          >
            <Icon name={ICON[p]} />
            {DOCK.said && !back && <span className="dock-state">{PANEL_TITLE[p]}</span>}
            {back && <span>{back}</span>}
            {dot[p] && <span className="toggle-dot" aria-hidden />}
            {!back && <Tip label={PANEL_TITLE[p]} keys={KEY[p]} side="top" align="end" />}
          </button>
        )
      })}
    </div>
  )
}

/** The discussion's newest entry as seen now; null until the project has loaded (no baseline yet). */
const seenOf = (snapshot: Pick<Snapshot, 'discussion'> | undefined): Seen | null => {
  if (!snapshot) return null
  const newest = snapshot.discussion.at(-1)
  return { id: newest?.id ?? '', at: newest?.createdAt ?? '' }
}

/**
 * The newest message from someone else, while the chat is out of view, for PEEK_MS (chat-pace.md). The first read is
 * the baseline; your own messages and a chat in view peek at nothing.
 */
export function useChatPeek(
  snapshot: Pick<Snapshot, 'discussion'> | undefined,
  room: ProjectRoom,
  me: string | null,
  inView: boolean,
): Peek | null {
  const names = useKnownNames(room)
  const newest = snapshot?.discussion.at(-1)
  const last = seenOf(snapshot)
  const [seen, setSeen] = useState<Seen | null>(last)
  const [peek, setPeek] = useState<Peek | null>(null)
  if (last !== null && seen?.id !== last.id) {
    setSeen(last)
    const author = (actorId: string) => authorLabel(actorId, me ?? '', names, newest?.authorName)
    const next = inView ? null : peekOf(newest, seen, me, author)
    if (next) setPeek(next)
  }
  // The chat opened: what it peeked at is in view, and doesn't come back when it closes.
  if (inView && peek) setPeek(null)
  useEffect(() => {
    if (!peek) return undefined
    const gone = setTimeout(() => setPeek(null), PEEK_MS)
    return () => clearTimeout(gone)
  }, [peek])
  return inView ? null : peek
}

/** Whether what the chat shows changed while it was out of view; the first chat that loads is the baseline. */
export function useUnread(signature: string | null, inView: boolean): boolean {
  const [seen, setSeen] = useState(signature)
  const next = seenNow(seen, signature, inView)
  useEffect(() => {
    if (next !== seen) setSeen(next)
  }, [next, seen])
  return changedUnseen(signature, seen, inView)
}

/** The brief's revision as it is read, and whether it moved on while the brief was out of view. */
export function useBriefUpdates(inView: boolean) {
  const [latest, setLatest] = useState<number | null>(null)
  const [seen, setSeen] = useState<number | null>(null)
  const onRevision = useCallback((revision: number) => setLatest(revision), [])
  useEffect(() => {
    if (latest !== null && (inView || seen === null)) setSeen(latest)
  }, [inView, latest, seen])
  return { onRevision, updated: isNew(latest, seen, inView) }
}
