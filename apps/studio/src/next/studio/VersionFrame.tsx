// One version in its frame (VP-08). The frame is isolated: its address is the permit's own, for exactly this version's
// checksums, on the content origin (preview-address.ts), and the frame is sandboxed with nothing allowed, so nothing in
// it runs, reads the Studio or calls it. Whatever the host draws about the version (pins, the element picker) is drawn
// ABOVE the frame, as `children`, and nothing is sent into it.
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { ExploreVersion } from '../../api/managed-explore.ts'
import { readShowing, type LoopScope, type Showing } from './source.ts'
import { PAGE, useFit } from './use-fit.ts'
import { labelOf, shortSum } from './versions.ts'
import { NOT_SHOWN } from './words.ts'

export const showingKey = (scope: LoopScope, version: ExploreVersion) =>
  ['next-studio-showing', scope.projectId, scope.sessionId, version.id, version.entrySha256] as const

/** The permit for one version: asked once per look, never kept past the page. */
export function useShowing(scope: LoopScope, version: ExploreVersion) {
  return useQuery<Showing | null>({
    queryKey: showingKey(scope, version),
    queryFn: ({ signal }) => readShowing(scope, version, signal),
    retry: false,
    staleTime: 60_000,
    gcTime: 0,
  })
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
        {showing.data ? (
          <iframe
            className="vt-page"
            src={showing.data.url.href}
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
        {showing.data && children}
      </div>
    </figure>
  )
}
