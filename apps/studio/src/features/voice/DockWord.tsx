// A dock control's icon and its words (docs/plans/phone-dock.md): on a phone the dock shows the icon alone, in a
// square (theme.css), and the words stay the control's name; on a computer, the words alone.
import type { ReactNode } from 'react'
import { Icon, type IconName } from '@sophia/ui'
import { DOCK } from './dock-words.ts'

interface Props {
  icon: IconName
  /** A letter on the icon, where the words name someone (passing the floor: whose it becomes). */
  badge?: string
  /** For a control with no tip of its own: its words, shown on a phone while it is pressed and held. */
  said?: string
  /** Its name in a word, under the icon on a phone, where no tip is ever seen: on the pilot (room-look.css). */
  under?: string
  /** The same in fewer words, where the foot has no room for all of them (foot-fit.ts). */
  short?: string | undefined
  children: ReactNode
}

export function DockWord({ icon, badge, said, under, short, children }: Props) {
  return (
    <>
      <span className="dock-icon" aria-hidden>
        <Icon name={icon} />
        {badge && <span className="dock-badge">{badge}</span>}
      </span>
      {under && DOCK.said && (
        <span className="dock-under" aria-hidden>
          {under}
        </span>
      )}
      {short && (
        <span className="dock-short" aria-hidden>
          {short}
        </span>
      )}
      <span className="dock-word">{children}</span>
      {said && (
        <span className="tip dock-tip" aria-hidden>
          {said}
        </span>
      )}
    </>
  )
}
