// What a person changes of the room itself, at its lower corner, across from the panels (docs/plans/studio-room.md): how it is
// furnished, and whether it is there at all or only what one looks at, clear. By their marks, each with its name as a tip.
import { useState } from 'react'
import { Tip } from '@sophia/ui'
import { useMedia } from '../../../app/useMedia.ts'
import { turnRoom, useClear } from '../room-view.ts'
import { useWorld } from '../world/world.ts'
import { Furnish, takeAsked } from './Furnish.tsx'
import './room-tools.css'

const PHONE = '(max-width: 760px)'

/** A chair; and the four corners of a room, or what is in it alone. */
const MARKS = {
  office: 'M5.6 3.4h6.8v5.2H5.6zM4 8.2v3.4h10V8.2M5.6 11.6 5 15M12.4 11.6 13 15',
  clear: 'M3 6.4V3h3.4M11.6 3H15v3.4M15 11.6V15h-3.4M6.4 15H3v-3.4M7 7h4v4H7z',
  room: 'M3 14.6V6.2L9 3l6 3.2v8.4M3 14.6h12M6.8 14.6v-4.4h4.4v4.4',
} as const

const Mark = ({ is }: { is: keyof typeof MARKS }) => (
  <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden>
    <path d={MARKS[is]} />
  </svg>
)

interface Props {
  /** Whose office it is; null where there is none to furnish. */
  room: string | null
  /** Into the call, from the office. */
  onJoin: (() => void) | null
}

export function RoomTools({ room, onJoin }: Props) {
  const [clear, phone, world] = [useClear(), useMedia(PHONE), useWorld()]
  const [open, setOpen] = useState(takeAsked)
  if (!world || world === 'none') return null
  const furnishes = room !== null && !clear
  if (phone && !furnishes) return null
  const turns = clear
    ? ({ words: 'Room view', mark: 'room' } as const)
    : ({ words: 'Clear view', mark: 'clear' } as const)
  return (
    <div className="panel-toggles room-tools">
      {furnishes && (
        <button
          type="button"
          className="round has-tip"
          aria-label="Your office"
          aria-expanded={open}
          data-furnishes
          onClick={() => setOpen((was) => !was)}
        >
          <Mark is="office" />
          <Tip label="Your office" side="top" align="start" />
        </button>
      )}
      {!phone && (
        <button type="button" className="round has-tip" aria-label={turns.words} onClick={turnRoom}>
          <Mark is={turns.mark} />
          <Tip label={turns.words} side="top" align="start" />
        </button>
      )}
      {furnishes && open && <Furnish {...{ room, onJoin }} onClose={() => setOpen(false)} />}
    </div>
  )
}
