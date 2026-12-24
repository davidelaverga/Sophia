// What a person changes of the room itself, at its lower corner, across from the panels (docs/plans/studio-room.md): how it is
// furnished, whether it is there at all or only what one looks at, and in the call that it is kept in a small window. By their names:
// nobody knew them by their marks (docs/plans/room-says.md).
import { useState, type ReactNode } from 'react'
import { Icon, Tip } from '@sophia/ui'
import { useFaces } from '../../voice/table.ts'
import { useClear } from '../room-view.ts'
import { useWorld } from '../world/world.ts'
import { Furnish } from './Furnish.tsx'
import { ModeSwitch } from './ModeSwitch.tsx'
import './room-tools.css'

interface Props {
  /** Whose office it is; null where there is none to furnish. */
  room: string | null
  /** Into the call, from the office. */
  onJoin: (() => void) | null
  /** In the call: whoever is in it can be seen as faces. */
  faces: boolean
  /** What else there is of it, in the call. */
  children?: ReactNode
}

export function RoomTools({ room, onJoin, faces, children }: Props) {
  const [clear, world] = [useClear(), useWorld()]
  const seen = useFaces() && faces
  const [open, setOpen] = useState(false)
  if (!world || world === 'none') return null
  // There is only something to decorate while it is an office: it comes out from beside that, and goes back in.
  const furnishes = room !== null && !clear && !seen
  return (
    <div className="room-tools">
      <ModeSwitch faces={faces} />
      {room !== null && (
        <span
          className="room-furnishes"
          data-out={furnishes || undefined}
          data-grows={furnishes ? '' : 'no'}
          inert={!furnishes}
        >
          <button
            type="button"
            className="pill has-tip"
            aria-expanded={open && furnishes}
            aria-label="Decorate"
            data-furnishes
            onClick={() => setOpen((was) => !was)}
          >
            <span>Decorate</span>
            {/* Beside the switch it is of, as each device has its own: where there is no room for the word. */}
            <Icon name="chevron" size={14} />
            <Tip label="The walls, the table and the chairs. Only you see it" />
          </button>
        </span>
      )}
      {children}
      {furnishes && open && <Furnish {...{ room, onJoin }} onClose={() => setOpen(false)} />}
    </div>
  )
}
