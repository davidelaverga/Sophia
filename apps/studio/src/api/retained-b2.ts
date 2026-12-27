import type { CreativeFlowPilotScope, RetainedB2Review, RetainedB2View, RetainedB2SealRequest } from '@sophia/contracts'
import {
  parseRetainedB2Bundle,
  parseRetainedB2Receipt,
  parseRetainedB2Review,
  parseRetainedB2View,
} from '@sophia/contracts/validate'
import { apiUrl } from './base.ts'
import { inTime } from './client.ts'
import { READ_TIMEOUT_MS, WRITE_TIMEOUT_MS } from './timeouts.ts'
import { pilotUuid } from './creative-flow-pilot.ts'

// Static rendition is bound to the published B2-precision.html.fixture. No second revision can select it.
export const B2_ENTRY_DIGEST = 'e77eb460dc1e132cb48541227f95d477a2849f7ecd76eaa3b9e66a30d4b55016'

export interface RetainedWork extends CreativeFlowPilotScope {
  token: string
  current: () => boolean
}

function requireMatch(ok: boolean): asserts ok {
  if (!ok) throw new Error('B2 could not be verified.')
}

function request(work: RetainedWork, suffix: string, signal: AbortSignal, body?: object): Promise<unknown> {
  const { projectId, conversationId, actorId } = work
  requireMatch([projectId, conversationId, actorId].every(pilotUuid) && work.current())
  return inTime(
    body ? WRITE_TIMEOUT_MS : READ_TIMEOUT_MS,
    async (limit) => {
      const headers = new Headers({ Authorization: `Bearer ${work.token}` })
      if (body) {
        headers.set('Content-Type', 'application/json')
        headers.set('Idempotency-Key', crypto.randomUUID())
      }
      // A lost seal acknowledgement is read back, never repeated, even during credential renewal.
      const response = await fetch(
        apiUrl(`/api/v1/projects/${projectId}/explore/retained-b2/${conversationId}${suffix}`),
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
          .map((p) => p.trim()) ?? []
      requireMatch(response.status === 200 && cache.includes('private') && cache.includes('no-store'))
      const result: unknown = await response.json()
      limit.throwIfAborted()
      requireMatch(work.current())
      return result
    },
    signal,
  )
}

export function currentReview(review: RetainedB2Review, work: CreativeFlowPilotScope) {
  return (
    review.entrySha256 === B2_ENTRY_DIGEST &&
    review.actorId === work.actorId &&
    review.projectId === work.projectId &&
    review.conversationId === work.conversationId &&
    Date.parse(review.expiresAt) > Date.now()
  )
}

export async function readB2(work: RetainedWork, signal: AbortSignal) {
  const review = parseRetainedB2Review(await request(work, '', signal))
  requireMatch(currentReview(review, work))
  return review
}

async function digest(text: string) {
  const bytes = new TextEncoder().encode(text)
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function viewB2(work: RetainedWork, review: RetainedB2Review, signal: AbortSignal) {
  const { grantId, versionId, manifestSha256, entrySha256 } = review
  requireMatch(currentReview(review, work))
  const view = parseRetainedB2View(await request(work, '/view', signal, { grantId, versionId, manifestSha256 }))
  requireMatch(view.entrySha256 === entrySha256 && (await digest(view.html)) === entrySha256)
  return view
}

export async function sealB2(work: RetainedWork, review: RetainedB2Review, view: RetainedB2View, signal: AbortSignal) {
  const { grantId, versionId, manifestSha256, ownerStatement, criterion } = review
  requireMatch(!review.receipt && currentReview(review, work) && view.entrySha256 === review.entrySha256)
  const body: RetainedB2SealRequest = {
    grantId,
    versionId,
    manifestSha256,
    ownerStatement,
    criterion,
    viewId: view.viewId,
    consent: true,
  }
  const receipt = parseRetainedB2Receipt(await request(work, '/seal', signal, body))
  requireMatch(receipt.viewId === view.viewId)
  return receipt
}

function object(value: unknown): Record<string, unknown> {
  requireMatch(typeof value === 'object' && value !== null && !Array.isArray(value))
  return Object.fromEntries(Object.entries(value))
}

function matchingManifest(manifest: string, review: RetainedB2Review) {
  const m = object(JSON.parse(manifest))
  const { receipt, ...fields } = review
  requireMatch(receipt !== null)
  const { sha256: _digest, ...sealed } = receipt
  const required = {
    ...fields,
    ...sealed,
    format: 'sophia.retained-b2-transfer.v1',
    versionNumber: 2,
    origin: 'retained_archive',
    privateConfirmed: true,
    defaultBranch: 'main',
    route: 'manual_owner_codex_subscription',
    executionAuthorized: false,
    paidFallback: false,
  }
  requireMatch(Object.entries(required).every(([key, value]) => m[key] === value))
  requireMatch(JSON.stringify(m.effects) === '["edit_checkout","run_local_tests"]')
  requireMatch(Array.isArray(m.files) && m.files.length === 6)
  return m.files.map(object)
}

export async function verifiedB2Bundle(value: unknown, review: RetainedB2Review) {
  const bundle = parseRetainedB2Bundle(value)
  requireMatch(bundle.sha256 === review.receipt?.sha256 && (await digest(bundle.manifest)) === bundle.sha256)
  const index = matchingManifest(bundle.manifest, review)
  const remaining = new Set([
    'source.html',
    'index.html',
    'behavior-contract.json',
    'test-vectors.json',
    'brief.txt',
    'build-brief.txt',
  ])
  for (const { path, text, sha256 } of bundle.files) {
    const row = index.find((item) => item.path === path)
    requireMatch(
      remaining.delete(path) && row?.sha256 === sha256 && row.bytes === new TextEncoder().encode(text).length,
    )
    requireMatch((await digest(text)) === sha256)
    if (path === 'source.html' || path === 'index.html') requireMatch(sha256 === review.entrySha256)
  }
  requireMatch(!remaining.size)
  return bundle
}

export async function downloadB2(work: RetainedWork, review: RetainedB2Review, signal: AbortSignal) {
  const id = review.receipt?.transferId
  requireMatch(pilotUuid(id) && currentReview(review, work))
  return verifiedB2Bundle(await request(work, `/bundle/${id}`, signal), review)
}
