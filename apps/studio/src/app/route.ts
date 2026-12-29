// The address bar holds where a person is: one of the three places outside a project (home, their personal space,
// their work space) or an open project and view (/p/<project>/<view>), so links can be shared and Back works. Only
// navigation lives here: the lens, drafts and panels are per-viewer (viewer-state.ts).
import { MAP } from './map.ts'
import { NATIVE_RESOURCES } from './native-resources.ts'

/** Project views (architecture 04 §1). Studio is the shared room; the others inspect the same records. */
export const VIEWS = ['studio', 'map', 'conversations', 'goals', 'work', 'knowledge', 'updates', 'resources'] as const
export type View = (typeof VIEWS)[number]

/**
 * Views not served yet outside the vision flag: Conversations (A18, Davide's chapter 2), Updates (A12/A13) and Resources
 * (the resources' API). Under the flag (the demo, the fixtures) they show from their fixture data. Saved conversations
 * (CON-01, A33) are served on their own where the build turns them on (app/vision.ts CONVERSATIONS), and Updates (A34)
 * under the attention flag (app/attention.ts), without its meetings; neither turns on anything else unserved.
 */
const UNSERVED: readonly View[] = ['conversations', 'updates', 'resources']

/**
 * The views a project's nav shows: only the served ones, every one under the vision flag (docs/plans/served-views.md);
 * saved conversations where they are served, Updates under the attention flag, and Resources where the build reads the
 * native resource catalog (app/native-resources.ts, off by default). Its callers pass the first three; the fourth
 * defaults to the build's flag, so the nav, the shell and the address agree without each naming it. The map, a
 * prototype, shows only under its own flag (app/map.ts), never by the vision flag's.
 */
export const viewsShown = (
  vision: boolean,
  conversations: boolean = vision,
  attention = false,
  resources = NATIVE_RESOURCES,
): readonly View[] =>
  VIEWS.filter((v) => {
    if (v === 'map') return MAP
    return (
      vision ||
      !UNSERVED.includes(v) ||
      (v === 'conversations' && conversations) ||
      (v === 'updates' && attention) ||
      (v === 'resources' && resources)
    )
  })

/** The view an address opens: itself when shown, else the project's Studio, never a «Coming» page. */
export const shownView = (
  view: View,
  vision: boolean,
  conversations: boolean = vision,
  attention = false,
  resources = NATIVE_RESOURCES,
): View => (viewsShown(vision, conversations, attention, resources).includes(view) ? view : 'studio')

/** Outside a project: the two doors (home), the personal space and the work space (A10, direction C). */
export const PLACES = ['home', 'personal', 'work'] as const
export type Place = (typeof PLACES)[number]

/**
 * What of all of a person's projects is seen together (docs/plans/navigation.md), by the section of one that shows the same; and how each is called in an
 * address. Where there is no room to show it in (app/map.ts) there is only the list of them.
 */
export const ALL_VIEWS = ['work', 'knowledge', 'updates'] as const
export type AllView = (typeof ALL_VIEWS)[number]
const ALL_IN: Readonly<Record<AllView, string>> = { work: 'tasks', knowledge: 'knowledge', updates: 'updates' }
/** The section of all of them that shows what this one of a project does; none for one that is a project's own. */
export const allOf = (view: View): AllView | null => ALL_VIEWS.find((v) => v === view) ?? null

export interface Route {
  projectId: string | null
  view: View
  /** Where the person is outside a project; a project lives in Work. */
  place: Place
  /** Of all of their projects, what is seen together; absent for the list of them. */
  all?: AllView
  buildReview?: BuildReviewAddress | null
  /** Null is an incomplete Explore address inside a known project. */
  exploreResult?: ExploreResultAddress | null | undefined
}

export interface ExploreResultAddress {
  projectId: string
  sessionId: string
  versionId: string
}

export interface BuildReviewAddress {
  projectId: string
  sessionId: string
  approvalId: string
  returnId: string
  transferId?: string
  conversationId?: string
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const BUILD_REVIEW = new RegExp(
  `^/build-review/(${UUID})/(${UUID})/(${UUID})/(${UUID})(?:/transfers/(${UUID})(?:/work/(${UUID}))?)?/?$`,
  'i',
)
const EXPLORE_RESULT_PREFIX = new RegExp(`^/p/(${UUID})/studio/explore(?:/|$)`, 'iu')
const EXPLORE_RESULT = new RegExp(`^/p/(${UUID})/studio/explore/(${UUID})/versions/(${UUID})/?$`, 'iu')
const PROJECT_VIEW = new RegExp(`^/p/(${UUID})(?:/([a-z]+))?/?$`, 'i')
/** Links shared before S1-04 (/projects/<id>) keep working. */
const LEGACY_PROJECT = new RegExp(`^/projects/(${UUID})/?$`, 'i')
const PLACE_PATH = /^\/(personal|work)\/?$/
const ALL_PATH = /^\/work\/([a-z]+)\/?$/
/** What of all projects an address names. */
export const allAt = (pathname: string): AllView | undefined =>
  ALL_VIEWS.find((v) => ALL_IN[v] === ALL_PATH.exec(pathname)?.[1])

const isView = (value: string | undefined): value is View => VIEWS.some((v) => v === value)
const isPlace = (value: string | undefined): value is Place => PLACES.some((p) => p === value)

export const HOME: Route = { projectId: null, view: 'studio', place: 'home' }

/** Invitation links open `/join#<token>`: outside any project, and never rewritten by the router. */
export const JOIN_PATH = '/join'
export const isJoinPath = (pathname: string) => pathname.replace(/\/+$/, '') === JOIN_PATH

/**
 * An invitation's page takes the visit (it handles sign-in on its own), except while a sign-in link waits for the
 * person to accept the session it carries: that question comes first, or the session would wait unused while the
 * page asks them to sign in again.
 */
export const opensJoinPage = (pathname: string, authStatus: string): boolean =>
  isJoinPath(pathname) && authStatus !== 'link_offer'

const project = (projectId: string, view: View): Route => ({ projectId: projectId.toLowerCase(), view, place: 'work' })

export const isBuildReviewPath = (pathname: string) => /^\/build-review(?:\/|$)/iu.test(pathname)

function buildReviewAt(pathname: string): BuildReviewAddress | null {
  const [, projectId, sessionId, approvalId, returnId, transferId, conversationId] =
    BUILD_REVIEW.exec(pathname.toLowerCase()) ?? []
  return projectId && sessionId && approvalId && returnId
    ? {
        projectId,
        sessionId,
        approvalId,
        returnId,
        ...(transferId && { transferId }),
        ...(conversationId && { conversationId }),
      }
    : null
}

function exploreResultAt(pathname: string): Route | null {
  const normalized = pathname.toLowerCase()
  const [, projectId] = EXPLORE_RESULT_PREFIX.exec(normalized) ?? []
  if (!projectId) return null
  const [, , sessionId, versionId] = EXPLORE_RESULT.exec(normalized) ?? []
  return {
    ...project(projectId, 'studio'),
    exploreResult: sessionId && versionId ? { projectId, sessionId, versionId } : null,
  }
}

/** Unknown paths and views fall back to the nearest valid route rather than a blank page. */
export function parseRoute(pathname: string): Route {
  if (isBuildReviewPath(pathname)) return { ...HOME, buildReview: buildReviewAt(pathname) }
  const explore = exploreResultAt(pathname)
  if (explore) return explore
  const current = PROJECT_VIEW.exec(pathname)
  if (current?.[1]) return project(current[1], isView(current[2]) ? current[2] : 'studio')
  const legacy = LEGACY_PROJECT.exec(pathname)
  if (legacy?.[1]) return project(legacy[1], 'studio')
  const place = PLACE_PATH.exec(pathname)?.[1]
  if (isPlace(place)) return { ...HOME, place }
  const all = allAt(pathname)
  return all ? { ...HOME, place: 'work', ...(MAP && { all }) } : HOME
}

/**
 * Whether an address is this project's to edit: its path names the project, or names none (a fixture page, which has no
 * project in its path). Another project's address is left alone (Codex on #242: a shell leaving the address must not
 * strip the lens of the project Back or Forward went to).
 */
export function pathIsFor(pathname: string, projectId: string): boolean {
  const route = parseRoute(pathname)
  return route.buildReview === undefined && (route.projectId === null || route.projectId === projectId.toLowerCase())
}

export function buildReviewPath({
  projectId,
  sessionId,
  approvalId,
  returnId,
  transferId,
  conversationId,
}: BuildReviewAddress): string {
  const review = `/build-review/${projectId}/${sessionId}/${approvalId}/${returnId}`
  if (!transferId) return review
  const transfer = `${review}/transfers/${transferId}`
  return conversationId ? `${transfer}/work/${conversationId}` : transfer
}

const explorePath = (projectId: string) => `/p/${projectId}/studio/explore`

export const exploreResultPath = ({ projectId, sessionId, versionId }: ExploreResultAddress): string =>
  `${explorePath(projectId)}/${sessionId}/versions/${versionId}`

export function routePath({
  projectId,
  view,
  place,
  all,
  buildReview,
  exploreResult,
}: {
  projectId: string | null
  view: View
  place?: Place
  all?: AllView | undefined
  buildReview?: BuildReviewAddress | null
  exploreResult?: ExploreResultAddress | null | undefined
}): string {
  if (buildReview !== undefined) return buildReview === null ? '/build-review' : buildReviewPath(buildReview)
  if (projectId && view === 'studio' && exploreResult !== undefined)
    return exploreResult?.projectId === projectId ? exploreResultPath(exploreResult) : explorePath(projectId)
  if (projectId) return `/p/${projectId}/${view}`
  return placePath(place, all)
}

function placePath(place: Place = 'home', all?: AllView): string {
  if (place === 'work' && all) return `/work/${ALL_IN[all]}`
  return place === 'home' ? '/' : `/${place}`
}

/**
 * "Join the room" asks to join on that opening of the project only. Once the person is anywhere else (home, Back,
 * another project) before the room could join, the request is dropped: a later visit never joins on its own.
 */
export const joinStands = (joining: string | null, onScreen: string | null): string | null =>
  joining !== null && joining === onScreen ? joining : null

/** Said on the window after the app moves the address itself (`useProjectRoute.go`): what mirrors it writes again. */
export const ADDRESS_MOVED = 'sophia:address-moved'
