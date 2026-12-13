import type {
  NativeStaticDesignFeedbackStart,
  NativeStaticDesignRevisionQuote,
  NativeStaticDesignRevisionStart,
} from '@sophia/contracts'
import {
  parseNativeStaticDesignFeedback,
  parseNativeStaticDesignFeedbackList,
  parseNativeStaticDesignRevisionPreflight,
  parseNativeStaticDesignRevisionReceipt,
} from '@sophia/contracts/validate'
import { callApi } from './client.ts'
import type { NativeDesignScope } from './native-static-design.ts'

export interface NativeDesignRevisionScope extends NativeDesignScope {
  requestId: string
}

const route = ({ projectId, requestId }: NativeDesignRevisionScope) =>
  `/api/v1/projects/${projectId}/native-static-designs/${requestId}` as const

export const listNativeDesignFeedback = (scope: NativeDesignRevisionScope, signal: AbortSignal) =>
  callApi(
    `${route(scope)}/feedback`,
    { token: scope.token, method: 'GET', memberRead: true, signal },
    parseNativeStaticDesignFeedbackList,
  )

export const keepNativeDesignFeedback = (
  scope: NativeDesignRevisionScope,
  key: string,
  body: NativeStaticDesignFeedbackStart,
) => callApi(`${route(scope)}/feedback`, { token: scope.token, key, body }, parseNativeStaticDesignFeedback)

export const quoteNativeDesignRevision = (
  scope: NativeDesignRevisionScope,
  body: NativeStaticDesignRevisionQuote,
  signal: AbortSignal,
) =>
  callApi(
    `${route(scope)}/revision-preflight`,
    { token: scope.token, method: 'POST', body, signal },
    parseNativeStaticDesignRevisionPreflight,
  )

export const startNativeDesignRevision = (
  scope: NativeDesignRevisionScope,
  key: string,
  body: NativeStaticDesignRevisionStart,
) => callApi(`${route(scope)}/revisions`, { token: scope.token, key, body }, parseNativeStaticDesignRevisionReceipt)

export const readNativeDesignRevision = (scope: NativeDesignRevisionScope, revisionId: string, signal: AbortSignal) =>
  callApi(
    `${route(scope)}/revisions/${revisionId}`,
    { token: scope.token, method: 'GET', memberRead: true, signal },
    parseNativeStaticDesignRevisionReceipt,
  )
