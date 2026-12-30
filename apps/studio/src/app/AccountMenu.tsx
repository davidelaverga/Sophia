// The account, one control in every bar (the places' and a project's): the avatar opens a menu with who is signed in
// (their picture, name, email and how they signed in; account-menu.md), «Your name» where the server serves profiles
// (profile-editor.md), "Your data" and how privacy works, passkeys, and signing out. From a project the first two open at home, where the
// personal space's own sheets are. Locally the dev identity is chosen in its head. It is the kit's menu, and closes
// like any popover (usePopover): Escape returns to the avatar, a press anywhere else closes it.
import { lazy, Suspense, useEffect, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Menu, MenuHead, MenuItem, MenuSep, type Popover, Tip, usePopover } from '@sophia/ui'
import { authMode, passkeysOffered } from './auth.ts'
import { accountOf } from './auth-callback.ts'
import { Avatar } from './Avatar.tsx'
import { Me } from './panel/Someone.tsx'
import { devIdentities, type Identity } from './dev-identity.ts'
import { askCommands } from './CommandsHost.tsx'
import { PasskeySheet } from './PasskeySheet.tsx'
import { ProfileSheet } from './ProfileSheet.tsx'
import { NEXT } from './next.ts'
import { AccountPages } from './panel/AccountPages.tsx'
import { type SettingsPage, SettingsPanel } from './panel/SettingsPanel.tsx'
import { comesBack } from './panel/way-back.ts'
import { grows } from './panel/worn.ts'
import { keyLabel, onMac } from './shortcuts.ts'
import { signedInWith } from './profile.ts'
import { type Theme, useTheme } from './theme.ts'
import { reportsOn } from './crash-report.ts'
import { FeedbackSheet } from './FeedbackSheet.tsx'
import { type Handover, SettingsSheet } from './SettingsSheet.tsx'
import { closingEveryDialog } from './useDialog.ts'
import { useMyProfile, useShownIdentity } from './useMyProfile.ts'

export interface AccountActions {
  data: () => void
  privacy: () => void
  chooseDev: (identity: Identity | null) => void
  /** This device only (sign-out-scope.md). */
  signOut: () => void
  /** Every device the account is on: Settings asks first. */
  signOutEverywhere: () => void
  /** Shuts the personal padlock, where what is personal is on screen and has no padlock of its own beside it (the pilot's Home). */
  lock?: () => void
}

/** Where the menu is: in the places D opens your data; in a project it takes you home first. */
type Where = 'places' | 'project'

const DATA_TIP: Record<Where, { label: string; keys: string | null }> = {
  places: { label: 'What your personal space keeps', keys: 'D' },
  project: { label: 'Opens at home', keys: null },
}

/** In a project, the item says whose data it is: the personal space's, at home (account-menu.md). */
const DATA_LABEL: Record<Where, string> = { places: 'Your data', project: 'Your personal data' }

function DevChoice({ identity, onChoose }: { identity: Identity; onChoose: (i: Identity | null) => void }) {
  return (
    <select
      aria-label="Acting as"
      value={identity.name}
      onChange={(e) => onChoose(devIdentities.find((i) => i.name === e.target.value) ?? null)}
    >
      {/* The dev guest is for invitation links (/join), not the member Studio. */}
      {devIdentities
        .filter((i) => i.role !== 'guest')
        .map((i) => (
          <option key={i.name} value={i.name}>
            {i.name}
          </option>
        ))}
    </select>
  )
}

/**
 * Who is signed in: their picture, their name (the one their projects see, else the provider's, else the email), the
 * email under a name, and how they signed in. The email is theirs to see here; it is never their name to others.
 */
function Head({
  identity,
  name,
  onChoose,
}: {
  identity: Identity
  name: string | null
  onChoose: (i: Identity | null) => void
}) {
  const how = signedInWith(identity.provider)
  return (
    <MenuHead>
      <span className="account-who">
        {/* The face says the name beside it: the saved one first (one-truth.md). */}
        <Avatar identity={{ ...identity, displayName: name }} />
        <span className="account-names">
          <span className="account-name">{name ?? identity.name}</span>
          {authMode !== 'dev' && name && <span>{identity.name}</span>}
          {authMode !== 'dev' && how && <span>{how}</span>}
        </span>
      </span>
      {authMode === 'dev' && <DevChoice identity={identity} onChoose={onChoose} />}
    </MenuHead>
  )
}

/** The appearance (docs/plans/light-mode.md): the dark room, the report's paper, or the system's. */
const THEMES: readonly (readonly [Theme, string, string])[] = [
  ['dark', 'Dark', 'Dark'],
  ['light', 'Light', 'Light'],
  // One word on the row; its whole name, which holds the word, for whoever hears it.
  ['system', 'System', 'Follow the system'],
]

/** The theme on one row: the menu's radio items side by side, the one on lit (account-menu.md). */
function Appearance() {
  const [theme, setTheme] = useTheme()
  return (
    <>
      <MenuSep />
      <div className="menu-choices" role="group" aria-label="Theme">
        <span className="menu-choices-label" aria-hidden>
          Theme
        </span>
        {THEMES.map(([value, label, name]) => (
          <MenuItem key={value} checked={theme === value} aria-label={name} onClick={() => setTheme(value)}>
            {label}
          </MenuItem>
        ))}
      </div>
    </>
  )
}

interface Props {
  identity: Identity
  where: Where
  actions: AccountActions
}

/** The sheet the menu opened, one at a time: Settings hands over to Passkeys or feedback, your data or privacy, the keys. */
type SheetName = 'passkeys' | 'feedback' | 'settings' | 'figure' | `name:${string}` | null

/** «Your figure» (docs/plans/table-figures.md): part of the map's prototype, behind its flag, and its own chunk. */
const FigureSheet =
  import.meta.env.VITE_SOPHIA_MAP === '1' && NEXT
    ? lazy(() => import('../features/figure/FigureSheet.tsx').then((m) => ({ default: m.FigureSheet })))
    : null

interface SheetsProps {
  which: Exclude<SheetName, null>
  identity: Identity
  actions: AccountActions
  onSheet: (sheet: SheetName) => void
  /** The menu, open again: Settings goes back to it. */
  onMenu: () => void
}

/** «Your name», only for the account it was opened for, keyed by it (Codex P1 on #388). */
function NameSheet({ which, identity, onClose }: { which: string; identity: Identity; onClose: () => void }) {
  const account = which.slice('name:'.length)
  return account === accountOf(identity) ? <ProfileSheet key={account} identity={identity} onClose={onClose} /> : null
}

function AccountSheet(props: SheetsProps) {
  const { which, actions, onSheet } = props
  // The sheet Settings handed over to: closed, it gives Settings back, at the press that opened it (CONTRIBUTING.md, one
  // sheet at a time; Codex P2 on #398). It lasts while a sheet is open, so one the menu opens has none.
  const [handed, setHanded] = useState<Handover | null>(null)
  const close = () => onSheet(null)
  const handOver = (to: Handover) => () => {
    setHanded(to)
    onSheet(to)
  }
  if (which.startsWith('name:')) return <NameSheet which={which} identity={props.identity} onClose={close} />
  // Put away with every sheet (Open on the recap, for a report), it gives nothing back: Settings would cover the report.
  // A page of the panel has its own Back, so closing it closes the panel.
  const closeHanded = handed === which && !grows() ? () => onSheet(closingEveryDialog() ? null : 'settings') : close
  if (which === 'figure')
    return (
      FigureSheet && (
        <Suspense fallback={null}>
          <FigureSheet key={accountOf(props.identity)} person={accountOf(props.identity)} onClose={close} />
        </Suspense>
      )
    )
  if (which === 'passkeys') return <PasskeySheet onClose={closeHanded} />
  if (which === 'feedback') return <FeedbackSheet onClose={closeHanded} />
  if (grows()) return <SettingsPages {...props} />
  const leaveFor = (run: () => void) => () => {
    close()
    run()
  }
  return (
    <SettingsSheet
      identity={props.identity}
      onData={leaveFor(actions.data)}
      onPrivacy={leaveFor(actions.privacy)}
      onSignOutEverywhere={leaveFor(actions.signOutEverywhere)}
      onPasskeys={handOver('passkeys')}
      onFeedback={handOver('feedback')}
      onShortcuts={leaveFor(() => askCommands('index'))}
      onClose={close}
      back={handed}
    />
  )
}

/** The page one comes back to Settings from, so the focus goes to what opened it. Outside React: Settings itself went. */
let cameFrom: SettingsPage | null = null

/** Settings in the panel: each of its pages is a page of the panel, and gives it back. */
function SettingsPages({ identity, actions, onSheet, onMenu }: SheetsProps) {
  const [from] = useState(() => cameFrom)
  useEffect(() => {
    cameFrom = null
  }, [])
  const pages: Record<SettingsPage, () => void> = {
    name: () => onSheet(`name:${accountOf(identity)}`),
    passkeys: () => onSheet('passkeys'),
    feedback: () => onSheet('feedback'),
    data: actions.data,
    privacy: actions.privacy,
    keys: () => askCommands('index'),
  }
  const close = () => onSheet(null)
  return (
    <SettingsPanel
      identity={identity}
      from={from}
      onPage={(page) => {
        close()
        comesBack(() => {
          cameFrom = page
          comesBack(onMenu)
          onSheet('settings')
        })
        pages[page]()
      }}
      onSignOutEverywhere={() => {
        close()
        actions.signOutEverywhere()
      }}
      onClose={close}
    />
  )
}

type Pick = (run: () => void) => () => void

/** Today's menu: every row at once, under who one is. */
function TodayRows(props: {
  identity: Identity
  where: Where
  actions: AccountActions
  pick: Pick
  menu: Popover
  onSheet: (sheet: SheetName) => void
}) {
  const { identity, where, actions, pick, menu, onSheet: setSheet } = props
  const mine = useMyProfile(identity)
  const tip = DATA_TIP[where]
  return (
    <Menu popover={menu} label="Account" className="account-menu">
      <Head
        identity={identity}
        name={mine.profile?.displayName ?? identity.displayName ?? null}
        onChoose={actions.chooseDev}
      />
      {mine.offered && <MenuItem onClick={pick(() => setSheet(`name:${accountOf(identity)}`))}>Your name</MenuItem>}
      {FigureSheet && <MenuItem onClick={pick(() => setSheet('figure'))}>Your figure</MenuItem>}
      <MenuItem className="has-tip" onClick={pick(actions.data)}>
        {DATA_LABEL[where]}
        <Tip label={tip.label} {...(tip.keys ? { keys: tip.keys } : {})} side="bottom" align="end" />
      </MenuItem>
      <Privacy {...{ actions, pick }} />
      <Appearance />
      <MenuItem onClick={pick(() => setSheet('settings'))}>Settings…</MenuItem>
      <MenuSep />
      <MenuItem
        detail={<span className="menu-key">{keyLabel('mod+/', onMac)}</span>}
        onClick={pick(() => askCommands('index'))}
      >
        Keyboard shortcuts
      </MenuItem>
      {/* Only where it goes somewhere: a Studio with no crash service offers no dead end (crash-feedback.md). */}
      {reportsOn() && <MenuItem onClick={pick(() => setSheet('feedback'))}>Send feedback</MenuItem>}
      <MenuSep />
      {passkeysOffered && authMode !== 'dev' && (
        <MenuItem onClick={pick(() => setSheet('passkeys'))}>Passkeys</MenuItem>
      )}
      <MenuItem onClick={pick(actions.signOut)}>Sign out</MenuItem>
    </Menu>
  )
}

export function AccountMenu({ identity, where, actions }: Props) {
  const [open, setOpen] = useState(false)
  // One sheet at a time (Settings hands over to Passkeys or feedback). «Your name» carries the account it was opened for:
  // another account coming in (another tab) closes it, so nothing typed for one is ever saved for the next (Codex P1
  // on #388).
  const [sheet, setSheet] = useState<SheetName>(null)
  const shown = useShownIdentity(identity)
  const menu = usePopover(open, () => setOpen(false))
  // The item goes with the menu: its button takes the focus first, so a sheet the item opens gives it back there.
  const pick = (run: () => void) => () => {
    menu.opener.current?.focus()
    setOpen(false)
    run()
  }
  return (
    <div ref={menu.wrap} className="account">
      <AccountButton identity={shown} opener={menu.opener} open={open} onToggle={() => setOpen(!open)} />
      {open &&
        (grows() ? (
          <AccountPages
            identity={identity}
            popover={menu}
            data={DATA_LABEL[where]}
            onBack={() => setOpen(true)}
            rows={{
              settings: pick(() => setSheet('settings')),
              figure: FigureSheet && pick(() => setSheet('figure')),
              data: pick(actions.data),
              privacy: pick(actions.privacy),
              lock: actions.lock && pick(actions.lock),
              keys: pick(() => askCommands('index')),
              signOut: pick(actions.signOut),
            }}
          >
            {authMode === 'dev' && <DevChoice identity={identity} onChoose={actions.chooseDev} />}
          </AccountPages>
        ) : (
          <TodayRows {...{ identity, where, actions, pick, menu }} onSheet={setSheet} />
        ))}
      {/* The sheets go over the page, not inside the bar, whose blur would hold a fixed sheet within its own box. */}
      {sheet &&
        createPortal(
          <AccountSheet
            which={sheet}
            identity={identity}
            actions={actions}
            onSheet={setSheet}
            onMenu={() => setOpen(true)}
          />,
          document.body,
        )}
    </div>
  )
}

/** How privacy works; and the padlock, where it is asked for from here. */
const Privacy = ({ actions, pick }: { actions: AccountActions; pick: Pick }) => (
  <>
    <MenuItem onClick={pick(actions.privacy)}>How privacy works</MenuItem>
    {actions.lock && <MenuItem onClick={pick(actions.lock)}>Lock your space</MenuItem>}
  </>
)

/** The account's button: its avatar, opening and closing the menu. */
function AccountButton(props: {
  identity: Identity
  opener: RefObject<HTMLButtonElement | null>
  open: boolean
  onToggle: () => void
}) {
  return (
    <button
      ref={props.opener}
      className="account-btn has-tip"
      type="button"
      aria-haspopup="menu"
      aria-expanded={props.open}
      aria-label="Account"
      onClick={props.onToggle}
    >
      {/* The same light the menu and Settings are about: it goes there, and comes back (panel/travels.ts). */}
      <span className="account-light" data-travels="me">
        {grows() ? <Me identity={props.identity} size={28} /> : <Avatar identity={props.identity} />}
      </span>
      <Tip label="Account" side="bottom" align="end" />
    </button>
  )
}
