// Asking Sophia from the project's map. Proposed, served by no API yet (docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md,
// request 13): a question about the project, and the goal it was asked from when there is one; the answer names the
// research it began, which the snapshot then carries as any other. Called only under the map flag (app/map.ts).
import { ApiError, callApi } from './client.ts'

export interface MapAsk {
  question: string
  /** The goal looked at when it was asked; null asks about the whole project. */
  goalId: string | null
}

export interface MapAsked {
  taskId: string
}

export function parseMapAsked(value: unknown): MapAsked {
  const taskId: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, 'taskId') : null
  if (typeof taskId === 'string' && taskId !== '') return { taskId }
  throw new ApiError(200, 'contract_violation', 'Sophia’s reply couldn’t be read.', 'same_admission_key')
}

export const askOnMap = (token: string, projectId: string, key: string, ask: MapAsk): Promise<MapAsked> =>
  callApi(`/api/v1/projects/${projectId}/research`, { token, key, body: ask }, parseMapAsked)
