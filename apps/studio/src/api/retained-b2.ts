import type {
  RetainedB2DigestReceipt,
  RetainedB2DigestReview,
  RetainedB2DigestSealRequest,
  RetainedB2DigestViewRequest,
} from '@sophia/contracts'
import {
  parseRetainedB2DigestReceipt,
  parseRetainedB2DigestReview,
  parseRetainedB2DigestView,
} from '@sophia/contracts/validate'
import { apiUrl } from './base.ts'
import { inTime } from './client.ts'
import { type CreativeFlowPilotScope, pilotUuid } from './creative-flow-pilot.ts'
import { READ_TIMEOUT_MS, WRITE_TIMEOUT_MS } from './timeouts.ts'

export interface RetainedWork extends CreativeFlowPilotScope {
  token: string
  current: () => boolean
}

function requireMatch(ok: boolean): asserts ok {
  if (!ok) throw new Error('B2 could not be verified.')
}

function request(
  work: RetainedWork,
  suffix: '' | '/view' | '/seal',
  signal: AbortSignal,
  body?: RetainedB2DigestViewRequest | RetainedB2DigestSealRequest,
): Promise<unknown> {
  const { projectId, conversationId, actorId } = work
  requireMatch([projectId, conversationId, actorId].every(pilotUuid) && work.current())
  return inTime(
    body ? WRITE_TIMEOUT_MS : READ_TIMEOUT_MS,
    async (limit) => {
      limit.throwIfAborted()
      const headers = new Headers({ Authorization: `Bearer ${work.token}` })
      if (body) {
        headers.set('Content-Type', 'application/json')
        const bytes = crypto.getRandomValues(new Uint8Array(32))
        headers.set('Idempotency-Key', Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(''))
      }
      // A lost acknowledgement permits signed readback only, including after credential renewal.
      const response = await fetch(
        apiUrl(`/api/v1/projects/${projectId}/explore/retained-b2-digest/${conversationId}${suffix}`),
        {
          headers,
          signal: limit,
          cache: 'no-store',
          redirect: 'error',
          credentials: 'omit',
          ...(body && { method: 'POST', body: JSON.stringify(body) }),
        },
      )
      const cache =
        response.headers
          .get('cache-control')
          ?.toLowerCase()
          .split(',')
          .map((part) => part.trim()) ?? []
      requireMatch(response.status === 200 && cache.includes('private') && cache.includes('no-store'))
      const result: unknown = await response.json()
      limit.throwIfAborted()
      requireMatch(work.current())
      return result
    },
    signal,
  )
}

export function currentReview(review: RetainedB2DigestReview, work: RetainedWork) {
  const { receipt, expiresAt } = review
  const deadline = Date.parse(expiresAt)
  return (
    work.current() &&
    deadline > Date.now() &&
    (receipt === null ||
      (review.viewed && receipt.packageSha256 === review.packageSha256 && Date.parse(receipt.sealedAt) <= deadline))
  )
}

export async function readB2(work: RetainedWork, signal: AbortSignal) {
  const review = parseRetainedB2DigestReview(await request(work, '', signal))
  requireMatch(currentReview(review, work))
  return review
}

function sameReceipt(expected: RetainedB2DigestReceipt, fresh: RetainedB2DigestReceipt) {
  return (
    expected.transferId === fresh.transferId &&
    expected.approvalId === fresh.approvalId &&
    expected.viewId === fresh.viewId &&
    expected.sealedAt === fresh.sealedAt &&
    expected.packageSha256 === fresh.packageSha256
  )
}

export function sameB2Approval(expected: RetainedB2DigestReview, fresh: RetainedB2DigestReview) {
  return (
    expected.viewed &&
    fresh.viewed &&
    expected.versionId === fresh.versionId &&
    expected.packageSha256 === fresh.packageSha256 &&
    expected.expiresAt === fresh.expiresAt &&
    expected.receipt !== null &&
    fresh.receipt !== null &&
    sameReceipt(expected.receipt, fresh.receipt)
  )
}

export async function readB2ForDownload(work: RetainedWork, review: RetainedB2DigestReview, signal: AbortSignal) {
  requireMatch(review.viewed && review.receipt !== null && currentReview(review, work))
  const fresh = await readB2(work, signal)
  requireMatch(sameB2Approval(review, fresh))
  return fresh
}

// Preview stays on the device. Only explicit approval starts the signed view then seal sequence.
export async function approveB2(work: RetainedWork, review: RetainedB2DigestReview, signal: AbortSignal) {
  requireMatch(currentReview(review, work) && !review.viewed && review.receipt === null)
  const { versionId, packageSha256 } = review
  const view = parseRetainedB2DigestView(await request(work, '/view', signal, { versionId, packageSha256 }))
  requireMatch(currentReview(review, work))
  const receipt = parseRetainedB2DigestReceipt(
    await request(work, '/seal', signal, { versionId, packageSha256, viewId: view.viewId, consent: true }),
  )
  requireMatch(receipt.viewId === view.viewId && currentReview({ ...review, viewed: true, receipt }, work))
  return receipt
}
