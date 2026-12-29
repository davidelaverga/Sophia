// The bar over the three places (direction C), built as a project's bar is (`.topbar`, the mark, `.segmented`, the
// account), so the two halves share one bar: the mark goes home; the switch shows the three places, all visible, with
// Personal's padlock when it is shut; on the right, the room you're in (back to it, its switches, Leave), who can see
// where you are (nothing at home, where the line with the lock says it), and your account.
import type { ReactNode } from 'react'
import { Icon, Tip, Segmented, usePopover } from '@sophia/ui'
import { AccountMenu, type AccountActions } from '../../app/AccountMenu.tsx'
import { CommandsHost } from '../../app/CommandsHost.tsx'
import type { Identity } from '../../app/dev-identity.ts'
import { MAP } from '../../app/map.ts'
import { PlacesNav } from '../../app/PlacesNav.tsx'
import type { Place } from '../../app/route.ts'
import { CallPill, CallPillSwitches, type InCall } from '../voice/CallPill.tsx'
import { DOCK } from '../voice/dock-words.ts'
import { LOCK_TIP, WHO_SEES } from './places-view.ts'
import { Mark } from '../../app/Mark.tsx'
import { WORK_PLACE } from '../../app/place-names.ts'
import { CallInReach } from '../../app/call-in-reach.tsx'

export type { InCall } from '../voice/CallPill.tsx'

interface Props {
  place: Place
  locked: boolean
  /** Notes carried since Work was last open: on a phone the Work switch counts them. */
  newInWork: number
  identity: Identity
  call: InCall | null
  chip: { open: boolean; set: (open: boolean) => void }
  actions: AccountActions & { go: (place: Place) => void; lockNow: () => void }
  /** What there is here, at the left (docs/plans/navigation.md): the pilot's. */
  here?: ReactNode
  /** Not at the first page of the place, which is gone to from here too. */
  inside?: boolean
}

const SWITCH: ReadonlyArray<{ place: Place; name: string; key: string }> = [
  { place: 'home', name: 'Home', key: 'H' },
  { place: 'personal', name: 'Personal', key: 'P' },
  { place: 'work', name: WORK_PLACE, key: 'W' },
]

function Switch({
  place,
  locked,
  newInWork,
  go,
}: Pick<Props, 'place' | 'locked' | 'newInWork'> & { go: Props['actions']['go'] }) {
  return (
    <Segmented
      role="group"
      label="Places"
      className="places-switch"
      items={SWITCH.map((s) => ({
        id: s.place,
        name: s.name,
        label:
          s.place === 'home' ? (
            <>
              <span className="seg-t">Home</span>
              <span className="seg-i" aria-hidden>
                <Icon name="home" size={14} />
              </span>
            </>
          ) : (
            <>
              {s.place === 'personal' && (
                <span className="seg-lock" aria-hidden>
                  <Icon name="lock" size={12} />
                </span>
              )}
              <span>{s.name}</span>
            </>
          ),
        tip: { label: s.name, keys: s.key, side: 'bottom' },
        ...(s.place === 'personal' && locked && { className: 'locked' }),
        data: { place: s.place, ...(s.place === 'work' && newInWork ? { new: `${newInWork} new` } : {}) },
      }))}
      value={place}
      onChange={go}
    />
  )
}

interface ChipProps {
  place: Place
  chip: Props['chip']
  onLock: () => void
  onPrivacy: () => void
}

/** Who can see where you are, as a button: a tap explains it on any screen, and in Personal offers to lock. */
function PrivacyChip({ place, chip, onLock, onPrivacy }: ChipProps) {
  const pop = usePopover(chip.open, () => chip.set(false))
  // How privacy works opens a sheet: the chip takes the focus first, so the sheet gives it back there.
  const privacy = () => {
    pop.opener.current?.focus()
    onPrivacy()
  }
  const who = place === 'work' ? WHO_SEES.work : WHO_SEES.personal
  return (
    <div ref={pop.wrap} className="chip-wrap" hidden={place === 'home'}>
      <button
        ref={pop.opener}
        className={`chip-private${place === 'work' ? ' team' : ''}`}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={chip.open}
        aria-label={who.name}
        onClick={() => chip.set(!chip.open)}
      >
        <Icon name="lock" size={12} />
        <span className="t">{who.chip}</span>
      </button>
      {chip.open && (
        <div ref={pop.panel} className="popover chip-pop" role="dialog" aria-label={who.name} onKeyDown={pop.onKeyDown}>
          <p>{who.says}</p>
          <div className="row">
            {place !== 'work' && (
              <button className="pill has-tip" type="button" onClick={onLock}>
                Lock now
                <Tip label={LOCK_TIP.open.label} side="bottom" />
              </button>
            )}
            <button className="text-button" type="button" onClick={privacy}>
              How privacy works
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export function PlacesBar(props: Props) {
  return (
    <>
      {MAP ? <Bar {...props} /> : <PlacesHeader {...props} />}
      {/* The palette and the index of keys, here as in a project (docs/plans/places-commands.md). Beside the bar, not
          in it: the bar's backdrop-filter holds fixed children to its own 48 px, so the veil would dim the bar alone
          (Codex on #243). */}
      <CommandsHost />
    </>
  )
}

/** At its left what there is here, and at its right where one can go, always in the same place (docs/plans/navigation.md). */
function Bar({ place, inside, locked, newInWork, identity, call, chip, actions, here }: Props) {
  return (
    <header className="topbar places-bar bar">
      <button type="button" className="mark" aria-label="Sophia, to Home" onClick={() => actions.go('home')}>
        <Mark />
        <span className="mark-word">Sophia</span>
      </button>
      {here}
      <div className="topbar-end">
        {place === 'personal' && (
          <PrivacyChip place={place} chip={chip} onLock={actions.lockNow} onPrivacy={actions.privacy} />
        )}
        <PlacesNav at={place} inside={inside === true} locked={locked} fresh={newInWork} onGo={actions.go} />
        <CallInReach.Provider value={call && <CallPillSwitches call={call} />}>
          <AccountMenu identity={identity} where="places" actions={actions} />
        </CallInReach.Provider>
      </div>
    </header>
  )
}

function PlacesHeader(props: Props) {
  const { place, locked, newInWork, identity, call, chip, actions } = props
  return (
    <header className="topbar places-bar">
      <button type="button" className="mark has-tip" aria-label="Home" onClick={() => actions.go('home')}>
        <Mark />
        <span className="mark-word">Sophia</span>
        <Tip label="Home" keys="H" side="bottom" />
      </button>
      <Switch place={place} locked={locked} newInWork={newInWork} go={actions.go} />
      <div className="topbar-end">
        {/* On the pilot it is at the foot of the page (SignedIn.tsx). */}
        {call && !DOCK.said && <CallPill call={call} />}
        <PrivacyChip place={place} chip={chip} onLock={actions.lockNow} onPrivacy={actions.privacy} />
        {/* A sheet the account menu opens covers the room pill: the call's switches go with it (Codex P1 on #367). */}
        <CallInReach.Provider value={call && <CallPillSwitches call={call} />}>
          <AccountMenu identity={identity} where="places" actions={actions} />
        </CallInReach.Provider>
      </div>
    </header>
  )
}
