// React, in the dock (docs/plans/call-reactions.md): one round square, a smile, and the kit's menu over it with Meet's
// six. A reaction chosen goes to everyone in the call and floats up the room; the menu closes and the focus comes back.
import { DOCK } from './dock-words.ts'
import { useState } from 'react'
import { Icon, Menu, MenuItem, Tip, usePopover } from '@sophia/ui'
import { REACTIONS, type ReactionEmoji } from './reactions.ts'

/** This person's hand, where React's menu carries it (a phone's dock, raise-hand.md). */
interface Hand {
  raised: boolean
  onRaise: (raised: boolean) => void
}

export function ReactMenu({ onReact, hand }: { onReact: (emoji: ReactionEmoji) => void; hand?: Hand | undefined }) {
  const [open, setOpen] = useState(false)
  const menu = usePopover(open, () => setOpen(false))
  const react = (emoji: ReactionEmoji) => {
    menu.opener.current?.focus()
    setOpen(false)
    onReact(emoji)
  }
  const raise = (h: Hand) => {
    menu.opener.current?.focus()
    setOpen(false)
    h.onRaise(!h.raised)
  }
  return (
    <div ref={menu.wrap} className="react-menu">
      <button
        ref={menu.opener}
        type="button"
        className="round has-tip"
        aria-label="React"
        data-under={DOCK.said ? 'React' : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="react" />
        <Tip label="React" />
      </button>
      {open && (
        <Menu popover={menu} label="React" side="top" align="center" className="react-list">
          {hand && <MenuItem onClick={() => raise(hand)}>{hand.raised ? 'Lower hand' : 'Raise hand'}</MenuItem>}
          {REACTIONS.map((r) => (
            <MenuItem key={r.emoji} onClick={() => react(r.emoji)}>
              {`${r.emoji} ${r.name}`}
            </MenuItem>
          ))}
        </Menu>
      )}
    </div>
  )
}
