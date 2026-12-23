// What is over someone's head at the table for a moment (docs/plans/studio-room.md): what they reacted with, what they
// wrote, or their raised hand. Seen only: the dock's log and the chat say the same to a screen reader.
import type { CSSProperties } from 'react'
import type { Reaction } from '../voice/reactions.ts'
import type { Note } from './said.ts'
import './over-head.css'

/** Falls on the table from a jump: always the same for a reaction, never the same for two pieces of it. */
const BITS = 16
const loose = (n: number) => {
  const wild = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return wild - Math.floor(wild)
}
const bit = (i: number): CSSProperties => ({
  ['--to-x' as string]: `${((loose(i) - 0.5) * 190).toFixed(0)}px`,
  ['--up' as string]: `${(-30 - loose(i + 40) * 62).toFixed(0)}px`,
  ['--turn' as string]: `${(loose(i + 80) * 900 - 450).toFixed(0)}deg`,
  ['--late' as string]: loose(i + 120).toFixed(2),
})

function Reacted({ emoji }: { emoji: string }) {
  return (
    <span className="over-emoji">
      <span className="over-emoji-is">{emoji}</span>
      {emoji === '🎉' && Array.from({ length: BITS }, (_, i) => <i key={i} data-of={i % 4} style={bit(i)} />)}
      {emoji === '❤️' && [0, 1, 2].map((i) => <b key={i} data-of={i} />)}
    </span>
  )
}

interface Props {
  reaction: Reaction | undefined
  note: Note | undefined
  hand: boolean
  /** Where the note is; and how much of the way down to them something else takes. */
  at: { up: number; aside: number } | undefined
  under: number
}

export function OverHead({ reaction, note, hand, at, under }: Props) {
  return (
    <span className="over-head" aria-hidden>
      {reaction && <Reacted key={reaction.id} emoji={reaction.emoji} />}
      {hand && !reaction && <span className="over-hand">✋</span>}
      {note && at && (
        <span
          key={note.id}
          className="over-note"
          data-note={note.id}
          data-asks={note.asks || undefined}
          data-to={note.toSophia ? 'sophia' : undefined}
          style={{
            ['--up' as string]: `${at.up.toFixed(1)}px`,
            ['--aside' as string]: `${at.aside.toFixed(1)}px`,
            ['--under' as string]: `${under.toFixed(1)}px`,
          }}
        >
          <span className="over-note-is">{note.text}</span>
        </span>
      )}
    </span>
  )
}
