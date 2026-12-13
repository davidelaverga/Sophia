// The native Brief command and its receipt are independent of Managed Explore and of the running task.
import type { NativeStaticDesignStart } from '@sophia/contracts'
import { parseNativeStaticDesignPreflight, parseNativeStaticDesignReceipt } from '@sophia/contracts/validate'
import { callApi } from './client.ts'

export interface NativeDesignScope {
  token: string
  projectId: string
}

const path = (projectId: string) => `/api/v1/projects/${projectId}/native-static-designs` as const

export const readDesignTerms = ({ token, projectId }: NativeDesignScope, signal: AbortSignal) =>
  callApi(
    `${path(projectId)}/preflight`,
    { token, method: 'GET', memberRead: true, signal },
    parseNativeStaticDesignPreflight,
  )

export const startNativeDesign = (
  { token, projectId }: NativeDesignScope,
  key: string,
  body: NativeStaticDesignStart,
) => callApi(path(projectId), { token, key, body }, parseNativeStaticDesignReceipt)

export const readNativeDesign = ({ token, projectId }: NativeDesignScope, id: string, signal: AbortSignal) =>
  callApi(
    `${path(projectId)}/${id}`,
    { token, method: 'GET', memberRead: true, signal },
    parseNativeStaticDesignReceipt,
  )
