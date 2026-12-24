// One version in its frame (VP-08). The frame is isolated: its address is the permit's own, for exactly this version's
// checksums, on the content origin (preview-address.ts), and the frame is sandboxed with nothing allowed, so nothing in
// it runs, reads the Studio or calls it. Whatever the host draws about the version (pins, the element picker) is drawn
// ABOVE the frame, as `children`, and nothing is sent into it.
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import type { ExploreVersion } from '../../api/managed-explore.ts'
import { readShowing, type LoopScope, type Showing } from './source.ts'
import { PAGE, useFit } from './use-fit.ts'
import { labelOf, shortSum } from './versions.ts'
import { NOT_SHOWN, VIEW_EXPIRED } from './words.ts'

export const showingKey = (scope: LoopScope, version: ExploreVersion) =>
  ['next-studio-showing', scope.projectId, scope.sessionId, version.id, version.entrySha256] as const

/**
 * The permit for one version: asked once per look, never kept past the page, and never asked again behind the person's
 * back (a window's focus, the network's return): a new permit is a write, a new address and a frame that loads again.
 */
export function useShowing(scope: LoopScope, version: ExploreVersion) {
  return useQuery<Showing | null>({
    queryKey: showingKey(scope, version),
    queryFn: ({ signal }) => readShowing(scope, version, signal),
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
  })
}

/** Whether the permit has run out, said the moment it does: the frame's address answers nothing from then on. */
export function useRunOut(expiresAt: number | undefined): boolean {
  const [out, setOut] = useState<number | null>(null)
  useEffect(() => {
    const timer =
      expiresAt === undefined ? null : window.setTimeout(() => setOut(expiresAt), Math.max(0, expiresAt - Date.now()))
    return () => {
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [expiresAt])
  return expiresAt !== undefined && out === expiresAt
}

function RunOut({ label, onAgain }: { label: string; onAgain: () => void }) {
  return (
    <p className="vt-view-note" role="status" data-run-out>
      {VIEW_EXPIRED(label)}{' '}
      <button type="button" className="vn-pill" onClick={onAgain}>
        Show {label} again
      </button>
    </p>
  )
}

interface Props {
  scope: LoopScope
  version: ExploreVersion
  /** What it is beside the other, in words: «Viewing» or «Compared». */
  role: string
  children?: ReactNode
}

export function VersionFrame({ scope, version, role, children }: Props) {
  const showing = useShowing(scope, version)
  const box = useFit<HTMLDivElement>()
  const label = labelOf(version)
  const runOut = useRunOut(showing.data?.expiresAt)
  const shown = showing.data && !runOut ? showing.data : null
  return (
    <figure className="vt-frame" data-version={label} data-checksum={version.entrySha256}>
      <figcaption className="vt-frame-name">
        <span className="vt-frame-role">{role}</span>
        <strong>{label}</strong>
        <span className="vt-sum" title={version.entrySha256}>
          checksum {shortSum(version.entrySha256)}
        </span>
      </figcaption>
      <div className="vt-view" ref={box}>
        {runOut ? (
          <RunOut label={label} onAgain={() => void showing.refetch()} />
        ) : shown ? (
          <iframe
            className="vt-page"
            src={shown.url.href}
            title={`Preview of ${label}`}
            width={PAGE.width}
            height={PAGE.height}
            sandbox=""
            referrerPolicy="no-referrer"
            loading="eager"
            tabIndex={-1}
          />
        ) : (
          <p className="vt-view-note" role={showing.isPending ? undefined : 'status'}>
            {showing.isPending ? `Opening ${label}…` : NOT_SHOWN}
          </p>
        )}
        {shown && children}
      </div>
    </figure>
  )
}
