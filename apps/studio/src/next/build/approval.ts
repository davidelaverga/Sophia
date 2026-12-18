// Approving an exact version (VP-09). The approval names one render: a version and its checksums, taken when the
// approval view opens. It can be given only while that same render is the one drawn in the frame; anything else on
// screen holds it, in words. Pure.

export interface Named {
  readonly id: string
  /** «B2». */
  readonly label: string
  /** The checksum of the rendered output: what the frame shows. */
  readonly entrySha256: string
  readonly manifestSha256: string
  readonly acceptanceCriteria: readonly string[]
}

interface Version {
  readonly id: string
  readonly number: number
  readonly entrySha256: string
  readonly manifestSha256: string
  readonly acceptanceCriteria: readonly string[]
}

export const nameOf = (version: Version): Named => ({
  id: version.id,
  label: `B${String(version.number)}`,
  entrySha256: version.entrySha256,
  manifestSha256: version.manifestSha256,
  acceptanceCriteria: version.acceptanceCriteria,
})

export interface OnScreen {
  readonly id: string
  readonly label: string
  readonly entrySha256: string
  /** The frame is drawing it now: its pass was given and has not run out. */
  readonly drawn: boolean
}

const short = (sha: string): string => sha.slice(0, 12)

/** Why the named version cannot be approved now, or null when the frame shows exactly it. */
export function heldFrom(named: Named, screen: OnScreen): string | null {
  if (screen.id !== named.id) {
    return `The frame is showing ${screen.label}, not ${named.label}. Show ${named.label} again to approve it.`
  }
  if (screen.entrySha256 !== named.entrySha256) {
    return `${named.label} on screen now has checksum ${short(screen.entrySha256)}, not the ${short(named.entrySha256)} named here. Close this and open it again for what you see.`
  }
  return screen.drawn ? null : `${named.label} is not drawn in the frame now, so it cannot be approved.`
}

/** What the approval asks to be recorded: this version, these checksums, at this state of the design session. */
export const approvalBody = (named: Named, sessionRevision: number) => ({
  prototypeVersionId: named.id,
  expectedManifestDigest: named.manifestSha256,
  expectedSessionRevision: sessionRevision,
  acceptanceCriteria: [...named.acceptanceCriteria],
})

interface Receipt {
  readonly versionId: string
  readonly manifestSha256: string
}

/** Whether the receipt records the version that was named, and nothing else. */
export const recordsNamed = (receipt: Receipt, named: Named): boolean =>
  receipt.versionId === named.id && receipt.manifestSha256 === named.manifestSha256

export const AUDIENCE = 'Everyone in this project can see that you approved it, and which version.'
export const APPROVE_SCOPE =
  'Approving records this exact version by its checksum. A later version is not approved by it.'
export const APPROVE_UNKNOWN = (label: string): string =>
  `No reply yet, so ${label} may already be approved. Try again: the same approval is sent, never a second one.`
/** `changed`: the reply said the design moved on (a conflict). Any other refusal is said without a cause. */
export const approveRefused = (changed: boolean): string =>
  changed
    ? 'The approval was not recorded: the design changed meanwhile. Read it again and look.'
    : 'The approval was not recorded. Nothing was changed.'
export const APPROVE_MISMATCH =
  'The reply names another version than the one approved here, so nothing is shown as approved.'
