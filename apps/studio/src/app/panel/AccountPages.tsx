// The account's menu as the first page of its panel (docs/plans/panels-grow.md): who one is, and the ways on. A row that opens a page says so,
// and one comes back from it to here. What a row does is AccountMenu's.
import type { ReactNode } from 'react'
import { Icon, Menu, MenuHead, MenuItem, type Popover } from '@sophia/ui'
import { authMode } from '../auth.ts'
import type { Identity } from '../dev-identity.ts'
import { shortName } from '../../features/voice/room-view.ts'
import { useShownIdentity } from '../useMyProfile.ts'
import { MenuPanel } from './MenuPanel.tsx'
import { Me } from './Someone.tsx'
import { comesBack } from './way-back.ts'

/** Going on says how to come back first. */
export interface AccountRows {
  settings: () => void
  figure: (() => void) | null
  data: () => void
  privacy: () => void
  lock: (() => void) | undefined
  keys: () => void
  signOut: () => void
}

interface Props {
  identity: Identity
  popover: Popover
  /** What one's data is called from where one is. */
  data: string
  rows: AccountRows
  /** The menu, open again. */
  onBack: () => void
  /** Who one is, chosen, on a developer's own machine. */
  children?: ReactNode
}

export function AccountPages({ identity, popover, data, rows, onBack, children }: Props) {
  const shown = useShownIdentity(identity)
  const name = shown.displayName ?? shortName(identity.name)
  const goes = (words: string, run: () => void) => (
    <MenuItem
      onClick={() => {
        comesBack(onBack)
        run()
      }}
    >
      <span>{words}</span>
      <Icon name="forward" />
    </MenuItem>
  )
  return (
    <Menu popover={popover} label="Account" className="account-menu panel-menu">
      <MenuPanel opener={popover.opener} />
      <MenuHead>
        <span className="panel-you">
          <Me identity={shown} size={46} />
          <span className="account-names">
            <span className="account-name">{name}</span>
            {authMode !== 'dev' && <span>{identity.name}</span>}
          </span>
        </span>
        {children}
      </MenuHead>
      {goes('Settings', rows.settings)}
      {rows.figure && (
        // A place of its own, with its own way out.
        <MenuItem onClick={rows.figure}>
          <span>Your figure</span>
          <Icon name="forward" />
        </MenuItem>
      )}
      {goes(data, rows.data)}
      {goes('How privacy works', rows.privacy)}
      {goes('Keyboard shortcuts', rows.keys)}
      {rows.lock && <MenuItem onClick={rows.lock}>Lock your space</MenuItem>}
      <MenuItem onClick={rows.signOut}>Sign out</MenuItem>
    </Menu>
  )
}
