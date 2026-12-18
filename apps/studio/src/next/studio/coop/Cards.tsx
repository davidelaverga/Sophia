// The whole of what the live stage shows one line of (VP-08 candidate; SIMULATED): the conversation, and what Sophia
// did in the background, each as a card beside the design. Opening one puts the keyboard on it; closing it gives the
// keyboard back to what opened it.
import { useEffect, useRef, type ReactNode } from 'react'
import { SIMULATED } from '../words.ts'
import { CollapseSign } from './icons.tsx'
import { stamp, WHO, type Row, type Turn } from './talk.ts'
import { MIC_NOTE } from './words.ts'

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
  const head = useRef<HTMLHeadingElement>(null)
  const leave = useRef(back)
  leave.current = back
  useEffect(() => {
    head.current?.focus({ preventScroll: true })
    return () => leave.current()
  }, [])
  return (
    <section className="vt-card vl-card" aria-label={title} data-card={which}>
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
  // The newest turn is the one in view, as it is on the stage.
  useEffect(() => {
    const box = list.current
    if (box) box.scrollTop = box.scrollHeight
  }, [turns.length])
  return (
    <Shell title="Conversation" which="talk" close="Show only the last turn" onClose={onClose} back={back}>
      <div className="vl-scroll" role="log" aria-label="The conversation so far" ref={list}>
        {turns.length === 0 && <p className="vt-note">Nothing has been said yet.</p>}
        <ol className="vl-turns">
          {turns.map((turn, at) => (
            <li key={`${String(at)} ${String(turn.atMs)} ${turn.who}`} className="vl-said-turn" data-who={turn.who}>
              <span className="vl-who">
                {WHO[turn.who]} · {stamp(turn.atMs)}
              </span>
              <span>{turn.words}</span>
            </li>
          ))}
        </ol>
      </div>
      {children}
      <p className="vt-note" data-mic-note>
        {MIC_NOTE} What you say here is part of the recording.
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
  /** What the person can do with what she made. */
  children?: ReactNode
}

export function ActivityCard({ rows, busy, onClose, back, children }: ActivityProps) {
  return (
    <Shell title="Sophia’s activity" which="activity" close="Show only the latest step" onClose={onClose} back={back}>
      <div className="vl-scroll" role="log" aria-label="What Sophia did for this edit">
        {rows.length === 0 && <p className="vt-note">She is starting.</p>}
        <ol className="vl-rows">
          {rows.map((row, at) => (
            <li key={`${String(at)} ${row.words}`} className="vl-row" data-end={row.at === null}>
              <span className="vl-at">{row.at ?? 'Then'}</span>
              <span>{row.words}</span>
            </li>
          ))}
        </ol>
      </div>
      {busy && <p className="vt-note">She is still working. The version on screen does not change.</p>}
      {children && <div className="vt-row">{children}</div>}
    </Shell>
  )
}
