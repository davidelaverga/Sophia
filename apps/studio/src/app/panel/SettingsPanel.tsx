// Settings as the panel's page (docs/plans/panels-grow.md): who one is, how a call begins, and the ways on to the rest of one's account, each a
// page of the same panel. What each does is SettingsSheet's, which is today's.
import { useEffect, useRef } from 'react'
import { Button, ConfirmButton, Icon, Segmented } from '@sophia/ui'
import { authMode, passkeysOffered } from '../auth.ts'
import { reportsOn } from '../crash-report.ts'
import type { Identity } from '../dev-identity.ts'
import { chooseGraphics, useGraphics, useLevel, type Graphics } from '../graphics.ts'
import { LEVEL_SAID } from '../graphics-said.ts'
import { useLight, type Light } from '../night.ts'
import { chooseLight } from '../turn-light.ts'
import { MAP } from '../map.ts'
import { shortName } from '../../features/voice/room-view.ts'
import { signedInWith } from '../profile.ts'
import { Sheet } from '../Sheet.tsx'
import { EVERYWHERE } from '../sign-out.ts'
import { useMyProfile, useShownIdentity } from '../useMyProfile.ts'
import { rememberMic, useMicOnJoin } from '../../features/voice/mic-preference.ts'
import { useMirror } from '../../features/voice/mirror-preference.ts'
import { PanelRow, PanelSwitch } from './rows.tsx'
import { Me } from './Someone.tsx'

/** The pages it goes on to. */
export type SettingsPage = 'name' | 'data' | 'privacy' | 'keys' | 'passkeys' | 'feedback'

interface Props {
  identity: Identity
  onPage: (page: SettingsPage) => void
  onSignOutEverywhere: () => void
  onClose: () => void
  /** The page one comes back from: the focus goes to what opened it. */
  from: SettingsPage | null
}

function You({ identity, onName }: { identity: Identity; onName: () => void }) {
  const shown = useShownIdentity(identity)
  const name = shown.displayName ?? shortName(identity.name)
  const { offered } = useMyProfile(identity)
  const how = signedInWith(identity.provider)
  return (
    <div className="panel-you">
      <Me identity={shown} size={60} />
      <div>
        <h3>{name}</h3>
        {authMode !== 'dev' && <p>{identity.name}</p>}
        {authMode !== 'dev' && how && <p>{how}</p>}
      </div>
      {offered && (
        <Button
          kind="icon"
          size="sm"
          className="panel-pen"
          aria-label="Change your name"
          data-to="name"
          onClick={onName}
        >
          <Icon name="edit" />
        </Button>
      )}
    </div>
  )
}

function InACall() {
  const mic = useMicOnJoin()
  const mirror = useMirror()
  return (
    <section>
      <h3 className="field-label">In a call</h3>
      <PanelSwitch label="Join with my microphone on" on={mic} onChange={rememberMic} />
      <PanelSwitch label="Mirror my video" on={mirror.on} onChange={(on) => on !== mirror.on && mirror.toggle()} />
    </section>
  )
}

const LIGHTS: readonly { id: Light; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'hour', label: 'By the hour' },
]
/** Offered to whoever has it from before (theme.ts). */
const SYSTEM = { id: 'system', label: 'System' } as const

/** Light, dark, or as the hour is: it is seen at once, and is only for this browser. */
function Appearance() {
  const light = useLight()
  return (
    <section>
      <h3 className="field-label">Appearance</h3>
      <Segmented
        role="group"
        label="Appearance"
        size="sm"
        items={light === 'system' ? [...LIGHTS, SYSTEM] : LIGHTS}
        value={light}
        onChange={chooseLight}
      />
      {light === 'hour' && <p className="panel-says">Dark from 7 in the evening until 6 in the morning.</p>}
    </section>
  )
}

const DRAWS: readonly { id: Graphics; label: string; says: string }[] = [
  { id: 'auto', label: 'Automatic', says: 'now. It changes by itself, and says so.' },
  { id: 'low', label: 'Low', says: 'No reflections. Uses the least battery.' },
  { id: 'medium', label: 'Medium', says: 'Soft reflections.' },
  { id: 'high', label: 'High', says: 'Clear reflections and finer edges. Uses more battery.' },
]

/** How much of the room is drawn: it is seen behind the panel as it is chosen, and is only for this browser. */
function InTheRoom() {
  const [graphics, level] = [useGraphics(), useLevel()]
  const says = DRAWS.find(({ id }) => id === graphics)?.says
  return (
    <section>
      <h3 className="field-label">Graphics</h3>
      <Segmented role="group" label="Graphics" size="sm" items={DRAWS} value={graphics} onChange={chooseGraphics} />
      <p className="panel-says">{graphics === 'auto' ? `${LEVEL_SAID[level]} ${says ?? ''}` : says}</p>
    </section>
  )
}

export function SettingsPanel({ identity, onPage, onSignOutEverywhere, onClose, from }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  // Once the panel took the focus (useDialog, in the child Sheet, runs first).
  useEffect(() => {
    if (from) panel.current?.querySelector<HTMLElement>(`[data-to="${from}"]`)?.focus()
  }, [from])
  const row = (page: SettingsPage, words: string) => (
    <PanelRow data-to={page} onClick={() => onPage(page)}>
      {words}
    </PanelRow>
  )
  return (
    <Sheet id="settings-title" title="Settings" onClose={onClose} panelRef={panel} className="settings-panel">
      <You identity={identity} onName={() => onPage('name')} />
      <Appearance />
      {MAP && <InTheRoom />}
      <InACall />
      <section>
        <h3 className="field-label">Your account</h3>
        {row('data', 'Your data')}
        {row('privacy', 'How privacy works')}
        {row('keys', 'Keyboard shortcuts')}
        {passkeysOffered && authMode !== 'dev' && row('passkeys', 'Passkeys')}
        {reportsOn() && row('feedback', 'Send feedback')}
        <ConfirmButton {...EVERYWHERE} className="panel-row" onConfirm={onSignOutEverywhere} />
      </section>
      <p className="panel-foot">
        <a href="/terms" target="_blank" rel="noopener noreferrer">
          Terms of use
        </a>
        <a href="/privacy" target="_blank" rel="noopener noreferrer">
          Privacy notice
        </a>
      </p>
    </Sheet>
  )
}
