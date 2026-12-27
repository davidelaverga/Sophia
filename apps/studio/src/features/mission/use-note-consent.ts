// Whether Sophia keeps notes from this person's turns: where it stands, and their own choice (A08). Asked for in the chat
// (ContinuityChoice.tsx) and, on the pilot, before she hears them (voice/HearMe.tsx).
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getMission, setNoteConsent } from '../../api/mission.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { missionKey } from './mission-view.ts'

interface Asked {
  projectId: string
  identity: Identity
  cursor: string | undefined
  /** False where nothing of the brief is to be read. */
  on?: boolean
}

export function useNoteConsent({ projectId, identity, cursor, on = true }: Asked) {
  const cache = useQueryClient()
  const mission = useQuery({
    queryKey: [...missionKey(projectId), identity.name, cursor],
    queryFn: () => getMission(identity.token, projectId),
    // The project moves while they read it: what is said of its notes stays until it is read again.
    placeholderData: (was, query) =>
      query?.queryKey[1] === projectId && query.queryKey[2] === identity.name ? was : undefined,
    enabled: on,
  })
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  /** Whether it was recorded. */
  const choose = async (consent: 'accepted' | 'declined'): Promise<boolean> => {
    if (busy) return false
    setBusy(true)
    setFailed(false)
    try {
      await setNoteConsent(identity.token, projectId, consent)
      return true
    } catch {
      setFailed(true)
      return false
    } finally {
      await cache.invalidateQueries({ queryKey: missionKey(projectId) })
      setBusy(false)
    }
  }
  return { mission, busy, failed, choose }
}
