// One of the call's switches, wherever they are: in the dock, beside Join, in the panel's head and in the places' bar.
import { Icon, Tip, type IconName } from '@sophia/ui'

interface ToggleProps {
  on: boolean
  label: string
  /** The shortcut, shown in the tip where it works (RoomStage binds it); none where the room's keys don't reach. */
  keys?: string | undefined
  icons: [IconName, IconName]
  /** Where the tip opens: above at the foot of the screen, below in a bar at its top. */
  side?: 'top' | 'bottom'
  /** Where a switch beside it that goes away hands the focus (the microphone; TextMode, CallSwitches). */
  anchor?: boolean
  onToggle: () => void
  /** Its state in a word or two, beside its mark (dock-words.ts). */
  said?: string | undefined
  /** Its name in a word, under its mark on a phone, where no tip is ever seen (room-look.css). */
  under?: string | undefined
  /** Whose voice goes through it now: it swells with that (useVoiceMeters.ts). */
  voice?: string | undefined
}

/** A toggle: its name says what it controls, aria-pressed says whether it is on, the tip gives its key. */
export function Toggle({
  on,
  label,
  keys,
  icons,
  side = 'top',
  anchor = false,
  onToggle,
  said,
  under,
  voice,
}: ToggleProps) {
  return (
    <button
      type="button"
      className="round has-tip"
      aria-pressed={on}
      aria-label={label}
      data-call-anchor={anchor ? '' : undefined}
      data-under={under}
      data-actor={voice}
      data-speaking={voice === undefined ? undefined : ''}
      onClick={onToggle}
    >
      <Icon name={on ? icons[0] : icons[1]} />
      {said && <span className="dock-state">{said}</span>}
      <Tip label={label} side={side} {...(keys ? { keys } : {})} />
    </button>
  )
}
