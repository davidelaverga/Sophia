// What a person changes of the room itself, at its lower corner, across from the panels (docs/plans/studio-room.md): how it is
// furnished, whether it is there at all or only what one looks at, and in the call that it is kept in a small window. By their names:
// nobody knew them by their marks (docs/plans/room-says.md).
import { useState, type ReactNode } from 'react'
import { useMedia } from '../../../app/useMedia.ts'
import { turnRoom, useClear } from '../room-view.ts'
import { useWorld } from '../world/world.ts'
import { Furnish } from './Furnish.tsx'
import './room-tools.css'

const PHONE = '(max-width: 760px)'

interface Props {
  /** Whose office it is; null where there is none to furnish. */
  room: string | null
  /** Into the call, from the office. */
  onJoin: (() => void) | null
  /** What else there is of it, in the call. */
  children?: ReactNode
}

export function RoomTools({ room, onJoin, children }: Props) {
  const [clear, phone, world] = [useClear(), useMedia(PHONE), useWorld()]
  const [open, setOpen] = useState(false)
  if (!world || world === 'none') return null
  const furnishes = room !== null && !clear
  if (phone && !furnishes) return null
  return (
    <div className="room-tools">
      {furnishes && (
        <button
          type="button"
          className="pill"
          aria-expanded={open}
          data-furnishes
          onClick={() => setOpen((was) => !was)}
        >
          Your office
        </button>
      )}
      {!phone && (
        <button type="button" className="pill" onClick={turnRoom}>
          {clear ? 'Room view' : 'Plain view'}
        </button>
      )}
      {children}
      {furnishes && open && <Furnish {...{ room, onJoin }} onClose={() => setOpen(false)} />}
    </div>
  )
}
