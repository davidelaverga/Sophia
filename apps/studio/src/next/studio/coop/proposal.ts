// A pin Sophia proposes aloud (VP-08 candidate; SIMULATED, from the recording). It is a proposal about one element of
// the exact render that was on screen when she spoke: nothing is pinned until the person confirms, a dismissal leaves
// nothing, and it can be confirmed only while that same render is the one on screen. Pure.

export interface Proposal {
  readonly elementId: string
  readonly words: string
  readonly versionId: string
  readonly outputChecksum: string
}

interface Viewed {
  readonly id: string
  readonly entrySha256: string
}

export const proposed = (beat: { elementId: string; words: string }, viewed: Viewed): Proposal => ({
  elementId: beat.elementId,
  words: beat.words,
  versionId: viewed.id,
  outputChecksum: viewed.entrySha256,
})

/** Why it cannot be confirmed now: another render is on screen, or this render's map does not have its element. */
export type Held = 'elsewhere' | 'no-element'

/** Whether it can be confirmed now (null), or why not: only on the render it was made about, to an element it has. */
export function heldBy(p: Proposal, viewed: Viewed, elementIds: readonly string[]): Held | null {
  if (p.versionId !== viewed.id || p.outputChecksum !== viewed.entrySha256) return 'elsewhere'
  return elementIds.includes(p.elementId) ? null : 'no-element'
}
