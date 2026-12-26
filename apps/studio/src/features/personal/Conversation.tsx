// The conversation's rows (conversation-view.ts), rendered: day dividers that list the days, turns grouped by side, each
// side's first turn marked by its half of Umbral, times on hover (a tap on touch), "Note this" on the person's own turns with its short form in their own
// words, "Copy" on hers, Sophia's suggested note (keep it or let it go), and the wait for her reply.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react'
import type { PersonalSuggestion, WorkspaceActionReadinessV1 } from '@sophia/contracts'
import type { ShownTurn } from '../../api/personal.ts'
import { Icon, Menu, MenuItem, usePopover } from '@sophia/ui'
import { shownOf } from '../../app/rich-text.ts'
import { onScreen } from '../../app/shortcuts.ts'
import { UMBRAL } from '../light/threshold.ts'
import type { Way } from './arrive.ts'
import { clockOf, daysOf, notePrefill, opensHere, RECORDED, suggestionFor, type Row } from './conversation-view.ts'
import { copyWords, CopyStillWriting } from './copy.ts'
import type { Week } from './extras.ts'
import { FindLens, Marked, type Lens } from './Find.tsx'
import { useCapped } from './useCapped.ts'
import { focusConversation, focusIfDropped, focusLater, focusSoon } from './focus.ts'
import { noteFlight } from './note-flight.ts'
import { WeekLook } from './WeekLook.tsx'
import { observeRestoredPage } from './reply-refusals.ts'
import { replyAvailabilityWords, type ReplyAvailabilityFeedback, type ReplyRetryNotice } from './write-words.ts'

export interface ConversationActions {
  /**
   * Sends a way to start's words; resolves to whether they went on their way (not while another message is, here or in
   * another tab; offline, they wait in the field).
   */
  start: (text: string) => Promise<boolean>
  decide: (suggestion: PersonalSuggestion, decision: 'keep' | 'dismiss') => void
  openNotes: () => void
  /** Resolves to whether it was kept. */
  keepNote: (text: string, turnId: string, suggestion: PersonalSuggestion | null) => Promise<boolean>
  retry: (turnId: string, recover: boolean, notice: (result: ReplyRetryNotice | null) => void) => void
  checkReplyAvailability: (
    turnId: string,
    notice: (result: ReplyRetryNotice | null) => void,
    report: (result: ReplyAvailabilityFeedback) => void,
  ) => void
  /** Known readiness comes from the same authenticated read as the composer. */
  replyReadiness: WorkspaceActionReadinessV1['state']
  /** A change of owner or epoch drops a row's old refusal. Ordinary live reads cannot clear it. */
  replyScope: string
  replyRefused: (turnId: string) => boolean
  /** Whether the press for a suggestion or a turn asked again is being answered: it waits (presses.ts). */
  waits: (key: string) => boolean
  /** The page of days before those shown (a long conversation). */
  readEarlier: () => Promise<void>
  /** The space read again, after its latest controlled read failed (the stale line's Try again). */
  readAgain: () => void
}

const dayId = (key: string) => `c-${key}`

/** The most characters a note holds. */
const NOTE_MOST = 90

/** Each half of Umbral (threshold.ts), boxed tight: hers small and light, yours larger and warm, at one scale. */
const HALF = {
  sophia: { path: UMBRAL.her.path, box: '33 6.31 10.96 17.14' },
  you: { path: UMBRAL.you.path, box: '4.95 11.19 25.05 30.38' },
} as const

/** Who speaks: their half of the mark, beside the first of their turns. The conversation is the mark, in two voices. */
export function Who({ who }: { who: keyof typeof HALF }) {
  const half = HALF[who]
  return (
    <svg className="c3-who" data-who={who} viewBox={half.box} aria-hidden>
      <path d={half.path} />
    </svg>
  )
}

function NoteForm(props: {
  turn: ShownTurn
  suggestion: PersonalSuggestion | null
  /** Words a refused keep had: the form opens with them instead of the prefill. */
  words: string | null
  onKeep: (text: string) => void
  onClose: () => void
}) {
  const { turn, suggestion, words, onKeep, onClose } = props
  const [text, setText] = useState(() => words ?? notePrefill(turn.text, suggestion))
  const capping = useCapped(NOTE_MOST, text, setText)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    // Note this went as it opened, so the form takes the focus; reopened late, it takes it (and the view) from nobody.
    if (!focusIfDropped(input.current)) return
    input.current?.select()
    input.current?.closest('form')?.scrollIntoView({ block: 'nearest' })
  }, [])
  return (
    <form
      className="c3-noteform"
      onSubmit={(e) => {
        e.preventDefault()
        if (text.trim()) onKeep(text.trim())
      }}
    >
      <div className="field">
        <label className="sr-only" htmlFor="c-note-in">
          Note, in your words
        </label>
        <input
          ref={input}
          id="c-note-in"
          // A note holds 90 characters, as the API counts (maxLength counts UTF-16 units: an emoji as two).
          value={text}
          {...capping}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            e.preventDefault()
            onClose()
          }}
        />
        <button className="pill primary" type="submit" disabled={!text.trim()}>
          Keep
        </button>
      </div>
      <button className="ghost" type="button" onClick={onClose}>
        Cancel
      </button>
      {suggestion?.state === 'kept' && (
        <span className="use">Sophia’s suggestion for this is already in your notes.</span>
      )}
      {suggestion && suggestion.state !== 'kept' && (
        <span className="use">Prefilled with what Sophia suggested. Change it if you like.</span>
      )}
    </form>
  )
}

function Suggestion({ row, actions }: { row: Extract<Row, { kind: 'suggestion' }>; actions: ConversationActions }) {
  const { suggestion, shown } = row
  const [chose, setChose] = useState<'keep' | 'dismiss' | null>(null)
  const waiting = actions.waits(suggestion.id)
  // The row changes once the decision is written, and its buttons with it: the focus goes to the conversation first.
  // Until then both buttons wait, and a second press decides nothing.
  const decide = (decision: 'keep' | 'dismiss') => {
    if (waiting) return
    setChose(decision)
    actions.decide(suggestion, decision)
    focusConversation()
  }
  const keep = waiting && chose === 'keep' ? 'Keeping…' : 'Keep'
  if (shown === 'kept') {
    return (
      <p className="c3-kept">
        Kept ·{' '}
        <button className="text-button" type="button" onClick={actions.openNotes}>
          Notes
        </button>
      </p>
    )
  }
  if (shown === 'folded') {
    return (
      <p className="c3-kept">
        Sophia suggested a note: <q>{suggestion.text}</q> ·{' '}
        <button
          className="text-button"
          type="button"
          aria-disabled={waiting || undefined}
          onClick={() => decide('keep')}
        >
          {keep}
        </button>
      </p>
    )
  }
  return (
    <div className="c3-suggest" role="group" aria-label="Sophia suggests a note">
      <span className="field-label">Keep a note?</span>
      <q>{suggestion.text}</q>
      <span className="acts">
        <button className="pill" type="button" aria-disabled={waiting || undefined} onClick={() => decide('keep')}>
          {keep}
        </button>
        <button className="ghost" type="button" aria-disabled={waiting || undefined} onClick={() => decide('dismiss')}>
          No thanks
        </button>
      </span>
    </div>
  )
}

interface TurnProps {
  row: Extract<Row, { kind: 'turn' }>
  noting: boolean
  onNote: () => void
}

/**
 * Her words, copied: it says so (or that the browser refused) for a moment, then offers it again. A write the browser
 * hasn't answered in its wait (copy.ts) says so too, and Copied once it lands. While an earlier Personal write is
 * unanswered (any reply's, Your data's, an emptying) or an erasure is under way, a press writes nothing and says so.
 */
function Copy({ text }: { text: string }) {
  const button = useRef<HTMLButtonElement>(null)
  const [said, setSaid] = useState<string | null>(null)
  useEffect(() => {
    if (!said) return undefined
    const done = window.setTimeout(() => setSaid(null), 1600)
    return () => window.clearTimeout(done)
  }, [said])
  // A copy that settles once Personal is out of sight (the padlock shut, another place, signed out) is taken back, as
  // far as the browser lets a page write then: her words don't stay on the clipboard behind the privacy screen.
  const shown = () => !!button.current && onScreen(button.current)
  const copy = async () => {
    try {
      await copyWords(text, shown, () => setSaid('Not confirmed yet'))
    } catch (err: unknown) {
      setSaid(err instanceof CopyStillWriting ? 'Not yet: still copying' : 'Couldn’t copy')
      return
    }
    if (shown()) setSaid('Copied')
  }
  return (
    <button ref={button} className="ghost c3-copy" type="button" onClick={() => void copy()}>
      <span aria-live="polite">{said ?? 'Copy'}</span>
    </button>
  )
}

/** Touch and narrow screens have no hover: a tap on a message shows its time. */
const tapShowsTime = () => matchMedia('(hover: none), (max-width: 860px)').matches

/** What a turn offers beside its time: Note this on yours (not while its form is open), Copy on hers. */
function TurnAct({ row, noting, onNote }: TurnProps) {
  if (!row.turn) return null
  // What it says, as shown: its words without their marks (personal-replies-formatted.md).
  if (row.author !== 'person') return <Copy text={shownOf(row.text)} />
  if (noting) return null
  return (
    <button className="ghost note-this" type="button" data-note-turn={row.turn.id} onClick={onNote}>
      Note this
    </button>
  )
}

function Turn({ row, noting, onNote }: TurnProps) {
  const [showAt, setShowAt] = useState(false)
  const me = row.author === 'person'
  return (
    <div
      className={`msg ${me ? 'me' : 'sophia'} ${row.first ? 'first' : 'cont'}${showAt ? ' show-at' : ''}`}
      data-turn={row.turn?.id}
      onClick={(e) => {
        // A link opens; it doesn't toggle the time (message-links.md).
        if (tapShowsTime() && !(e.target instanceof Element && e.target.closest('button, a'))) setShowAt(!showAt)
      }}
    >
      {row.first && <Who who={me ? 'you' : 'sophia'} />}
      <span className="sr-only">{me ? 'You' : 'Sophia'}: </span>
      <div className="body">
        <Marked rowKey={row.key} text={row.text} />
      </div>
      <span className="at">{row.at}</span>
      <TurnAct row={row} noting={noting} onNote={onNote} />
    </div>
  )
}

function Typing({ first }: { first: boolean }) {
  return (
    <div className={`msg sophia typing ${first ? 'first' : 'cont'}`}>
      {first && <Who who="sophia" />}
      <span className="sr-only">Sophia is writing</span>
      <div className="body" aria-hidden>
        Sophia is writing…
      </div>
    </div>
  )
}

/** Ways in, as rows: each a sentence, a quiet note beside it when it has one, and an arrow; a press sends its words. */
function Ways({ ways, label, onStart }: { ways: readonly Way[]; label: string; onStart: (words: string) => void }) {
  return (
    <div className="c3-starters" role="group" aria-label={label}>
      {ways.map((w) => (
        <button key={w.label} type="button" onClick={() => onStart(w.words)}>
          <span className="c3-way">{w.label}</span>
          {w.note && <span className="c3-way-note">{w.note}</span>}
          <span className="c3-go" aria-hidden>
            →
          </span>
        </button>
      ))}
    </div>
  )
}

export interface RowProps {
  row: Row
  turns: readonly ShownTurn[]
  noteAt: string | null
  setNoteAt: Dispatch<SetStateAction<string | null>>
  onDays: () => void
  actions: ConversationActions
}

function Intro({ text }: { text: string }) {
  return (
    <div className="msg sophia first">
      <Who who="sophia" />
      <span className="sr-only">Sophia: </span>
      <div className="body">{text}</div>
    </div>
  )
}

/**
 * How a controlled message's answer stands, under it, in the quiet status line, and what was kept aside of an answer
 * to it: its owner reads it here, read-only, in its own words (never as part of the conversation).
 */
function Control({ row }: { row: Extract<Row, { kind: 'control' }> }) {
  const [open, setOpen] = useState(false)
  const many = row.kept.length > 1
  const id = `c-kept-${row.turnId}`
  return (
    <>
      <p className="c3-failed" data-control={row.turnId}>
        {row.line}
        {row.line && row.kept.length > 0 && ' · '}
        {row.kept.length > 0 && (
          <button
            className="text-button"
            type="button"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen((now) => !now)}
          >
            {open ? 'Hide' : many ? `Show the ${String(row.kept.length)} kept answers` : 'Show the kept answer'}
          </button>
        )}
      </p>
      <div id={id} data-kept={row.turnId} hidden={!open}>
        {row.kept.map((k) => (
          <p className="c3-kept" key={k.callId}>
            Kept aside at {clockOf(new Date(k.at))}: <q>{k.text}</q>
            {k.suggestion && (
              <>
                {' '}
                · Suggested note: <q>{k.suggestion}</q>
              </>
            )}
          </p>
        ))}
      </div>
    </>
  )
}

/** A controlled space whose latest read failed: what shows is as of its last whole read, and it can be read again. */
function Stale({ asOf, onRetry }: { asOf: string; onRetry: () => void }) {
  return (
    <p className="c3-failed" data-stale>
      Couldn’t read the latest; the last full read ended at {clockOf(new Date(asOf))}.{' '}
      <button className="text-button" type="button" onClick={onRetry}>
        Try again
      </button>
    </p>
  )
}

/** A later definitive hold expires a confirmation, even if a subsequent ordinary read reports live again. */
function useReplyHoldGeneration(readiness: ConversationActions['replyReadiness']): number {
  const held = readiness === 'unavailable'
  const [previous, setPrevious] = useState({ held, generation: 0 })
  if (held === previous.held) return previous.generation
  const generation = previous.generation + Number(held)
  setPrevious({ held, generation })
  return generation
}

function useReplyNotice(turnId: string, actions: ConversationActions) {
  const [local, setNotice] = useState<ReplyRetryNotice | null>(null)
  const [checked, setChecked] = useState<{ result: ReplyAvailabilityFeedback; generation: number } | null>(null)
  const refused = useSyncExternalStore(observeRestoredPage, () => actions.replyRefused(turnId))
  const replyButton = useRef<HTMLButtonElement>(null)
  const generation = useReplyHoldGeneration(actions.replyReadiness)
  const notice = local ?? (refused ? 'refused' : null)
  const canConfirm = actions.replyReadiness === 'available' && notice === null && checked?.generation === generation
  const feedback = checked?.result === 'available' && !canConfirm ? null : checked?.result
  return {
    notice,
    setNotice,
    feedback: feedback ? replyAvailabilityWords[feedback] : '',
    clearFeedback: () => setChecked(null),
    replyButton,
    check: () => {
      const moveFocus = focusLater()
      actions.checkReplyAvailability(turnId, setNotice, (result) => {
        setChecked({ result, generation })
        if (result === 'available') requestAnimationFrame(() => moveFocus(replyButton.current))
      })
    },
  }
}

/** When new replies are unavailable, this row can only check for an already-saved answer. */
function Failed({ turnId, actions }: { turnId: string; actions: ConversationActions }) {
  const { notice, setNotice, feedback, clearFeedback, replyButton, check } = useReplyNotice(turnId, actions)
  const waiting = actions.waits(turnId)
  const recover = actions.replyReadiness === 'unavailable' || notice !== null
  const canAct = recover ? notice !== 'unsupported' : actions.replyReadiness === 'available'
  const label = recover ? 'Check for a saved answer' : 'Ask again'
  const pending = recover ? 'Checking…' : 'Asking…'
  const ask = () => {
    if (waiting) return
    clearFeedback()
    actions.retry(turnId, recover, setNotice)
    focusConversation()
  }
  return (
    <p className="c3-failed" data-failed={turnId}>
      Sophia couldn’t answer this one. {notice === 'missing' && <span role="status">No saved answer was found. </span>}
      {notice === 'unsupported' && <span role="status">Saved answer checks are unavailable here.</span>}
      {canAct && (
        <button
          ref={replyButton}
          className="text-button"
          type="button"
          aria-disabled={waiting || undefined}
          onClick={ask}
        >
          {waiting ? pending : label}
        </button>
      )}
      {notice && (
        <>
          {' '}
          <button className="text-button" type="button" aria-disabled={waiting || undefined} onClick={check}>
            Check reply availability
          </button>
        </>
      )}{' '}
      <span role="status">{feedback}</span>
    </p>
  )
}

export function RowView({ row, turns, noteAt, setNoteAt, onDays, actions }: RowProps) {
  if (row.kind === 'turn') {
    return <TurnWithForm row={row} turns={turns} noteAt={noteAt} setNoteAt={setNoteAt} actions={actions} />
  }
  if (row.kind === 'day') {
    return (
      <button
        className="c3-day"
        type="button"
        id={dayId(row.key)}
        data-day={row.label}
        aria-haspopup="menu"
        onClick={onDays}
      >
        <span>
          {row.label}
          {row.note && (
            <span className="c3-day-note">
              <span aria-hidden> · </span>
              {row.note}
            </span>
          )}
        </span>
      </button>
    )
  }
  if (row.kind === 'intro') return <Intro text={row.text} />
  if (row.kind === 'starters' || row.kind === 'arrive') {
    // The ways go once one is sent: the focus goes to the conversation first.
    const start = (text: string) => {
      void actions.start(text)
      focusConversation()
    }
    const label = row.kind === 'starters' ? 'Ways to start' : 'How you arrive today'
    return <Ways ways={row.ways} label={label} onStart={start} />
  }
  if (row.kind === 'typing') return <Typing first={row.first} />
  // Said in the quiet status line Ask again uses, with nothing to press: kept, not asked, and nothing is coming.
  if (row.kind === 'recorded') {
    return (
      <p className="c3-failed" data-recorded={row.turnId}>
        {RECORDED}
      </p>
    )
  }
  if (row.kind === 'failed') return <Failed key={actions.replyScope} turnId={row.turnId} actions={actions} />
  return <Said row={row} actions={actions} />
}

/** What follows a turn besides its reply: her suggested note, or how a controlled message stands, or a stale read. */
function Said({
  row,
  actions,
}: {
  row: Extract<Row, { kind: 'suggestion' | 'control' | 'stale' }>
  actions: ConversationActions
}) {
  if (row.kind === 'control') return <Control row={row} />
  if (row.kind === 'stale') return <Stale asOf={row.asOf} onRetry={actions.readAgain} />
  return <Suggestion row={row} actions={actions} />
}

function TurnWithForm(props: Omit<RowProps, 'row' | 'onDays'> & { row: Extract<Row, { kind: 'turn' }> }) {
  const { row, turns, noteAt, setNoteAt, actions } = props
  const [refused, setRefused] = useState<string | null>(null)
  const turn = row.turn
  if (!turn) return <Turn row={row} noting={false} onNote={() => undefined} />
  const noting = noteAt === turn.id
  // The form goes with its Keep, Cancel or Esc: the focus goes back to the turn's Note this, which comes back with it.
  const close = () => {
    setRefused(null)
    setNoteAt(null)
    focusSoon(`[data-note-turn="${turn.id}"]`)
  }
  // A keep refused (notes full, a lost connection): its words wait in its form, which opens again, unless another
  // turn's note is being written by then (that one stays; these come back when this form opens).
  const keep = (text: string) => {
    close()
    void actions.keepNote(text, turn.id, suggestionFor(turns, turn.id)).then((kept) => {
      if (kept) {
        noteFlight(document.querySelector(`.msg[data-turn="${turn.id}"]`))
        return
      }
      setRefused(text)
      setNoteAt((open) => open ?? turn.id)
    })
  }
  return (
    <>
      <Turn row={row} noting={noting} onNote={() => setNoteAt(turn.id)} />
      {noting && (
        <NoteForm
          turn={turn}
          suggestion={suggestionFor(turns, turn.id)}
          words={refused}
          onClose={close}
          onKeep={keep}
        />
      )}
    </>
  )
}

/** The pill names the day at the top of what you're reading, once its divider has scrolled away. */
/** The band under the pill where the list fades while scrolled (personal.css, the mask's 68 px). */
const PILL_BAND = 68

function useDayPill(list: RefObject<HTMLDivElement | null>, rows: readonly Row[]) {
  const [day, setDay] = useState<string | null>(null)
  const [crowded, setCrowded] = useState(false)
  // The divider that crowds it, by its id: the pill holding the focus hands it there (useHandOff).
  const [ahead, setAhead] = useState<string | null>(null)
  useEffect(() => {
    const box = list.current
    if (!box) return undefined
    const update = () => {
      const top = box.getBoundingClientRect().top
      const days = [...box.querySelectorAll<HTMLElement>('.c3-day')]
      const above = days.filter((d) => d.getBoundingClientRect().top < top).at(-1)
      // The day alone, as the days' menu names it: not the moment it carries.
      setDay(days.length >= 2 && above ? (above.dataset['day'] ?? null) : null)
      // The next day's divider right under the pill names its day: the pill steps aside rather than say another one a
      // line above it (docs/plans/personal-day-pill.md).
      const next = days.find((d) => d.getBoundingClientRect().top >= top)
      const crowding = next !== undefined && next.getBoundingClientRect().top - top < PILL_BAND
      setCrowded(crowding)
      setAhead(crowding ? next.id : null)
    }
    update()
    box.addEventListener('scroll', update, { passive: true })
    // A resize or a rotation moves the dividers too: crowding is read again then, not only on scroll (Codex P2 on #292).
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    resized?.observe(box)
    return () => {
      box.removeEventListener('scroll', update)
      resized?.disconnect()
    }
  }, [list, rows])
  return { day, crowded, ahead }
}

/**
 * The pill holding the focus as it steps aside hands it to the divider that crowds it, which names the next day and
 * opens the same menu: inert, the pill would keep a focus no key can use (Codex P2 on #316). Before paint, while the
 * focus is still on it.
 */
function useHandOff(pill: RefObject<HTMLButtonElement | null>, stepped: boolean, ahead: string | null) {
  useLayoutEffect(() => {
    if (stepped && ahead && document.activeElement === pill.current) {
      document.getElementById(ahead)?.focus({ preventScroll: true })
    }
  }, [pill, stepped, ahead])
}

/** The day chosen from the days' menu: in sight, with the focus, so Tab and the keys go on from there. */
function goToDay(key: string) {
  const divider = document.getElementById(dayId(key))
  divider?.focus({ preventScroll: true })
  // Under less motion it is simply there.
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  divider?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' })
}

/** The last page read back takes "Show earlier days" away: the focus it had goes to the menu's first day. */
function useFocusAfterMore(panel: RefObject<HTMLDivElement | null>, open: boolean, more: boolean) {
  useEffect(() => {
    if (open && !more && document.activeElement === document.body) {
      panel.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    }
  }, [open, more, panel])
}

/** The days' menu's first item: earlier days read back, or, while they are, "Reading…" and a press that waits. */
function MoreDays({ reading, onMore }: { reading: boolean; onMore: () => void }) {
  return (
    <MenuItem disabled={reading} onClick={onMore}>
      {reading ? 'Reading…' : 'Show earlier days'}
    </MenuItem>
  )
}

/** The day at the top of what you're reading, and the list of days it opens (so do the days' own dividers). */
function Earlier(props: {
  rows: readonly Row[]
  open: boolean
  day: string | null
  /** The next day's divider is right under the pill: it steps aside (useDayPill). */
  crowded: boolean
  /** That divider's id, while it crowds the pill. */
  ahead: string | null
  setOpen: (open: boolean) => void
  /** Earlier days than those shown exist: the first item reads them back. */
  more: boolean
  /** They are being read (from here or Find): the item says so and waits. */
  reading: boolean
  onMore: () => void
}) {
  const { rows, open, day, crowded, setOpen, more, reading, onMore } = props
  const menu = usePopover(open, () => setOpen(false))
  useFocusAfterMore(menu.panel, open, more)
  useHandOff(menu.opener, crowded && !open, props.ahead)
  return (
    <div ref={menu.wrap} className="c3-daybar">
      {day && (
        <button
          ref={menu.opener}
          className="c3-daypill"
          data-crowded={(crowded && !open) || undefined}
          tabIndex={crowded && !open ? -1 : undefined}
          // Stepped aside, it is out of sight and out of reach: no reader names it, no key lands on it (Codex P2 on #292).
          aria-hidden={(crowded && !open) || undefined}
          inert={crowded && !open}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span>{day}</span>
          <Icon name="chevron" size={12} />
        </button>
      )}
      {open && (
        <Menu popover={menu} label="Earlier days" align="center">
          {more && <MoreDays reading={reading} onMore={onMore} />}
          {daysOf(rows).map((d) => (
            <MenuItem
              key={d.key}
              detail={d.topics}
              onClick={() => {
                setOpen(false)
                goToDay(d.key)
              }}
            >
              {d.label}
            </MenuItem>
          ))}
        </Menu>
      )}
    </div>
  )
}

interface ConversationProps {
  rows: readonly Row[]
  turns: readonly ShownTurn[]
  /** The scrolling list; the space scrolls it to the latest turn. */
  list: RefObject<HTMLDivElement | null>
  earlier: boolean
  setEarlier: (open: boolean) => void
  /** Earlier days than those shown exist (a long conversation). */
  more: boolean
  /** They are being read (useSharedRead). */
  reading: boolean
  /** What a slow or failed read says, where the conversation would be (ReadNotes). */
  notice: React.ReactNode
  /** The notes cover it (a narrow screen): nothing in it can be reached or typed into until they close. */
  covered: boolean
  composer: React.ReactNode
  actions: ConversationActions
  /** Her look back at your week, the newest thing in the conversation while it waits (extras.ts). */
  week?: Week | undefined
  /** Her reply that landed while you read further up, waiting at the end of what you see. */
  answered?: React.ReactNode
  /** What finding marks in the turns (Find), or null when nothing is looked for. */
  lens?: Lens | null
  /** Personal is out of sight (another place): its visit, and the start begun in it, end. */
  hidden?: boolean
}

/**
 * A conversation that opened here (the ways to start offered) keeps its start for the rest of the visit: the first
 * message sent grows the thread downward from where it began, instead of throwing it to the bottom
 * (docs/plans/personal-first-talk.md).
 */
function useBegins(rows: readonly Row[], hidden: boolean) {
  const [begins, setBegins] = useState(false)
  const opens = opensHere(rows)
  // The visit ends when Personal is left: come back to, the conversation rests on the field (Codex P2 on #290); one
  // that still opens here begins its start again, as opening it did (Codex P2 on #320).
  useEffect(() => {
    if (hidden) setBegins(false)
    else if (opens) setBegins(true)
  }, [opens, hidden])
  return begins || opens
}

export function Conversation(props: ConversationProps) {
  const { rows, turns, list, earlier, setEarlier, notice, composer, actions, covered, more, reading, week, answered } =
    props
  const lens = props.lens ?? null
  const [noteAt, setNoteAt] = useState<string | null>(null)
  const { day, crowded, ahead } = useDayPill(list, rows)
  const begins = useBegins(rows, props.hidden ?? false)
  // The typing scope (shortcuts.ts): a letter typed on any of its controls, or with the focus on the conversation
  // itself, is text for the message bar, never a place's key.
  return (
    <FindLens value={lens}>
      <div className={`c3-convo${day ? ' scrolled' : ''}`} data-typing-scope inert={covered}>
        <Earlier
          rows={rows}
          open={earlier}
          day={day}
          crowded={crowded}
          ahead={ahead}
          setOpen={setEarlier}
          {...{ more, reading }}
          onMore={() => void actions.readEarlier()}
        />
        <div
          ref={list}
          id="c-log"
          className="msgs"
          data-begins={begins || undefined}
          aria-label="Conversation with Sophia"
          tabIndex={-1}
        >
          {notice}
          {rows.map((row) => (
            <RowView
              key={row.key}
              row={row}
              turns={turns}
              noteAt={noteAt}
              setNoteAt={setNoteAt}
              onDays={() => setEarlier(true)}
              actions={actions}
            />
          ))}
          {week && <WeekLook week={week} onTalk={actions.start} />}
        </div>
        <div className="c3-answerbar">{answered}</div>
        {composer}
      </div>
    </FindLens>
  )
}
