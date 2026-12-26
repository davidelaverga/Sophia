// What a person changes of the room itself, at its lower corner, across from the panels (docs/plans/studio-room.md): how it is
// furnished, whether it is there at all or only what one looks at, and in the call that it is kept in a small window. By their names:
// nobody knew them by their marks (docs/plans/room-says.md).
import { useEffect, useState, type ReactNode } from 'react'
import { Icon, Tip } from '@sophia/ui'
import { justFaces, useFaces } from '../../voice/table.ts'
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

/** Whoever goes to the faces is told that nobody else did: for so long. */
const SAYS = 4200
function OnlyYours({ seen }: { seen: boolean }) {
  // The foot is drawn anew with the faces: it is told as they come, and not of those that were there already.
  const [says, setSays] = useState(() => seen && justFaces())
  useEffect(() => {
    if (!says) return undefined
    const timer = setTimeout(() => setSays(false), SAYS)
    return () => clearTimeout(timer)
  }, [says])
  return says ? (
    <p className="ways-said" role="status">
      Only you see it this way. The others choose theirs
    </p>
  ) : null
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
      <OnlyYours seen={seen} />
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
