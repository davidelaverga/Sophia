// What a cooperation session is read from (VP-08 candidate). SIMULATED: no API serves this route. Where a recording
// answers it gives the terms shown before a session starts and the session itself as a script; everywhere else it is
// not served, and the page says so (docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md, requests 6 to 9).
import { ApiError, callApi } from '../../../api/client.ts'
import type { LoopScope } from '../source.ts'
import { readScript, type Beat } from './script.ts'
import { readTerms, type Terms } from './session.ts'

export interface Coop {
  terms: Terms
  script: readonly Beat[]
}

const esc = encodeURIComponent
const notServed = (error: unknown) => error instanceof ApiError && (error.status === 404 || error.status === 405)

function readCoop(value: unknown): Coop {
  const terms = readTerms(typeof value === 'object' && value !== null ? Reflect.get(value, 'terms') : null)
  if (!terms) throw new ApiError(0, 'invalid_response', 'Not a cooperation session', 'never')
  return { terms, script: readScript(Reflect.get(Object(value), 'script')) }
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
