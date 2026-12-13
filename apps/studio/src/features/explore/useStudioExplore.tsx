import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Membership, MissionEntry } from '@sophia/contracts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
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
  panel: RoomPanel
  call: ReactNode
}

function useExploreAuthority(projectId: string, viewer: string, actorId: string | undefined) {
  const client = useQueryClient()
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
      !!actorId &&
      membership?.data?.actorId === actorId &&
      canInvite(membership.data) &&
      !projectDraftsFenced(client, projectId, viewer) &&
      !projectDraftReadRefused('membership', membership) &&
      !projectDraftReadRefused('snapshot', client.getQueryState(snapshotKey(projectId, viewer)))
    )
  }
  return { allowed: useSyncExternalStore(subscribe, current), current }
}

/** The room stays mounted while the founder moves from the saved note into a personal workspace. */
export function useStudioExplore({ projectId, identity, owns, membership, panel, call }: Props) {
  const account = accountOf(identity)
  const scope = { projectId, token: identity.token }
  const actorId = membership?.actorId
  const authority = useExploreAuthority(projectId, identity.name, actorId)
  const scopeKey = JSON.stringify([account, projectId, actorId])
  const [seed, setSeed] = useState<string | null>(null)
  const [explore, setExplore] = useState<{ scopeKey: string; id: string } | null>(null)
  const [visible, show] = useState(false)
  if (!enabled || !owns || !actorId || !authority.allowed) return { note: undefined, session: null }
  const closeConfirmation = () => setSeed(null)
  const openSession = (id: string) => {
    if (!authority.current()) return
    setExplore({ scopeKey, id })
    show(true)
    panel.show(null)
  }
  const room = () => {
    show(false)
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>('.studio .panel-toggles [data-panel="brief"]')?.focus(),
    )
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
      <ManagedExploreSession
        key={JSON.stringify([scopeKey, explore.id])}
        scope={scope}
        account={account}
        actorId={actorId}
        mayKeepFeedback={authority.current}
        sessionId={explore.id}
        visible={visible && !panel.panel}
        contentOrigin={contentOrigin}
        call={call}
        onBack={() => panel.show('brief')}
        onRoom={room}
      />
    ) : null
  return { note, session }
}
