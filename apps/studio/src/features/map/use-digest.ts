// What the project says changed since this person last looked (A34, updates/UpdatesView.tsx), for Updates on the canvas:
// what of it is a piece comes forward with what this device saw change, and the rest is counted, for the list has it.
// Where it isn't served or can't be read, what this device saw is all there is, and the list says why.
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getSince, type Since } from '../../api/vision.ts'
import { ATTENTION } from '../../app/attention.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { VISION } from '../../app/vision.ts'
import { piecesOf, type Island } from './map-model.ts'

export interface Told {
  /** What is said of each piece, by its key. */
  changed: ReadonlyMap<string, string>
  /** How many of its lines are no piece of the project. */
  more: number
}

const NOTHING: Told = { changed: new Map(), more: 0 }

/** Which pieces a digest is about. Pure. */
export function toldOn(digest: Since, islands: readonly Island[]): Told {
  const pieces = islands.flatMap(piecesOf)
  const changed = new Map<string, string>()
  let more = digest.noted.length + digest.open.length
  for (const { artifactId, versionNumber } of digest.made) {
    const piece = pieces.find((p) => p.kind === 'report' && p.artifactId === artifactId)
    if (piece) changed.set(piece.key, versionNumber > 1 ? 'New version' : 'New report')
    else more += 1
  }
  for (const { decisionId } of digest.decided) {
    const piece = pieces.find((p) => p.kind === 'task' && p.decisionId === decisionId)
    if (piece) changed.set(piece.key, 'Decided')
    else more += 1
  }
  return { changed, more }
}

interface Asked {
  projectId: string
  identity: Identity
  cursor: string
  islands: readonly Island[]
  /** Whether the section that shows it is open. */
  shows: boolean
}

export function useDigest({ projectId, identity, cursor, islands, shows }: Asked): Told {
  const { data } = useQuery({
    // Under Updates' own key, so a Mark as seen there reads this again too.
    queryKey: ['vision', 'since', projectId, 'map', cursor],
    queryFn: ({ signal }) => getSince(identity.token, projectId, signal),
    enabled: shows && (VISION || ATTENTION),
    retry: false,
  })
  return useMemo(() => (data ? toldOn(data, islands) : NOTHING), [data, islands])
}
