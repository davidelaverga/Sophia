import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import type { ArtifactVersion } from '@sophia/contracts'
import { useMedia } from '../../app/useMedia.ts'
import { fencedNow } from '../artifacts/report-read.ts'

interface CheckedPreview {
  requestId: string
  artifactId: string
  versionId: string
  label: string
}

interface Navigation {
  returning: CheckedPreview | null
  show: (preview: CheckedPreview) => () => void
}

export const NativePreviewRoom = createContext<Navigation | null>(null)

function useReturnRefused(preview: CheckedPreview | null) {
  const client = useQueryClient()
  const artifactId = preview?.artifactId
  const subscribe = useCallback(
    (changed: () => void) =>
      client.getQueryCache().subscribe(({ query, type }) => {
        if (type !== 'updated' && type !== 'removed') return
        const key: unknown = query.queryKey
        if (Array.isArray(key) && key[0] === 'report-fence' && key[1] === artifactId) changed()
      }),
    [artifactId, client],
  )
  return useSyncExternalStore(subscribe, () => !!artifactId && fencedNow({ client, artifactId }))
}

type PreviewReturn = { preview: CheckedPreview; phase: 'room' | 'reopening' }

/** Opening Brief consumes the Room action. Only the exact selection survives while Brief checks it again. */
function moveReturn(held: PreviewReturn | null, briefOpen: boolean): PreviewReturn | null {
  if (!held) return null
  if (briefOpen) return { ...held, phase: 'reopening' }
  return held.phase === 'reopening' ? null : held
}

function actionOf(held: PreviewReturn | null, narrow: boolean) {
  return {
    returning: held?.phase === 'reopening' ? held.preview : null,
    label: narrow && held?.phase === 'room' ? held.preview.label : undefined,
  }
}

export function useNativePreviewRoom(scope: string | null, briefOpen: boolean) {
  const narrow = useMedia('(max-width: 760px)')
  const [authority, setAuthority] = useState(scope)
  const [wasBriefOpen, setWasBriefOpen] = useState(briefOpen)
  const [shown, setShown] = useState<CheckedPreview | null>(null)
  const [held, hold] = useState<PreviewReturn | null>(null)
  if (authority !== scope) {
    setAuthority(scope)
    setWasBriefOpen(briefOpen)
    setShown(null)
    hold(null)
  } else if (wasBriefOpen !== briefOpen) {
    setWasBriefOpen(briefOpen)
    hold(moveReturn(held, briefOpen))
  }
  const owns = scope !== null && authority === scope
  const refused = useReturnRefused(held?.preview ?? shown)
  const current = owns && !refused ? held : null
  const show = useCallback((preview: CheckedPreview) => {
    setShown(preview)
    hold(null)
    return () => setShown((active) => (active === preview ? null : active))
  }, [])
  const leave = () => {
    const next = narrow && owns && !refused ? shown : null
    hold(next ? { preview: next, phase: 'room' } : null)
    return next !== null
  }
  const { returning, label } = actionOf(current, narrow)
  return { navigation: owns ? { returning, show } : null, label, leave }
}

export function useCheckedPreviewRoom(version: ArtifactVersion, requestId: string, shown: boolean) {
  const show = useContext(NativePreviewRoom)?.show
  const { id, artifactId, versionNumber } = version
  useLayoutEffect(() => {
    if (!shown || !show) return undefined
    const name = versionNumber ? `v${String(versionNumber)}` : `version ${id.slice(0, 8)}`
    return show({ artifactId, requestId, versionId: id, label: `Back to preview · ${name}` })
  }, [artifactId, id, requestId, show, shown, versionNumber])
}
