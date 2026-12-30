// The versions of the Studio loop (VP-08), in the words the version bar says. The version on screen is always named,
// and so is the approved one; «latest» is never a target, so the version on screen is held by its id and a version
// that arrives later changes neither it nor the approved one. Pure.

export interface StudioVersion {
  readonly id: string
  readonly number: number
  readonly parentVersionId: string | null
  /** The checksum of the rendered output: what the frame shows. */
  readonly entrySha256: string
  readonly manifestSha256: string
  readonly changeSummary: string
}

export interface Approval {
  readonly versionId: string
  readonly approvedAt: string
}

/** B1, B2, B3: the name a version is called by everywhere. */
export const labelOf = (version: Pick<StudioVersion, 'number'>): string => `B${String(version.number)}`

export const byNumber = <V extends StudioVersion>(versions: readonly V[]): V[] =>
  versions.toSorted((a, b) => a.number - b.number)

/** The approved version: the one the most recent approval names, if it is among these. */
export function approvedOf<V extends StudioVersion>(versions: readonly V[], approvals: readonly Approval[]): V | null {
  const last = approvals.toSorted((a, b) => Date.parse(a.approvedAt) - Date.parse(b.approvedAt)).at(-1)
  return versions.find((v) => v.id === last?.versionId) ?? null
}

/**
 * The version on screen. The one already held stays while it exists, whatever arrives. With none held (the first look,
 * or the held one gone) it is the approved one, else the newest there is now: a choice made once, by id.
 */
export function viewedOf<V extends StudioVersion>(
  versions: readonly V[],
  held: string | null,
  approved: V | null,
): V | null {
  return versions.find((v) => v.id === held) ?? approved ?? byNumber(versions).at(-1) ?? null
}

export const viewedLine = (viewed: StudioVersion, approved: StudioVersion | null): string =>
  `You are viewing ${labelOf(viewed)} · approved: ${approved ? labelOf(approved) : 'none'}`

/** A checksum short enough to read aloud and compare: its first twelve characters. */
export const shortSum = (sha: string): string => sha.slice(0, 12)

/** The versions another can be compared with: every other one, oldest first. */
export const comparable = <V extends StudioVersion>(versions: readonly V[], viewed: StudioVersion): V[] =>
  byNumber(versions).filter((v) => v.id !== viewed.id)

/** The one compared with what is on screen: the one chosen while it is still another version, else none. */
export const comparedOf = <V extends StudioVersion>(
  versions: readonly V[],
  viewed: StudioVersion,
  chosen: string | null,
): V | null => comparable(versions, viewed).find((v) => v.id === chosen) ?? null

/**
 * The id to hold after a look: always one that is there. The first look, or a held version gone, holds what is on
 * screen; a held version that is there stays held, whatever has arrived since.
 */
export const heldAfter = (versions: readonly StudioVersion[], held: string | null, viewed: StudioVersion): string =>
  held !== null && versions.some((v) => v.id === held) ? held : viewed.id

/** The name the next version would have: one past the newest here. */
export const nextLabel = (versions: readonly Pick<StudioVersion, 'number'>[]): string =>
  `B${String(Math.max(0, ...versions.map((v) => v.number)) + 1)}`
