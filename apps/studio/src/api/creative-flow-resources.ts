// Read and change only this project's simulated Resources selection through the authenticated API.
import type { CreativeFlowResourceChange, CreativeFlowResourceView } from '@sophia/contracts'
import { parseCreativeFlowResourceView } from '@sophia/contracts/validate'
import { callApi } from './client.ts'

interface Scope {
  projectId: string
  token: string
}

const path = (projectId: string) => `/api/v1/projects/${encodeURIComponent(projectId)}/creative-flow-resources` as const

const parser =
  (projectId: string) =>
  (value: unknown): CreativeFlowResourceView => {
    const view = parseCreativeFlowResourceView(value)
    if (
      view.projectId !== projectId ||
      new Set(view.resources.map(({ resourceId }) => resourceId)).size !== view.resources.length
    )
      throw new Error('Resource selection scope changed')
    if (
      view.connectedResourceId &&
      !view.resources.some((resource) => resource.resourceId === view.connectedResourceId)
    )
      throw new Error('Resource selection is missing its connected binding')
    return view
  }

export function readCreativeFlowResources({ projectId, token }: Scope, signal: AbortSignal) {
  return callApi(path(projectId), { token, method: 'GET', memberRead: true, signal }, parser(projectId))
}

export function changeCreativeFlowResource({ projectId, token }: Scope, body: CreativeFlowResourceChange) {
  return callApi(path(projectId), { token, method: 'PUT', body }, parser(projectId))
}
