// The whole of what the live stage shows one line of (VP-08 candidate; SIMULATED): the conversation, and what Sophia
// did in the background, each as a card beside the design. Opening one puts the keyboard on it; closing it gives the
// keyboard back to what opened it.
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { SIMULATED } from '../words.ts'
import { CollapseSign, DoneSign, StepSign } from './icons.tsx'
import { stamp, whoOf, type Row, type Turn } from './talk.ts'
import { MIC_NOTE, TALK_NOTE } from './words.ts'

interface ShellProps {
  title: string
  which: 'talk' | 'activity'
  /** What the close control is called. */
  close: string
  onClose: () => void
  /** Where the keyboard goes once the card has gone. */
  back: () => void
  children: ReactNode
}

function Shell({ title, which, close, onClose, back, children }: ShellProps) {
  const card = useRef<HTMLElement>(null)
  const head = useRef<HTMLHeadingElement>(null)
  const leave = useRef(back)
  leave.current = back
  // Whether the keyboard was in the card as it went: read while the card is still in the page.
  const held = useRef(false)
  useLayoutEffect(
    () => () => {
      held.current = card.current?.contains(document.activeElement) === true
    },
    [],
  )
  // The keyboard goes back to what opened the card only from the card: someone typing elsewhere is left to it.
  useEffect(() => {
    head.current?.focus({ preventScroll: true })
    return () => {
      if (held.current) leave.current()
    }
  }, [])
  return (
    <section className="vt-card vl-card" aria-label={title} data-card={which} ref={card}>
      <div className="vl-card-top">
        <h2 className="vt-head" tabIndex={-1} ref={head}>
          {title} <span className="vt-tag">{SIMULATED}</span>
        </h2>
        <button type="button" className="vl-icon" aria-label={close} onClick={onClose}>
          <CollapseSign />
        </button>
      </div>
      {children}
    </section>
  )
}

interface TalkProps {
  turns: readonly Turn[]
  onClose: () => void
  back: () => void
  /** What she proposes, while she proposes it. */
  children?: ReactNode
}

export function TalkCard({ turns, onClose, back, children }: TalkProps) {
  const list = useRef<HTMLDivElement>(null)
  // The newest turn is the one in view, as it is on the stage: by which turn it is, since a full list keeps its length.
  const newest = turns.at(-1)?.id
  useEffect(() => {
    const box = list.current
    if (box) box.scrollTop = box.scrollHeight
  }, [newest])
  return (
    <Shell title="Conversation" which="talk" close="Show only the last turn" onClose={onClose} back={back}>
      <div className="vl-scroll" role="log" aria-label="The conversation so far" ref={list}>
        {turns.length === 0 && <p className="vt-note">Nothing has been said yet.</p>}
        <ol className="vl-turns">
          {turns.map((turn) => (
            <li key={turn.id} className="vl-said-turn" data-who={turn.who} data-typed={turn.typed === true}>
              <span className="vl-who">
                {whoOf(turn)} · {stamp(turn.atMs)}
              </span>
              <span dir="auto">{turn.words}</span>
            </li>
          ))}
        </ol>
      </div>
      {children}
      <p className="vt-note" data-mic-note>
        {MIC_NOTE} {TALK_NOTE}
      </p>
    </Shell>
  )
}

interface ActivityProps {
  rows: readonly Row[]
  /** She is still at it. */
  busy: boolean
  onClose: () => void
  back: () => void
  /** What the person can do with what she made: it stands in the last row, with what the edit came to. */
  children?: ReactNode
}

/** What a row's place in the edit is called, for who cannot see its mark. */
const STATE = { done: 'Done', now: 'Now', end: 'Then' } as const

function ActivityRow({ row, children }: { row: Row; children?: ReactNode }) {
  return (
    <li
      className="vl-row"
      data-state={row.state}
      data-kind={row.kind}
      aria-current={row.state === 'now' ? 'step' : undefined}
    >
      <span className="vl-mark" data-kind={row.kind} data-state={row.state}>
        {row.state === 'done' ? <DoneSign /> : <StepSign kind={row.kind} />}
      </span>
      <div className="vl-row-body">
        <p className="vl-row-words">
          <span className="vl-sr">{STATE[row.state]}: </span>
          {row.words}
        </p>
        {children && <div className="vt-row">{children}</div>}
      </div>
    </li>
  )
}

/** The whole of an edit as a line of marks, oldest first: what she finished, what she is on, what it came to. */
export function ActivityCard({ rows, busy, onClose, back, children }: ActivityProps) {
  const list = useRef<HTMLDivElement>(null)
  const last = rows.at(-1)?.state
  // Where the card is too short for all of it, what she is on now, or what it came to, is the part in view.
  useEffect(() => {
    const box = list.current
    if (box) box.scrollTop = box.scrollHeight
  }, [rows.length, last])
  return (
    <Shell title="Sophia’s activity" which="activity" close="Show only the latest step" onClose={onClose} back={back}>
      <div className="vl-scroll" role="log" aria-label="What Sophia did for this edit" ref={list}>
        <ol className="vl-rows">
          {rows.map((row, at) => (
            <ActivityRow key={`${String(at)} ${row.words}`} row={row}>
              {row.state === 'end' ? children : null}
            </ActivityRow>
          ))}
        </ol>
      </div>
      {busy && <p className="vt-note">She is still working. The version on screen does not change.</p>}
    </Shell>
  )
}
