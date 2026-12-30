// The Room entrance (02 section 5.2): a luminous pill naming the room it enters, and a short menu for the others (the
// menu button pattern). Pressing it only opens the project; it joins no call, turns on no microphone and shares nothing,
// and it never touches the composer's words. Entering the call stays the Room's own press.
import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from '@sophia/ui'
import {
  enterWords,
  isMenuKey,
  MENU_NAME,
  menuLabel,
  movedTo,
  type Entrance,
  type RoomChoice,
} from './room-entrance-view.ts'

interface Props {
  entrance: Entrance
  onEnter: (projectId: string) => void
  /** What entering does with the words in the composer, while it holds any. */
  note?: string | null
}

function Menu({
  rooms,
  onPick,
  onClose,
}: {
  rooms: readonly RoomChoice[]
  onPick: (projectId: string) => void
  onClose: () => void
}) {
  const rows = useRef<(HTMLButtonElement | null)[]>([])
  const [at, setAt] = useState(0)
  useEffect(() => {
    rows.current[at]?.focus()
  }, [at])
  return (
    <ul
      className="vr-menu"
      role="menu"
      aria-label={MENU_NAME}
      onKeyDown={(e) => {
        if (isMenuKey(e.key)) {
          e.preventDefault()
          setAt(movedTo(e.key, at, rooms.length))
        } else if (e.key === 'Escape' || e.key === 'Tab') {
          if (e.key === 'Escape') e.preventDefault()
          onClose()
        }
      }}
    >
      {rooms.map((room, i) => (
        <li key={room.projectId} role="none">
          <button
            ref={(el) => {
              rows.current[i] = el
            }}
            type="button"
            role="menuitem"
            className="vr-row"
            tabIndex={i === at ? 0 : -1}
            onClick={() => onPick(room.projectId)}
          >
            {enterWords(room.title)}
          </button>
        </li>
      ))}
    </ul>
  )
}

function CarryNote({ id, note }: { id: string; note: string | null }) {
  if (!note) return null
  return (
    <p id={id} className="vr-note" data-carry-note>
      {note}
    </p>
  )
}

export function RoomEntrance({ entrance, onEnter, note = null }: Props) {
  const { main, others } = entrance
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const menu = useId()
  const carry = useId()
  const close = () => {
    setOpen(false)
    toggle.current?.focus()
  }
  return (
    <div className="vr" data-room-entrance data-rule={entrance.rule}>
      <div className="vr-pills">
        <button
          type="button"
          className="vn-pill vn-room vr-enter"
          aria-describedby={note ? carry : undefined}
          onClick={() => onEnter(main.projectId)}
        >
          {enterWords(main.title)}
        </button>
        {others.length > 0 && (
          <button
            ref={toggle}
            type="button"
            className="vn-pill vr-toggle"
            aria-haspopup="menu"
            aria-expanded={open}
            aria-controls={open ? menu : undefined}
            aria-label={menuLabel(main.title)}
            onClick={() => setOpen((was) => !was)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && !open) {
                e.preventDefault()
                setOpen(true)
              }
            }}
          >
            <Icon name="chevron" />
          </button>
        )}
      </div>
      <CarryNote id={carry} note={note} />
      {open && (
        <div id={menu} className="vr-menu-wrap">
          <Menu
            rooms={others}
            onPick={(projectId) => {
              setOpen(false)
              onEnter(projectId)
            }}
            onClose={close}
          />
        </div>
      )}
    </div>
  )
}
