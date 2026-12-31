// Typed calls to the Sophia API (packages/contracts). The browser talks only to this API.
// No hidden retries: an ambiguous admission surfaces as outcome_unknown and the caller decides to
// retry with the SAME Idempotency-Key. The one exception is a token the API refused (401): it is
// renewed once and the request sent again (renew.ts), since the API did nothing with it.
import type {
  Error as ApiErrorBody,
  ExchangeReceipt,
  FloorRequest,
  GoalCommand,
  ProjectCreated,
  ProjectArchived,
  ProjectRenamed,
  ProjectLeft,
  DiscussionPage,
  GoalTargetList,
  GoalTargetRequest,
  GoalTargetSet,
  ProjectMembers,
  MemberRoleSet,
  ActivityPage,
  MemberRemoved,
  Receipt,
  RoomToken,
  RoomTokenRequest,
  Snapshot,
} from '@sophia/contracts'
import {
  asErrorBody,
  parseExchangeReceipt,
  parseProjectCreated,
  parseProjectRenamed,
  parseProjectArchived,
  parseProjectLeft,
  parseDiscussionPage,
  parseGoalTargetList,
  parseGoalTargetSet,
  parseProjectMembers,
  parseMemberRoleSet,
  parseActivityPage,
  parseMemberRemoved,
  parseReceipt,
  parseRoomToken,
  parseSnapshot,
} from '@sophia/contracts/validate'
import { MENTIONS } from '../app/mentions.ts'
import { MESSAGE_ACTS } from '../app/message-acts.ts'
import { apiUrl } from './base.ts'
import { holds, linkNow } from './going.ts'
import { apiFetch } from './renew.ts'
import { READ_TIMEOUT_MS, WRITE_TIMEOUT_MS } from './timeouts.ts'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly retry: ApiErrorBody['retry']
  /** Local parsing provenance: the response had no valid typed Error body. */
  readonly unstructuredHttp: boolean

  constructor(
    status: number,
    code: string,
    message: string,
    retry: ApiErrorBody['retry'],
    options?: ErrorOptions & { unstructuredHttp?: boolean },
  ) {
    super(message, options)
    this.status = status
    this.code = code
    this.retry = retry
    this.unstructuredHttp = options?.unstructuredHttp ?? false
  }
}

/**
 * A refusal with no words of its own, the same over any protocol (HTTP/2 carries no status text, and an empty refusal
 * shows as nothing): what happened, and «Try again» only where trying again can help. The status is the code's
 * (`http_502`), never the person's to read (docs/plans/copy-no-raw-codes.md).
 */
const unreadRefusal = (status: number) =>
  `That didn’t go through.${status >= 500 || status === 429 ? ' Try again.' : ''}`

/**
 * A proxy's answer with no body of the API's (Render's 502/503/504 page: a deploy, a cold start, an instance lost or too
 * slow mid-request). The API's own 5xx always carries its contract body, so one without it never came from the API.
 */
const PROXY_PAUSE = new Set([502, 503, 504])

/** What a call is: a read, an admission (a write with its Idempotency-Key) or a write without one. */
type Call = 'read' | 'admission' | 'write'

/**
 * What a failure with no answer of the API's allows, by call: a read is asked again; an admission may have been
 * recorded, so it goes again only with its key, on the person's press; a write without a key is never repeated as if it
 * had not happened.
 */
const UNANSWERED: Record<Call, ApiErrorBody['retry']> = {
  read: 'safe_read',
  admission: 'same_admission_key',
  write: 'never',
}

/**
 * The reply's error body when it matches the contract; otherwise the HTTP status speaks, in words. Without a body, a
 * proxy's 502/503/504 is a failure with no answer of the API's (UNANSWERED); anything else is final
 * (docs/plans/reliability-retry-5xx-and-write-timeouts.md).
 */
export async function toError(res: Response, call: Call): Promise<ApiError> {
  const body = asErrorBody(await res.json().catch(() => null))
  if (body) return new ApiError(res.status, body.code, body.message, body.retry)
  const retry = PROXY_PAUSE.has(res.status) ? UNANSWERED[call] : 'never'
  return new ApiError(res.status, `http_${res.status}`, unreadRefusal(res.status), retry, { unstructuredHttp: true })
}

/**
 * A success body, validated. A reply that breaks the contract is an error, never a cast: `retry`
 * says what is safe (a read can be repeated; an admission is repeated with the same key).
 */
async function readBody<T>(res: Response, parse: (value: unknown) => T, retry: ApiErrorBody['retry']): Promise<T> {
  try {
    // No content: the parser says whether nothing is an answer (a 204 write).
    if (res.status === 204) return parse(null)
    return parse(await res.json())
  } catch (err: unknown) {
    // The person reads that the reply couldn't be read; the contract's own words stay with the error, for us.
    throw new ApiError(res.status, 'contract_violation', 'Sophia’s reply couldn’t be read.', retry, { cause: err })
  }
}

const auth = (token: string) => ({ authorization: `Bearer ${token}` })

export { READ_TIMEOUT_MS, WRITE_TIMEOUT_MS } from './timeouts.ts'

/**
 * No wait is endless. `run` gets a signal that aborts when `ms` pass before it settles (the reply's headers and
 * its body), or when the caller's own signal does. Without it, a server that takes the connection and never answers
 * leaves "Creating…" or "Joining…" on screen for good.
 */
export async function inTime<T>(ms: number, run: (signal: AbortSignal) => Promise<T>, outer?: AbortSignal): Promise<T> {
  const limit = new AbortController()
  const abort = () => limit.abort()
  if (outer?.aborted) abort()
  outer?.addEventListener('abort', abort)
  const timer = setTimeout(abort, ms)
  try {
    return await run(limit.signal)
  } finally {
    clearTimeout(timer)
    outer?.removeEventListener('abort', abort)
  }
}

/**
 * With the message acts flag (or the mentions flag, whose recipients come with revisions: A37), the discussion is read
 * with its revisions and tombstones (A36's revisions=1).
 */
const REVISIONS = MESSAGE_ACTS || MENTIONS ? 'revisions=1' : ''

export function getSnapshot(token: string, projectId: string, signal?: AbortSignal): Promise<Snapshot> {
  const read = async (limit: AbortSignal) => {
    const query = REVISIONS ? `?${REVISIONS}` : ''
    const res = await apiFetch(apiUrl(`/api/v1/projects/${projectId}/snapshot${query}`), {
      headers: auth(token),
      signal: limit,
    })
    if (!res.ok) throw await toError(res, 'read')
    return readBody(res, parseSnapshot, 'safe_read')
  }
  return inTime(READ_TIMEOUT_MS, read, signal)
}

/** readDiscussion (A23): a page of the room's discussion, oldest first: the newest, or the 50 before `before`. */
export function getDiscussionPage(token: string, projectId: string, before: string | null): Promise<DiscussionPage> {
  const params = [...(before ? [`before=${encodeURIComponent(before)}`] : []), ...(REVISIONS ? [REVISIONS] : [])]
  const query = params.length > 0 ? `?${params.join('&')}` : ''
  const read = async (limit: AbortSignal) => {
    const res = await apiFetch(apiUrl(`/api/v1/projects/${projectId}/discussion${query}`), {
      headers: auth(token),
      signal: limit,
    })
    if (!res.ok) throw await toError(res, 'read')
    return readBody(res, parseDiscussionPage, 'safe_read')
  }
  return inTime(READ_TIMEOUT_MS, read)
}

/** A JSON read under the person's token, validated as `parse` (A25's goal targets and members). */
function readJson<T>(token: string, path: `/api/${string}`, parse: (value: unknown) => T): Promise<T> {
  const read = async (limit: AbortSignal) => {
    const res = await apiFetch(apiUrl(path), { headers: auth(token), signal: limit })
    if (!res.ok) throw await toError(res, 'read')
    return readBody(res, parse, 'safe_read')
  }
  return inTime(READ_TIMEOUT_MS, read)
}

/** listGoalTargets (A25): the project's goals' owners and target dates. */
export const getGoalTargets = (token: string, projectId: string): Promise<GoalTargetList> =>
  readJson(token, `/api/v1/projects/${projectId}/goal-targets`, parseGoalTargetList)

/** listProjectMembers (A25): the project's active members, with the names the room keeps. */
export const getProjectMembers = (token: string, projectId: string): Promise<ProjectMembers> =>
  readJson(token, `/api/v1/projects/${projectId}/members`, parseProjectMembers)

/** setGoalTarget (A25): editors and admins, compare-and-set on the target's revision (0 for none yet). */
export async function setGoalTarget(
  token: string,
  projectId: string,
  goalId: string,
  body: GoalTargetRequest,
): Promise<GoalTargetSet> {
  const send = async (limit: AbortSignal) => {
    const res = await apiFetch(apiUrl(`/api/v1/projects/${projectId}/goals/${goalId}/target`), {
      method: 'PUT',
      headers: { ...auth(token), 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: limit,
    })
    if (!res.ok) throw await toError(res, 'write')
    return readBody(res, parseGoalTargetSet, 'never')
  }
  return inTime(WRITE_TIMEOUT_MS, send)
}

/** readProjectActivity (A28): who did what in the project, for its admins; newest first, before a sequence. */
export function getProjectActivity(token: string, projectId: string, before: string | null): Promise<ActivityPage> {
  const query = before ? `?before=${encodeURIComponent(before)}` : ''
  const read = async (limit: AbortSignal) => {
    const res = await apiFetch(apiUrl(`/api/v1/projects/${projectId}/activity${query}`), {
      headers: auth(token),
      signal: limit,
    })
    if (!res.ok) throw await toError(res, 'read')
    return readBody(res, parseActivityPage, 'safe_read')
  }
  return inTime(READ_TIMEOUT_MS, read)
}

/** removeMember (A29): admins only, never oneself; idempotent per key, so a retry after an unknown outcome is the same. */
export const removeMember = (token: string, projectId: string, actorId: string, key: string): Promise<MemberRemoved> =>
  postIdempotent(token, `/api/v1/projects/${projectId}/members/${actorId}/removal`, key, {}, parseMemberRemoved)

/** changeMemberRole (A27): admins only; a project keeps an admin; a role already held changes nothing. */
export async function changeMemberRole(
  token: string,
  projectId: string,
  actorId: string,
  role: 'admin' | 'editor' | 'viewer',
): Promise<MemberRoleSet> {
  const send = async (limit: AbortSignal) => {
    const res = await apiFetch(apiUrl(`/api/v1/projects/${projectId}/members/${actorId}/role`), {
      method: 'PUT',
      headers: { ...auth(token), 'content-type': 'application/json' },
      body: JSON.stringify({ role }),
      signal: limit,
    })
    if (!res.ok) throw await toError(res, 'write')
    return readBody(res, parseMemberRoleSet, 'never')
  }
  return inTime(WRITE_TIMEOUT_MS, send)
}

/** An admin's act on a member in the call (A24): mute their microphone, or take them out. No key: twice is once. */
export async function actInCall(
  token: string,
  projectId: string,
  identity: string,
  what: 'mute' | 'remove' | 'stop-camera' | 'stop-screen',
): Promise<void> {
  const send = async (limit: AbortSignal) => {
    const res = await apiFetch(apiUrl(`/api/v1/projects/${projectId}/room/people/${identity}/${what}`), {
      method: 'POST',
      headers: auth(token),
      signal: limit,
    })
    if (!res.ok) throw await toError(res, 'write')
  }
  return inTime(WRITE_TIMEOUT_MS, send)
}

/** An admin mutes everyone else in the call (A31): members and guests. No key: twice is once. */
export async function muteEveryoneInCall(token: string, projectId: string): Promise<void> {
  const send = async (limit: AbortSignal) => {
    const res = await apiFetch(apiUrl(`/api/v1/projects/${projectId}/room/mute-all`), {
      method: 'POST',
      headers: auth(token),
      signal: limit,
    })
    if (!res.ok) throw await toError(res, 'write')
  }
  return inTime(WRITE_TIMEOUT_MS, send)
}

/**
 * One idempotent write: POST with the caller's Idempotency-Key, the reply validated as `parse`. No reply
 * at all, or none in time, is outcome_unknown (the write may have committed), so the caller retries with the same
 * key.
 */
function postIdempotent<T>(
  token: string,
  path: `/api/${string}`,
  idempotencyKey: string,
  body: unknown,
  parse: (value: unknown) => T,
): Promise<T> {
  const goes = () => postedInTime(token, path, idempotencyKey, body, parse)
  return linkNow().is === 'offline' ? holds().then(goes) : goes()
}

function postedInTime<T>(
  ...[token, path, idempotencyKey, body, parse]: [string, `/api/${string}`, string, unknown, (value: unknown) => T]
): Promise<T> {
  return inTime(WRITE_TIMEOUT_MS, async (signal) => {
    let res: Response
    try {
      res = await apiFetch(apiUrl(path), {
        method: 'POST',
        headers: { ...auth(token), 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
        body: JSON.stringify(body),
        signal,
      })
    } catch {
      throw new ApiError(0, 'outcome_unknown', 'No reply from Sophia', 'same_admission_key')
    }
    if (!res.ok) throw await toError(res, 'admission')
    return readBody(res, parse, 'same_admission_key')
  })
}

interface CallInit {
  /** It is sent as the page is left too, and the browser sees it through. */
  outlives?: boolean
  /** A gated command must still have its original authority before renewing or resending after a 401. */
  mayRenew?: () => boolean
  /** Null for a public call (an invitation preview). */
  token: string | null
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH'
  body?: unknown
  /** An Idempotency-Key: the call is an admission, retried with the same key after no reply. */
  key?: string
  /** Headers the route asks for besides the key (the epoch a personal write is made against). */
  headers?: Readonly<Record<string, string>>
  /** The caller's own signal: once it aborts, the call stops (as one past its time does). */
  signal?: AbortSignal
  /**
   * A protected read (a project's conversations, a conversation's messages): its 403 is the refusal, known from the
   * status alone, so it is raised at once as `forbidden`, never after (or according to) an error body that may be slow,
   * endless or malformed (R-REFUSAL-CLIENT-01). The view fences on that refusal.
   */
  protectedRead?: true
  /**
   * A read behind the project's door (Updates' «since», closedDoor): its 401 or 403 is the refusal, known from the status
   * alone, so it is raised at once with that status, never after an error body that may be slow, endless or malformed
   * (R-391-UPDATES-01). The view fences on it.
   */
  doorRead?: true
  /**
   * A project member read (opted into per caller): on a read (a GET without a key), a final 401, 403 or 404 is the
   * refusal, known from the status alone. A51 answers a nonmember and a missing project alike with 404. It is raised at
   * once with that status and retry `never`, its body cancelled unread, never after an error body that may be slow,
   * endless or malformed (R-MEMBER-READ-01, docs/plans/native-resources-member-read.md). `apiFetch` has already
   * renewed a refused token once. It takes precedence over `protectedRead` and `doorRead`. It changes nothing on a write
   * or an admission, and it clears no view: the caller fences on the refusal. `typed-not-found` preserves
   * the 404 body where an older API and an existing route’s scope refusal both return that status.
   */
  memberRead?: true | 'typed-not-found'
}

/**
 * One call with an optional bearer, body and key; the reply validated as `parse`, never cast. A GET waits as a
 * read does; anything else, as a write.
 */
/** The final statuses a member read is refused by: no session, no access, or no such project for this member. */
const MEMBER_REFUSAL = new Set([401, 403, 404])

/**
 * A protected read's refusal, known from its status alone (`memberRead`, `protectedRead`, `doorRead`); undefined for
 * any other. A member read's comes first and is never retried.
 */
function refusedByStatus(
  status: number,
  init: CallInit,
  call: Call,
  retry: ApiErrorBody['retry'],
): ApiError | undefined {
  const readNotFoundBody = status === 404 && init.memberRead === 'typed-not-found'
  if (init.memberRead && call === 'read' && MEMBER_REFUSAL.has(status) && !readNotFoundBody)
    return new ApiError(status, `http_${status}`, unreadRefusal(status), 'never')
  if (status === 403 && init.protectedRead) return new ApiError(403, 'forbidden', unreadRefusal(403), retry)
  if ((status === 401 || status === 403) && init.doorRead)
    return new ApiError(status, `http_${status}`, unreadRefusal(status), retry)
  return undefined
}

export function callApi<T>(path: `/api/${string}`, init: CallInit, parse: (value: unknown) => T): Promise<T> {
  const method = init.method ?? 'POST'
  // What a failure allows: an admission is retried with its key, a read is asked again, and a write without a key
  // (a lobby decision, cancelling a session) that got no answer may have happened, so it is never repeated as if not.
  const call: Call = init.key ? 'admission' : method === 'GET' ? 'read' : 'write'
  const retry = UNANSWERED[call]
  const send = async (signal: AbortSignal) => {
    let res: Response
    try {
      res = await apiFetch(
        apiUrl(path),
        {
          method,
          headers: {
            ...(init.token ? auth(init.token) : {}),
            ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
            ...(init.key ? { 'idempotency-key': init.key } : {}),
            ...init.headers,
          },
          ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
          ...(init.outlives && { keepalive: true }),
          signal,
        },
        init.mayRenew,
      )
    } catch {
      throw new ApiError(0, 'outcome_unknown', 'No reply from Sophia', retry)
    }
    const refused = refusedByStatus(res.status, init, call, retry)
    if (refused) {
      void res.body?.cancel().catch(() => undefined)
      throw refused
    }
    if (!res.ok) throw await toError(res, call)
    return readBody(res, parse, retry)
  }
  if (method === 'GET') return inTime(READ_TIMEOUT_MS, send, init.signal)
  const goes = () => inTime(WRITE_TIMEOUT_MS, send, init.signal)
  // With no connection it waits for one, and only then does its time begin (going.ts). What is sent as the page is left can't.
  return init.outlives || linkNow().is !== 'offline' ? goes() : holds(init.signal).then(goes)
}

export const admitGoalCommand = (token: string, projectId: string, key: string, cmd: GoalCommand): Promise<Receipt> =>
  postIdempotent(token, `/api/v1/projects/${projectId}/commands`, key, cmd, parseReceipt)

/** createProject: idempotent per person and key; reuse the key when retrying an unknown outcome. */
export const createProject = (token: string, key: string, title: string): Promise<ProjectCreated> =>
  postIdempotent(token, '/api/v1/projects', key, { title }, parseProjectCreated)

/** renameProject (A21): an admin only, idempotent per person and key; reuse the key when retrying an unknown outcome. */
export const renameProject = (token: string, projectId: string, key: string, title: string): Promise<ProjectRenamed> =>
  postIdempotent(token, `/api/v1/projects/${projectId}/title`, key, { title }, parseProjectRenamed)

/** archiveProject (A30): an admin archives a project or brings it back, idempotent per person and key. */
export const archiveProject = (
  token: string,
  projectId: string,
  key: string,
  archived: boolean,
): Promise<ProjectArchived> =>
  postIdempotent(token, `/api/v1/projects/${projectId}/archive`, key, { archived }, parseProjectArchived)

/** leaveProject (A22): any member but the only admin, idempotent per person and key. */
export const leaveProject = (token: string, projectId: string, key: string): Promise<ProjectLeft> =>
  postIdempotent(token, `/api/v1/projects/${projectId}/leave`, key, {}, parseProjectLeft)

/** A short-lived token for this project's LiveKit room; issuing it changes nothing, so a retry is harmless. */
export const issueRoomToken = (
  token: string,
  projectId: string,
  key: string,
  req: RoomTokenRequest,
): Promise<RoomToken> => postIdempotent(token, `/api/v1/projects/${projectId}/room-token`, key, req, parseRoomToken)

/** Pass who may address Sophia. Compare-and-set on the room revision; it never touches goals or work. */
export const transferInputFloor = (
  token: string,
  roomId: string,
  key: string,
  req: FloorRequest,
): Promise<ExchangeReceipt> =>
  postIdempotent(token, `/api/v1/rooms/${roomId}/input-floor`, key, req, parseExchangeReceipt)
