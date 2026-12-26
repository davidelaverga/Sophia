import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Membership, MissionEntry } from '@sophia/contracts'
import { accountOf } from '../../app/auth-callback.ts'
import { pilotExplore, usePilot } from '../../app/creative-flow-pilot.ts'
import type { Identity } from '../../app/dev-identity.ts'
import type { ExploreResultAddress } from '../../app/route.ts'
import { PROJECT_DRAFT_FENCE, projectDraftReadRefused, projectDraftsFenced } from '../../app/revision-retention.ts'
import { canInvite, membershipKey } from '../access/useAccess.ts'
import type { RoomPanel } from '../studio/StudioShell.tsx'
import { snapshotKey } from '../studio/useProjectFeed.ts'
import { ExploreNote } from './ExploreNote.tsx'
import { ManagedExploreSession } from './ManagedExploreSession.tsx'

const enabled = import.meta.env.VITE_SOPHIA_MANAGED_EXPLORE === '1'
const contentOrigin = import.meta.env.VITE_SOPHIA_PREVIEW_ORIGIN ?? ''

interface Props {
  projectId: string
  identity: Identity
  owns: boolean
  membership: Membership | undefined
  exploreResult?: ExploreResultAddress | null | undefined
  onOpenExploreResult?: ((address: ExploreResultAddress) => void) | undefined
  onCloseExploreResult?: (() => void) | undefined
  panel: RoomPanel
  call: ReactNode
}

export function useExploreAuthority(projectId: string, viewer: string, actorId: string | undefined) {
  const client = useQueryClient()
  const pilot = usePilot()
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!enabled) return () => undefined
      return client.getQueryCache().subscribe(({ type, query }) => {
        if (type !== 'updated' && type !== 'removed') return
        const key: unknown = query.queryKey
        if (!Array.isArray(key) || key[1] !== projectId || key[2] !== viewer) return
        if (key[0] === 'membership' || key[0] === 'snapshot' || key[0] === PROJECT_DRAFT_FENCE) onChange()
      })
    },
    [client, projectId, viewer],
  )
  const current = () => {
    const membership = client.getQueryState<Membership>(membershipKey(projectId, viewer))
    return (
      enabled &&
      pilotExplore(pilot?.current()) &&
      !!actorId &&
      membership?.data?.actorId === actorId &&
      canInvite(membership.data) &&
      !projectDraftsFenced(client, projectId, viewer) &&
      !projectDraftReadRefused('membership', membership) &&
      !projectDraftReadRefused('snapshot', client.getQueryState(snapshotKey(projectId, viewer)))
    )
  }
  const outcome = () => {
    if (!enabled) return 'withheld'
    const member = client.getQueryState(membershipKey(projectId, viewer))
    if (!actorId && (!member || member.status === 'pending')) return 'pending'
    return current() ? 'allowed' : 'withheld'
  }
  const access = useSyncExternalStore(subscribe, outcome)
  return { allowed: access === 'allowed', pending: access === 'pending', current }
}

const focusBriefInRoom = (room: ParentNode = document) =>
  requestAnimationFrame(() => {
    const toggles = room.querySelectorAll<HTMLButtonElement>('.panel-toggles [data-panel="brief"]')
    Array.from(toggles)
      .find((toggle) => toggle.getClientRects().length > 0)
      ?.focus({ preventScroll: true })
  })

function ExploreAddressNotice({ loading, close, call }: { loading: boolean; close: () => void; call: ReactNode }) {
  return (
    <aside className="managed-explore" aria-label="Explore workspace">
      <header className="managed-explore-head">
        <h2>Explore</h2>
        <button
          type="button"
          className="pill"
          onClick={(event) => {
            const room = event.currentTarget.closest('.studio')
            close()
            if (room) focusBriefInRoom(room)
          }}
        >
          Back to Studio
        </button>
        <div className="managed-explore-call">{call}</div>
      </header>
      <p className="explore-read-note" role="status">
        {loading ? 'Opening Explore…' : 'This Explore version is unavailable.'}
      </p>
    </aside>
  )
}

function AddressedExplore({
  projectId,
  identity,
  exploreResult,
  membership,
  panel,
  call,
  onOpenExploreResult,
  leave,
  authority,
}: Props & { leave: () => void; authority: ReturnType<typeof useExploreAuthority> }) {
  const actorId = membership?.actorId
  const account = accountOf(identity)
  const address = exploreResult?.projectId === projectId ? exploreResult : null
  const sessionId = address?.sessionId
  const versionId = address?.versionId
  const showPanel = panel.show
  useEffect(() => {
    showPanel(null)
  }, [sessionId, versionId, showPanel])
  if (!address || !actorId || !authority.allowed)
    return <ExploreAddressNotice loading={address !== null && authority.pending} close={leave} call={call} />
  const selection = {
    addressedVersionId: address.versionId,
    onAddressedVersion: (next: string) => {
      if (next !== address.versionId && authority.current()) onOpenExploreResult?.({ ...address, versionId: next })
    },
  }
  return (
    <ManagedExploreSession
      {...selection}
      key={JSON.stringify([account, projectId, actorId, address.sessionId])}
      scope={{ projectId, token: identity.token }}
      account={account}
      actorId={actorId}
      mayKeepFeedback={authority.current}
      sessionId={address.sessionId}
      visible={!panel.panel}
      contentOrigin={contentOrigin}
      call={call}
      onBack={() => {
        leave()
        panel.show('brief')
      }}
      onRoom={() => {
        leave()
        focusBriefInRoom()
      }}
    />
  )
}

/** The room stays mounted while the founder moves from the saved note into a personal workspace. */
export function useStudioExplore(props: Props) {
  const { projectId, identity, owns, membership, panel, exploreResult, onCloseExploreResult } = props
  const account = accountOf(identity)
  const scope = { projectId, token: identity.token }
  const actorId = membership?.actorId
  const authority = useExploreAuthority(projectId, identity.name, actorId)
  const scopeKey = JSON.stringify([account, projectId, actorId])
  const [seed, setSeed] = useState<string | null>(null)
  const [explore, setExplore] = useState<{ scopeKey: string; id: string } | null>(null)
  const [visible, show] = useState(false)
  const leaveAddress = () => {
    show(false)
    onCloseExploreResult?.()
  }
  const addressed = owns && exploreResult !== undefined && (
    <AddressedExplore {...props} leave={leaveAddress} authority={authority} />
  )
  if (!owns || !actorId || !authority.allowed) return { note: undefined, session: addressed || null, authority }
  const closeConfirmation = () => setSeed(null)
  const openSession = (id: string) => {
    if (!authority.current()) return
    if (exploreResult !== undefined) onCloseExploreResult?.()
    setExplore({ scopeKey, id })
    show(true)
    panel.show(null)
  }
  const room = () => {
    show(false)
    focusBriefInRoom()
  }
  const note = (entry: MissionEntry) => {
    if (entry.actorId !== actorId) return null
    const key = JSON.stringify([scopeKey, entry.id, entry.ledgerRevision])
    return (
      <ExploreNote
        key={key}
        entry={entry}
        scope={scope}
        account={account}
        open={seed === key}
        onConfirm={() => {
          if (authority.current()) setSeed(key)
        }}
        onCancel={closeConfirmation}
        onSession={openSession}
      />
    )
  }
  const session =
    explore?.scopeKey === scopeKey ? (
      <NoteExploreSession
        {...props}
        {...{ account, actorId, scopeKey, sessionId: explore.id, visible, room }}
        authority={authority}
      />
    ) : null
  return { note, session: addressed || session, authority }
}

function NoteExploreSession({
  projectId,
  identity,
  panel,
  call,
  account,
  actorId,
  scopeKey,
  sessionId,
  visible,
  room,
  authority,
}: Props & {
  account: string
  actorId: string
  scopeKey: string
  sessionId: string
  visible: boolean
  room: () => void
  authority: ReturnType<typeof useExploreAuthority>
}) {
  return (
    <ManagedExploreSession
      key={JSON.stringify([scopeKey, sessionId])}
      scope={{ projectId, token: identity.token }}
      account={account}
      actorId={actorId}
      mayKeepFeedback={authority.current}
      sessionId={sessionId}
      visible={visible && !panel.panel}
      contentOrigin={contentOrigin}
      call={call}
      onBack={() => panel.show('brief')}
      onRoom={room}
    />
  )
}
