// Invite: the room's link and its QR for guests, emailed invitations, and the room's calendar. A sheet over
// the Studio; nothing here changes the room itself until someone uses a link. Every action says when it is
// working and when it failed, every link can be copied by hand, and what cuts someone off asks first.
import { useEffect, useId, useRef, useState } from 'react'
import type { Invitation, InvitationCreate, LobbyEntry } from '@sophia/contracts'
import { ConfirmButton, Segmented, SwapLabel, Tabs } from '@sophia/ui'
import { createInvitation, reissueInvitation, revokeInvitation } from '../../api/access.ts'
import { ApiError } from '../../api/client.ts'
import { useAdmission, type AdmissionState } from '../../api/useAdmission.ts'
import { Sheet } from '../../app/Sheet.tsx'
import { grows } from '../../app/panel/worn.ts'
import { useFocusKept } from '../../app/useFocusKept.ts'
import { paramIn, showParam } from '../../app/address-param.ts'
import { useOnBackForward } from '../../app/useOnBackForward.ts'
import { NOTICE } from '../personal/notice-view.ts'
import { useCopy } from '../resources/copy.ts'
import {
  admissionLabel,
  doorNote,
  firstInviteTab,
  INVITE_TABS,
  invitationState,
  linkLimits,
  ROLE_NOTE,
  sentNoteShown,
  type InviteTab,
} from './access-view.ts'
import { AdmissionNote } from './AdmissionNote.tsx'
import { CalendarTab } from './CalendarTab.tsx'
import { FromYourProjects } from './FromYourProjects.tsx'
import { InProject } from './InProject.tsx'
import { QrCode, QrWithHer } from './QrCode.tsx'
import { useAddressField } from './useAddressField.tsx'
import { useInvitations, useLobbyDecision, useRefreshInvitations, type SheetContext } from './useAccess.ts'
import { useNow } from '../../app/use-now.ts'

type Tab = InviteTab
const TABS: ReadonlyArray<[Tab, string]> = [
  ['guests', 'Guests'],
  ['members', 'Members'],
  ['calendar', 'Calendar'],
]

/** In the panel each says what the people it brings are brought to. */
const PANEL_TABS: ReadonlyArray<[Tab, string]> = [
  ['guests', 'To the call'],
  ['members', 'To the project'],
  ['calendar', 'A time'],
]

const isOpen = (i: Invitation, now: number) => !i.revokedAt && Date.parse(i.expiresAt) > now && i.uses < i.maxUses

/** The room link: the newest open guest invitation that was not sent to one person. */
const roomLink = (list: readonly Invitation[], now: number) =>
  list.find((i) => i.kind === 'guest' && !i.email && isOpen(i, now)) ?? null

/** What happened to the email, and what to do when it did not go out. */
const EMAIL: Record<Invitation['emailStatus'], string> = {
  none: '',
  sent: 'Sent.',
  failed: 'The email didn’t go out. Copy the link and send it yourself.',
  not_configured: 'Email isn’t set up here. Copy the link and send it yourself.',
}

export function InviteSheet({ context, onClose }: { context: SheetContext; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>(
    () =>
      paramIn(window.location.search, 'invite', INVITE_TABS) ??
      firstInviteTab(context.membership?.role, context.inCall ?? false),
  )
  // The sheet and its tab are in the address while it is open (`?invite=`): a reload or a pasted link opens the same
  // tab; closing takes it away (focus-kept.md).
  useOnBackForward(() => {
    const named = paramIn(window.location.search, 'invite', INVITE_TABS)
    if (named) setTab(named)
  })
  useEffect(() => showParam('invite', tab), [tab])
  useEffect(() => () => showParam('invite', null), [])
  return (
    <Sheet id="invite-title" title="Invite" onClose={onClose} top={<SheetTabs tab={tab} onTab={setTab} />}>
      <TabPanel tab="guests" shown={tab}>
        <GuestsTab context={context} />
      </TabPanel>
      <TabPanel tab="members" shown={tab}>
        <MembersTab context={context} onGuests={() => setTab('guests')} />
      </TabPanel>
      <TabPanel tab="calendar" shown={tab}>
        <CalendarTab context={context} />
      </TabPanel>
    </Sheet>
  )
}

/** Every tab stays mounted, hidden while another is shown: an address or a session half typed survives switching. */
function TabPanel({ tab, shown, children }: { tab: Tab; shown: Tab; children: React.ReactNode }) {
  return (
    <div id={`invite-panel-${tab}`} role="tabpanel" aria-labelledby={`invite-tab-${tab}`} hidden={tab !== shown}>
      {children}
    </div>
  )
}

function SheetTabs({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  return (
    <Tabs
      label="Invite"
      className="sheet-tabs"
      items={(grows() ? PANEL_TABS : TABS).map(([t, label]) => ({ id: t, label, controls: `invite-panel-${t}` }))}
      value={tab}
      onChange={onTab}
      idFor={(t) => `invite-tab-${t}`}
    />
  )
}

function useInviteList(context: SheetContext) {
  const { projectId, identity } = context
  return {
    query: useInvitations(projectId, identity.name, identity.token, true),
    refresh: useRefreshInvitations(projectId, identity.name),
  }
}

/**
 * One action at a time, its failure said in words (the API's own when it is a refusal); then a refresh. Resolves
 * to the action's result, or null when it failed.
 */
function useAction(refresh: () => void) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = async <T,>(key: string, action: () => Promise<T>, failure: string): Promise<T | null> => {
    setBusy(key)
    setError(null)
    try {
      return await action()
    } catch (err: unknown) {
      setError(err instanceof ApiError && err.status > 0 && err.status < 500 ? err.message : failure)
      return null
    } finally {
      setBusy(null)
      refresh()
    }
  }
  return { busy, error, run }
}

/**
 * Copy with a word of thanks that fades back: the label swaps in place, so nothing moves. Refused by the browser, it
 * says so in the words Your data uses, and hands the link over in a field, focused and selected, to copy by hand: a
 * member's invitation link is on screen nowhere else (chat-pace.md).
 */
function CopyButton({ text, quiet = false, leads = false }: { text: string; quiet?: boolean; leads?: boolean }) {
  const { state, refused, copy } = useCopy(() => text)
  const words = leads ? 'Copy the link' : 'Copy link'
  return (
    <>
      <button type="button" className={quiet ? 'ghost' : leads ? 'pill primary' : 'pill'} onClick={copy}>
        <SwapLabel value={state === 'copied' ? 'done' : 'copy'} labels={{ copy: words, done: 'Copied' }} />
      </button>
      {refused !== null && <ByHand link={refused} />}
    </>
  )
}

/** The link to copy by hand, as it shows: focused and selected. */
function ByHand({ link }: { link: string }) {
  const field = useRef<HTMLInputElement>(null)
  const why = useId()
  // Focused (into view, in a long list too) and selected; the field's description says why, read with it once.
  useEffect(() => {
    field.current?.focus()
    field.current?.select()
  }, [link])
  return (
    <span className="copy-by-hand" role="group" aria-label="Copy this link">
      <span id={why}>{NOTICE.clipboardBlocked}</span>
      <input ref={field} className="field-input" readOnly value={link} aria-label="Link" aria-describedby={why} />
    </span>
  )
}

function GuestsTab({ context }: { context: SheetContext }) {
  const { query, refresh } = useInviteList(context)
  const invitations = query.data?.invitations ?? []
  const emailed = invitations.filter((i) => i.kind === 'guest' && !!i.email)
  const now = useNow()
  const link = roomLink(invitations, now)
  return (
    <section className="sheet-tab-body" aria-label="Guests">
      {!grows() && (
        <p className="sheet-lead">
          A link to the room. Guests say their name and wait in the lobby until someone here lets them in. They reach
          the call only, never the project.
        </p>
      )}
      <RoomLinkSlot context={context} loading={query.isPending} link={link} onChange={refresh} />
      <EmailGuest context={context} invitations={emailed} onSent={refresh} />
      {grows() && link && <LinkControls token={context.identity.token} link={link} onChange={refresh} />}
      {emailed.length > 0 && (
        <div className="sheet-form">
          <p className="field-label">Guests invited by email</p>
          <InvitationList invitations={emailed} token={context.identity.token} onChange={refresh} />
        </div>
      )}
      <GuestDoor context={context} />
    </section>
  )
}

interface SlotProps {
  context: SheetContext
  loading: boolean
  link: Invitation | null
  onChange: () => void
}

/**
 * While the list loads, nothing to press: a create button there would make a second link. Created, the link's Copy
 * takes the focus Create had (focus-kept.md).
 */
function RoomLinkSlot({ context, loading, link, onChange }: SlotProps) {
  const box = useRef<HTMLDivElement>(null)
  useFocusKept(box)
  return (
    <div ref={box} className="room-link-slot">
      {loading ? (
        <p className="sheet-status">Loading the room link…</p>
      ) : link ? (
        <RoomLink token={context.identity.token} link={link} onChange={onChange} />
      ) : (
        <CreateRoomLink context={context} onChange={onChange} />
      )}
    </div>
  )
}

function CreateRoomLink({ context, onChange }: { context: SheetContext; onChange: () => void }) {
  const create = useAdmission<InvitationCreate, Invitation>((key, body) =>
    createInvitation(context.identity.token, context.projectId, key, body),
  )
  const { status } = create.state
  return (
    <>
      <button
        type="button"
        className="pill primary"
        disabled={status === 'sending'}
        onClick={() => void create.send({ kind: 'guest' }).then(onChange)}
      >
        {admissionLabel(status, 'Create the room link', 'Creating…')}
      </button>
      <p className="sheet-status" role="status">
        <AdmissionNote state={create.state} onRetry={() => void create.retry().then(onChange)} />
      </p>
    </>
  )
}

interface LinkProps {
  token: string
  link: Invitation
  onChange: () => void
}

function RoomLink(props: LinkProps) {
  const { url } = props.link
  if (grows())
    return (
      <div className="panel-link">
        <QrWithHer value={url} label="QR code of the room link" />
        <CopyButton text={url} leads />
        <p className="panel-says">Guests say their name and wait until someone lets them in.</p>
      </div>
    )
  return (
    <div className="room-link">
      <QrCode value={url} label="QR code of the room link" />
      <p className="link-text" title={url}>
        {url}
      </p>
      <LinkControls {...props} copies />
    </div>
  )
}

/** For how long and how many it is good, and the two ways to end it. */
function LinkControls({ token, link, onChange, copies = false }: LinkProps & { copies?: boolean }) {
  const action = useAction(onChange)
  return (
    <>
      <p className="link-limits">{linkLimits(link, Date.now())}</p>
      <div className="control-row">
        {copies && <CopyButton text={link.url} />}
        <ConfirmButton
          label="Replace link"
          warning="The current link and its QR code stop working."
          confirm="Replace"
          disabled={!!action.busy}
          onConfirm={() =>
            void action.run('replace', () => reissueInvitation(token, link.id), 'Couldn’t replace the link. Try again.')
          }
        />
        <ConfirmButton
          label="Turn off link"
          warning="Nobody new can use it. Guests already inside stay."
          confirm="Turn off"
          disabled={!!action.busy}
          onConfirm={() =>
            void action.run('off', () => revokeInvitation(token, link.id), 'Couldn’t turn the link off. Try again.')
          }
        />
      </div>
      {action.error && (
        <p className="form-error" role="alert">
          {action.error}
        </p>
      )}
    </>
  )
}

/**
 * The door's record: guests let in (out of the call for now, or for good), those declined in the last day
 * (let in after all, or block), and those blocked (unblock). What ends a call or shuts the door asks first;
 * the rest undo each other.
 */
function GuestDoor({ context }: { context: SheetContext }) {
  const { busy, error, decide } = useLobbyDecision(context.projectId, context.identity)
  const by = (status: LobbyEntry['status']) => context.lobby.filter((e) => e.status === status)
  const block = (e: LobbyEntry, warning: string) => (
    <ConfirmButton
      label="Block"
      warning={warning}
      confirm="Block"
      disabled={busy}
      onConfirm={() => void decide([e], 'block')}
    />
  )
  return (
    <>
      <DoorList title="Guests let in" entries={by('admitted')}>
        {(e) => (
          <>
            <ConfirmButton
              label="Remove"
              warning={`${e.displayName} leaves the call and can ask to come back in a minute.`}
              confirm="Remove"
              disabled={busy}
              onConfirm={() => void decide([e], 'deny')}
            />
            {block(e, `${e.displayName} leaves the call and can’t ask again from this device.`)}
          </>
        )}
      </DoorList>
      <DoorList title="Declined today" entries={by('denied')}>
        {(e) => (
          <>
            {block(e, 'They can’t ask again from this device.')}
            <button type="button" className="ghost" disabled={busy} onClick={() => void decide([e], 'admit')}>
              Let in
            </button>
          </>
        )}
      </DoorList>
      <DoorList
        title="Blocked"
        entries={by('blocked')}
        note="A block holds on the device they used. To stop everyone new, replace the room link."
      >
        {(e) => (
          <button type="button" className="ghost" disabled={busy} onClick={() => void decide([e], 'unblock')}>
            Unblock
          </button>
        )}
      </DoorList>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

interface DoorListProps {
  title: string
  entries: readonly LobbyEntry[]
  note?: string
  children: (entry: LobbyEntry) => React.ReactNode
}

function DoorList({ title, entries, note, children }: DoorListProps) {
  const now = useNow()
  if (entries.length === 0) return null
  return (
    <div className="sheet-form">
      <p className="field-label">{title}</p>
      <ul className="invitation-list">
        {entries.map((e) => (
          <li key={e.id}>
            <span className="invitation-who">{e.displayName}</span>
            <span className="invitation-state" title={e.removal?.lastError ?? undefined}>
              {doorNote(e, now)}
            </span>
            <span className="invitation-actions">{children(e)}</span>
          </li>
        ))}
      </ul>
      {note && <p className="sheet-status">{note}</p>}
    </div>
  )
}

interface FormProps {
  context: SheetContext
  /** The list the form's invitations land in: what its note says follows what happens to them there. */
  invitations: readonly Invitation[]
  onSent: () => void
}

/** Each emailed guest gets a link of their own, so it can be turned off without turning off the room link. */
function EmailGuest({ context, invitations, onSent }: FormProps) {
  const address = useAddressField('guest-email')
  const { email } = address
  const create = useAdmission<InvitationCreate, Invitation>((key, body) =>
    createInvitation(context.identity.token, context.projectId, key, body),
  )
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!address.check()) return
    const sent = await create.send({ kind: 'guest', email: email.trim() })
    if (sent) address.setEmail('')
    onSent()
  }
  return (
    <form className="sheet-form" noValidate onSubmit={(e) => void submit(e)}>
      <label htmlFor="guest-email" className={grows() ? 'sr-only' : 'field-label'}>
        Send a guest their own link
      </label>
      <div className="field">
        <input
          {...address.input}
          type="email"
          required
          placeholder={grows() ? 'Or send it to an email' : 'name@company.com'}
          readOnly={create.state.status === 'unknown'}
        />
        <button
          type="submit"
          className={grows() ? 'pill primary' : 'pill'}
          disabled={create.state.status === 'sending' || !email.trim()}
        >
          {admissionLabel(create.state.status, 'Send', 'Sending…')}
        </button>
      </div>
      {address.error}
      <SentNote state={create.state} invitations={invitations} onRetry={() => void create.retry().then(onSent)} />
    </form>
  )
}

interface SentNoteProps {
  state: AdmissionState<InvitationCreate, Invitation>
  invitations: readonly Invitation[]
  onRetry: () => void
}

/**
 * After sending: done, or the link itself when the email could not carry it; nothing once that invitation is cancelled
 * (`sentNoteShown`).
 */
function SentNote({ state, invitations, onRetry }: SentNoteProps) {
  if (state.status !== 'done') {
    return (
      <p className="sheet-status" role="status">
        <AdmissionNote state={state} onRetry={onRetry} />
      </p>
    )
  }
  if (!sentNoteShown(state.result, invitations)) return <p className="sheet-status" role="status" />
  const { emailStatus, url } = state.result
  const byHand = emailStatus === 'failed' || emailStatus === 'not_configured'
  return (
    <p className="sheet-status" role="status">
      {EMAIL[emailStatus]} {byHand && <CopyButton text={url} quiet />}
    </p>
  )
}

function MembersTab({ context, onGuests }: { context: SheetContext; onGuests: () => void }) {
  const { query, refresh } = useInviteList(context)
  // The email field's role is held here, so «From your projects» knows what the line under that field already says.
  const role = useState<MemberRole>('editor')
  if (context.membership?.role !== 'admin') {
    return (
      <section className="sheet-tab-body">
        <p className="sheet-lead">Only project admins can add members. You can still invite guests to the call.</p>
        <button type="button" className="pill" onClick={onGuests}>
          {grows() ? 'Invite to the call' : 'Go to Guests'}
        </button>
        <InProject context={context} />
      </section>
    )
  }
  const members = (query.data?.invitations ?? []).filter((i) => i.kind === 'member')
  return (
    <section className="sheet-tab-body" aria-label="Members">
      {!grows() && (
        <p className="sheet-lead">
          A member works in the project with you. The invitation is bound to one email: only that person can accept it.
        </p>
      )}
      {!grows() && <FromYourProjects context={context} onSent={refresh} said={role[0]} />}
      <MemberForm context={context} invitations={members} onSent={refresh} role={role} />
      {grows() && <FromYourProjects context={context} onSent={refresh} said={role[0]} />}
      <InvitationList invitations={members} token={context.identity.token} onChange={refresh} />
      <InProject context={context} />
    </section>
  )
}

type MemberRole = 'editor' | 'viewer'
const MEMBER_ROLES: readonly { id: MemberRole; label: string }[] = [
  { id: 'editor', label: 'Editor' },
  { id: 'viewer', label: 'Viewer' },
]

interface PickProps {
  role: MemberRole
  setRole: (role: MemberRole) => void
  /** Whether what was sent is known: until it is, it is sent as it was. */
  waits: boolean
}

const RoleInField = ({ role, setRole, waits }: PickProps) => (
  <select
    aria-label="Role"
    value={role}
    disabled={waits}
    onChange={(e) => setRole(e.target.value === 'viewer' ? 'viewer' : 'editor')}
  >
    <option value="editor">Editor</option>
    <option value="viewer">Viewer</option>
  </select>
)

/** In the panel, both at once under the field. */
const RoleUnder = ({ role, setRole, waits }: PickProps) => (
  <Segmented role="group" label="Role" items={MEMBER_ROLES} value={role} onChange={(next) => !waits && setRole(next)} />
)

function MemberForm({
  context,
  invitations,
  onSent,
  role: [role, setRole],
}: FormProps & { role: [MemberRole, (role: MemberRole) => void] }) {
  const address = useAddressField('member-email')
  const { email } = address
  const create = useAdmission<InvitationCreate, Invitation>((key, body) =>
    createInvitation(context.identity.token, context.projectId, key, body),
  )
  const sending = create.state.status === 'sending'
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (sending || !address.check()) return
    if (await create.send({ kind: 'member', role, email: email.trim() })) address.setEmail('')
    onSent()
  }
  // Sent, the field empties and Send waits for the next address: the focus goes back to the field (focus-kept.md).
  const box = useRef<HTMLFormElement>(null)
  useFocusKept(box)
  const pick = { role, setRole, waits: create.state.status === 'unknown' }
  // Sending, it waits keeping the focus (aria-disabled); empty, there is nothing to send (disabled).
  const send = (
    <button
      type="submit"
      className="pill primary"
      data-focus-slot="next"
      disabled={!email.trim()}
      aria-disabled={sending || undefined}
    >
      {admissionLabel(create.state.status, grows() ? 'Send' : 'Send invitation', 'Sending…')}
    </button>
  )
  return (
    <form ref={box} className="sheet-form" noValidate onSubmit={(e) => void submit(e)}>
      <div className="field">
        <label htmlFor="member-email" className="sr-only">
          Email
        </label>
        <input
          {...address.input}
          data-focus-slot="next"
          type="email"
          required
          placeholder="name@company.com"
          readOnly={create.state.status === 'unknown'}
        />
        {!grows() && <RoleInField {...pick} />}
        {grows() && send}
      </div>
      {address.error}
      {grows() && <RoleUnder {...pick} />}
      <p className="role-note">{ROLE_NOTE[role]}</p>
      {!grows() && send}
      <SentNote state={create.state} invitations={invitations} onRetry={() => void create.retry().then(onSent)} />
    </form>
  )
}

interface ListProps {
  invitations: Invitation[]
  token: string
  onChange: () => void
}

/** Which row just did something, for two seconds: a word of thanks in place, then back. */
function useFlash(): [string | null, (id: string) => void] {
  const [id, setId] = useState<string | null>(null)
  useEffect(() => {
    if (!id) return undefined
    const t = setTimeout(() => setId(null), 2000)
    return () => clearTimeout(t)
  }, [id])
  return [id, setId]
}

/**
 * Invitations sent to one person: each open one can be copied, sent again or cancelled. Closed ones (joined,
 * cancelled, expired) fold under one line, so the record stays and the list stays short.
 */
function InvitationList({ invitations, token, onChange }: ListProps) {
  const action = useAction(onChange)
  const [resent, flashResent] = useFlash()
  const now = useNow()
  if (invitations.length === 0) return null
  const open = invitations.filter((i) => isOpen(i, now))
  const closed = invitations.filter((i) => !isOpen(i, now))
  const row = (i: Invitation) => (
    <InvitationRow
      key={i.id}
      invitation={i}
      now={now}
      busy={action.busy === i.id}
      resent={resent === i.id}
      // Sent again only when the email went; otherwise the row's state says what happened instead.
      onResend={() =>
        void action
          .run(i.id, () => reissueInvitation(token, i.id), 'Couldn’t send it again. Try again.')
          .then((next) => {
            if (next?.emailStatus === 'sent') flashResent(i.id)
          })
      }
      onCancel={() => void action.run(i.id, () => revokeInvitation(token, i.id), 'Couldn’t cancel it. Try again.')}
    />
  )
  return (
    <div className="invitations">
      {open.length > 0 && <ul className="invitation-list">{open.map(row)}</ul>}
      {closed.length > 0 && (
        <details className="closed-invitations">
          <summary>{closed.length} closed</summary>
          <ul className="invitation-list">{closed.map(row)}</ul>
        </details>
      )}
      {action.error && (
        <p className="form-error" role="alert">
          {action.error}
        </p>
      )}
    </div>
  )
}

interface RowProps {
  invitation: Invitation
  now: number
  busy: boolean
  resent: boolean
  onResend: () => void
  onCancel: () => void
}

function InvitationRow({ invitation: i, now, busy, resent, onResend, onCancel }: RowProps) {
  return (
    <li data-closed={!isOpen(i, now) || undefined}>
      <span className="invitation-who">{i.email}</span>
      <span className="invitation-state">{invitationState(i, now)}</span>
      {isOpen(i, now) && (
        <span className="invitation-actions">
          <CopyButton text={i.url} quiet />
          <button type="button" className="ghost" disabled={busy} onClick={onResend}>
            <SwapLabel value={resent ? 'done' : 'send'} labels={{ send: 'Send again', done: 'Sent' }} />
          </button>
          <ConfirmButton
            label="Cancel"
            warning="The emailed link stops working."
            confirm="Cancel invitation"
            disabled={busy}
            onConfirm={onCancel}
          />
        </span>
      )}
    </li>
  )
}
