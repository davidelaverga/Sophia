// What a cooperation session is read from (VP-08 candidate). SIMULATED: no API serves this route. Where a recording
// answers it gives the terms shown before a session starts and the session itself as a script; everywhere else it is
// not served, and the page says so (docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md, requests 4 to 7).
import { ApiError, callApi } from '../../../api/client.ts'
import type { LoopScope } from '../source.ts'
import { readScript, type Beat } from './script.ts'
import { readTerms, type Terms } from './session.ts'

export interface Coop {
  terms: Terms
  script: readonly Beat[]
  /** SIMULATED. What the recording answers to typed messages, in order: it does not read them. */
  replies: readonly string[]
}

const REPLIES_MOST = 20
const readReplies = (value: unknown): string[] =>
  Array.isArray(value)
    ? value
        .filter((r): r is string => typeof r === 'string' && r.trim() !== '' && r.length <= 300)
        .slice(0, REPLIES_MOST)
    : []

const esc = encodeURIComponent
const notServed = (error: unknown) => error instanceof ApiError && (error.status === 404 || error.status === 405)

function readCoop(value: unknown): Coop {
  const terms = readTerms(typeof value === 'object' && value !== null ? Reflect.get(value, 'terms') : null)
  if (!terms) throw new ApiError(0, 'invalid_response', 'Not a cooperation session', 'never')
  const get = (key: string): unknown => Reflect.get(Object(value), key)
  return { terms, script: readScript(get('script')), replies: readReplies(get('replies')) }
}

/** The recorded session for this design, or null where none is served (every deployment today). */
export async function readCoopSession(scope: LoopScope, signal: AbortSignal): Promise<Coop | null> {
  const path = `/api/v1/projects/${esc(scope.projectId)}/explore/sessions/${esc(scope.sessionId)}/cooperation` as const
  try {
    return await callApi(path, { method: 'GET', token: scope.token, signal }, readCoop)
  } catch (error: unknown) {
    if (notServed(error)) return null
    throw error
  }
}

const readEdit = (value: unknown): string => {
  const id: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, 'versionId') : null
  if (typeof id !== 'string' || id === '') throw new ApiError(0, 'invalid_response', 'Not a version', 'never')
  return id
}

/**
 * SIMULATED. The version the recorded session made in the background, once the recording has reached it: a read, so
 * nothing is asked for under a key and nothing is written by a beat of a script. Null where none is served. In a real
 * session Sophia makes the version on her side and the page only hears of it (BACKEND_REQUESTS.md, request 7).
 */
export async function readCoopEdit(scope: LoopScope, signal: AbortSignal): Promise<string | null> {
  const path =
    `/api/v1/projects/${esc(scope.projectId)}/explore/sessions/${esc(scope.sessionId)}/cooperation/edit` as const
  try {
    return await callApi(path, { method: 'GET', token: scope.token, signal }, readEdit)
  } catch (error: unknown) {
    if (notServed(error)) return null
    throw error
  }
}
