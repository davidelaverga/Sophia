import type { SourcedExplorePair } from '@sophia/contracts'
import type { ExploreReviewAction, ExploreSession, ExploreVersion } from '../../api/managed-explore.ts'

/** Match the current signed workspace read before using a separately fetched pair. */
export function matchesSourcedSession(
  pair: SourcedExplorePair,
  session: Pick<ExploreSession, 'id' | 'revision' | 'selectedDirectionId' | 'directions'>,
): boolean {
  return (
    pair.sessionId === session.id &&
    pair.sessionRevision === session.revision &&
    pair.selectedDirectionId === session.selectedDirectionId &&
    pair.directions.every(({ id, revision }) =>
      session.directions.some((direction) => direction.id === id && direction.revision === revision),
    )
  )
}

/** A card can open only the preview subject certified for that direction by the sourced read. */
export function sourcedVersions(pair: SourcedExplorePair, versions: readonly ExploreVersion[]): ExploreVersion[] {
  return pair.directions.flatMap(({ id, preview }) => {
    if (!preview) return []
    const exact = versions.find(
      (version) =>
        version.directionId === id &&
        version.id === preview.versionId &&
        version.number === preview.number &&
        version.parentVersionId === preview.parentVersionId &&
        version.entrySha256 === preview.entrySha256 &&
        version.manifestSha256 === preview.manifestSha256,
    )
    return exact ? [exact] : []
  })
}

export function sourcedSelection(
  pair: SourcedExplorePair,
  directionId: string,
): Extract<ExploreReviewAction, { type: 'select' }> | null {
  const direction = pair.directions.find(({ id }) => id === directionId)
  if (!direction || pair.selectedDirectionId === direction.id) return null
  return {
    type: 'select',
    body: {
      directionId: direction.id,
      expectedDirectionRevision: direction.revision,
      expectedSessionRevision: pair.sessionRevision,
    },
  }
}
