// What the project says changed since this person last looked (A34, updates/UpdatesView.tsx), for Updates on the canvas:
// what of it is a piece comes forward with what this device saw change, and the rest is said under that, in words.
// Where it isn't served or can't be read, what this device saw is all there is, and its full view says why.
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getSince, type Since } from '../../api/vision.ts'
import { ATTENTION } from '../../app/attention.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { VISION } from '../../app/vision.ts'
import { piecesOf, type Island } from './map-model.ts'

/** Something that changed and is no piece: in words, and whose they are. */
export interface Line {
  key: string
  text: string
  by: string | null
}

export interface Told {
  /** What is said of each piece, by its key. */
  changed: ReadonlyMap<string, string>
  /** What of it is no piece of the project. */
  lines: readonly Line[]
  /** Up to where it is seen, once it is marked so; null where the project's own record isn't read. */
  sequence: string | null
  /** Whether that is all of it: it is on its way, it was read, or it couldn't be. */
  read: 'coming' | 'here' | 'failed'
}

const NOTHING = { changed: new Map<string, string>(), lines: [], sequence: null }

/** Which pieces a digest is about. Pure. */
export function toldOn(digest: Since, islands: readonly Island[]): Omit<Told, 'read'> {
  const pieces = islands.flatMap(piecesOf)
  const changed = new Map<string, string>()
  const lines: Line[] = []
  for (const { artifactId, artifactVersionId, versionNumber, title } of digest.made) {
    const piece = pieces.find((p) => p.kind === 'report' && p.artifactId === artifactId)
    if (piece) changed.set(piece.key, versionNumber > 1 ? 'New version' : 'New report')
    else lines.push({ key: artifactVersionId, text: title, by: null })
  }
  for (const { decisionId, statement } of digest.decided) {
    const piece = pieces.find((p) => p.kind === 'task' && p.decisionId === decisionId)
    if (piece) changed.set(piece.key, 'Decided')
    else lines.push({ key: decisionId, text: statement, by: null })
  }
  const nameOf = (id: string) => digest.names[id] ?? null
  for (const { entryId, text, authoredBy, actorId } of digest.noted)
    lines.push({ key: entryId, text, by: authoredBy === 'sophia' ? 'Sophia' : nameOf(actorId) })
  for (const { proposalId, statement } of digest.open) lines.push({ key: proposalId, text: statement, by: 'proposed' })
  return { changed, lines, sequence: digest.toSequence }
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
  const serves = VISION || ATTENTION
  const { data, isError } = useQuery({
    // Under Updates' own key, so a Mark as seen there reads this again too.
    queryKey: ['vision', 'since', projectId, 'map', cursor],
    queryFn: ({ signal }) => getSince(identity.token, projectId, signal),
    enabled: shows && serves,
    retry: false,
  })
  // Where it isn't served there is nothing to wait for.
  const read = data || !serves ? 'here' : isError ? 'failed' : 'coming'
  return useMemo(() => ({ ...(data ? toldOn(data, islands) : NOTHING), read }), [data, islands, read])
}
