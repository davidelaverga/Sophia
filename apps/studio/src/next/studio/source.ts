// What the Studio loop reads and writes (VP-08), through the Studio's own clients (binding map, «Studio loop»): the
// design session and its versions, a preview permit for one exact version, and a comment's words saved against that
// version and its checksums. Two things here are not served by any API yet and are SIMULATED where a recording answers
// (docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md): the element map of a render, and a new version asked for from
// pinned comments. Where nothing answers, the loop says so in words; it never pretends.
import { API_BASE } from '../../api/base.ts'
import { ApiError, callApi } from '../../api/client.ts'
import {
  getExploreSession,
  mintExplorePreview,
  saveExploreFeedback,
  type ExploreApproval,
  type ExploreVersion,
} from '../../api/managed-explore.ts'
import { parsePreviewUrl, previewAddress, type PreviewPermit } from '../../features/explore/preview-address.ts'
import { readElements, type ElementBox } from './elements.ts'
import type { Pin } from './pins.ts'

export interface LoopScope {
  projectId: string
  sessionId: string
  token: string
  /** The member writing: a comment is saved as theirs. Empty until the membership is known. */
  actorId: string
}

export interface Loop {
  /** The brief the design answers, in its own words. */
  brief: string
  versions: readonly ExploreVersion[]
  approvals: readonly ExploreApproval[]
  /** The design session's revision: an approval is asked for against it (VP-09). */
  revision: number
}

/** The key the loop's read is kept under: whoever asks for a version reads again under it. */
export const loopKey = (scope: Pick<LoopScope, 'projectId' | 'sessionId'>) =>
  ['next-studio-loop', scope.projectId, scope.sessionId] as const

const esc = encodeURIComponent
const versionPath = ({ projectId, sessionId }: LoopScope, versionId: string) =>
  `/api/v1/projects/${esc(projectId)}/explore/sessions/${esc(sessionId)}/versions/${esc(versionId)}` as const

export async function readLoop(scope: LoopScope, signal: AbortSignal): Promise<Loop> {
  const session = await getExploreSession(scope, scope.sessionId, signal)
  const brief = 'seed' in session ? session.seed.text : ''
  return { brief, versions: session.versions, approvals: session.approvals, revision: session.revision }
}

const contentOrigin = (import.meta as { env?: Partial<ImportMetaEnv> }).env?.VITE_SOPHIA_PREVIEW_ORIGIN ?? ''

export interface Showing {
  /** The one address the frame may load: the permit's, for exactly this version's checksums, on the content origin. */
  url: URL
  /** The view a comment is saved against, where the API gave one: without it feedback is not served for this version. */
  viewId: string | null
  /** When the permit runs out, in epoch milliseconds. */
  expiresAt: number
}

/** The permit's address, or null: a permit for other checksums, another origin or an expired one is never framed. */
export function shownAt(permit: PreviewPermit, version: ExploreVersion, studioOrigin: string): Showing | null {
  const apiOrigin = parsePreviewUrl(API_BASE || '/', studioOrigin)?.origin ?? ''
  const url = previewAddress(permit, version, { contentOrigin, studioOrigin, apiOrigin })
  const expiresAt = Date.parse(permit.expiresAt)
  if (!url || expiresAt <= Date.now()) return null
  return { url, viewId: permit.viewId ?? null, expiresAt }
}

export async function readShowing(scope: LoopScope, version: ExploreVersion, signal: AbortSignal) {
  const permit = await mintExplorePreview(scope, scope.sessionId, version, signal)
  return shownAt(permit, version, window.location.origin)
}

const notServed = (error: unknown) => error instanceof ApiError && (error.status === 404 || error.status === 405)

/** SIMULATED. The element map of one render; none where no map is served (every deployment today). */
export async function readElementMap(
  scope: LoopScope,
  version: ExploreVersion,
  signal: AbortSignal,
): Promise<ElementBox[]> {
  const path = `${versionPath(scope, version.id)}/elements?entrySha256=${esc(version.entrySha256)}` as const
  try {
    return await callApi(path, { method: 'GET', token: scope.token, signal }, readElements)
  } catch (error: unknown) {
    if (notServed(error)) return []
    throw error
  }
}

/** A comment's words, saved through the Studio's feedback client against the version, its checksums and the view. */
export const saveWords = (scope: LoopScope, version: ExploreVersion, viewId: string, key: string, text: string) =>
  saveExploreFeedback(
    { ...scope, versionId: version.id, manifestSha256: version.manifestSha256, entrySha256: version.entrySha256 },
    key,
    {
      target: { scope: 'version', viewId, manifestSha256: version.manifestSha256, entrySha256: version.entrySha256 },
      text,
    },
  )

export type Asked = { kind: 'replayed'; versionId: string } | { kind: 'unavailable' }

const readAsked = (value: unknown): Asked => {
  const id: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, 'versionId') : null
  if (typeof id !== 'string' || id === '') throw new ApiError(0, 'invalid_response', 'Not a version', 'never')
  return { kind: 'replayed', versionId: id }
}

/**
 * SIMULATED. A new version asked for from the pinned comments of one version. No served route takes a set of pinned
 * comments (the revision route takes one saved feedback and a paid grant), so everywhere today the answer is
 * `unavailable`; only a recording answers with a version, and the page calls that a replay.
 */
export async function askNewVersion(scope: LoopScope, version: ExploreVersion, pins: readonly Pin[], key: string) {
  const body = {
    entrySha256: version.entrySha256,
    manifestSha256: version.manifestSha256,
    comments: pins.map((pin) => ({ elementId: pin.elementId, text: pin.words })),
  }
  try {
    return await callApi(
      `${versionPath(scope, version.id)}/pinned-revisions`,
      { token: scope.token, key, body },
      readAsked,
    )
  } catch (error: unknown) {
    if (notServed(error)) return { kind: 'unavailable' } as const
    throw error
  }
}
