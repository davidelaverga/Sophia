import { isDeepStrictEqual } from 'node:util'
import { expect, type Page, type Route } from '@playwright/test'
import { membership, PROJECT } from '../fixtures/data.ts'
import type { ExploreVersion } from '../src/api/managed-explore.ts'
import { fixtureSessionId } from './api-fixture.ts'
import type { watchFeedbackRecovery } from './finch-recovery.ts'
import { finchInputs } from './finch-input.ts'

export const finchWords = finchInputs().contract.revisionRequest
export const feedbackSessionPath = `/api/v1/projects/${PROJECT}/explore/sessions/${fixtureSessionId}`
export const versionFeedbackPath = (version: ExploreVersion) => `${feedbackSessionPath}/versions/${version.id}/feedback`

const originalId = '00000000-0000-4000-8000-000000000960'
const wrongId = '00000000-0000-4000-8000-000000000961'
const servedAt = '2026-12-10T07:00:00.000Z'
const createdAt = '2026-12-10T07:00:01.000Z'
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u

export function feedbackRequest(version: ExploreVersion, viewId: string) {
  return {
    text: finchWords,
    target: { scope: 'version', viewId, manifestSha256: version.manifestSha256, entrySha256: version.entrySha256 },
  }
}

function expectedFeedback(version: ExploreVersion, viewId: string) {
  return {
    ...feedbackRequest(version, viewId),
    projectId: PROJECT,
    sessionId: fixtureSessionId,
    artifactId: fixtureSessionId,
    versionId: version.id,
    actorId: membership.actorId,
    operation: 'comment',
    status: 'submitted',
    servedAt,
    createdAt,
  }
}

export function assertFeedbackReceipt(receipt: unknown, version: ExploreVersion, viewId: string) {
  expect(
    receipt,
    'The submitted feedback must identify the exact viewed version, authenticated actor and words',
  ).toEqual({
    ...expectedFeedback(version, viewId),
    id: expect.stringMatching(uuid),
  })
}

type Receipt = ReturnType<typeof expectedFeedback> & { id: string }
type Post = { versionId: string; key: string; body: unknown }
type View = { versionId: string; document: string; viewId: string; served: boolean; feedbackPermit: boolean }
export type FeedbackMode = 'recover' | 'wrong-version'

function rejectPost(route: Route, message: string) {
  return route.fulfill({
    status: 409,
    json: { code: 'stale_revision', message, requestId: fixtureSessionId, retry: 'never' },
  })
}

function observeDocumentDelivery(page: Page, views: readonly View[]) {
  page.on('response', (response) => {
    const view = views.find(({ document }) => document === response.url())
    if (view && response.status() === 200 && response.request().resourceType() === 'document') view.served = true
  })
}

function wrongVersionResponse(route: Route, views: readonly View[], wrongVersion: ExploreVersion) {
  const wrongView = views.findLast(({ versionId, served }) => versionId === wrongVersion.id && served)
  if (!wrongView) throw new Error('The B2 negative control requires a B2 view')
  return route.fulfill({ status: 202, json: { id: wrongId, ...expectedFeedback(wrongVersion, wrongView.viewId) } })
}

export function mockFinchFeedback(
  page: Page,
  mode: FeedbackMode,
  recovery?: Awaited<ReturnType<typeof watchFeedbackRecovery>>,
) {
  const posts: Post[] = []
  const views: View[] = []
  const recoveries: Array<{ post: Post; result: 'explicit' | 'unattended' | 'changed' | 'duplicate' }> = []
  const records = new Map<string, { post: Post; receipt: Receipt }>()
  let recoverySeen = false

  observeDocumentDelivery(page, views)

  function grant(version: ExploreVersion, url: string, viewId: string, feedbackPermit: boolean) {
    const document = new URL('document.html', url).href
    views.push({ versionId: version.id, document, viewId, served: false, feedbackPermit })
  }

  function replay(route: Route, entry: Post) {
    const original = records.get(entry.key)
    if (!recovery?.attests(route.request())) {
      recoveries.push({ post: entry, result: 'unattended' })
      return route.abort('blockedbyclient')
    }
    if (!original || !isDeepStrictEqual(entry, original.post)) {
      recoveries.push({ post: entry, result: 'changed' })
      return rejectPost(route, 'Changed original feedback request')
    }
    if (recoverySeen) {
      recoveries.push({ post: entry, result: 'duplicate' })
      return rejectPost(route, 'Duplicate recovery attempt')
    }
    recoveries.push({ post: entry, result: 'explicit' })
    recoverySeen = true
    return route.fulfill({ status: 202, json: original.receipt })
  }

  function post(route: Route, version: ExploreVersion, wrongVersion: ExploreVersion) {
    const request = route.request()
    const body: unknown = request.postDataJSON()
    const key = request.headers()['idempotency-key'] ?? ''
    const entry = { versionId: version.id, key, body }
    posts.push(entry)
    if (records.size > 0) return replay(route, entry)
    const view = views.find(
      ({ versionId, served, viewId }) =>
        versionId === version.id && served && isDeepStrictEqual(body, feedbackRequest(version, viewId)),
    )
    if (!uuid.test(key) || !view) return rejectPost(route, 'Unexpected feedback target')
    if (mode === 'wrong-version') return wrongVersionResponse(route, views, wrongVersion)
    const receipt = { id: originalId, ...expectedFeedback(version, view.viewId) }
    records.set(key, { post: entry, receipt })
    // The local ledger commits before the acknowledgement is lost. A stale list is held until exact replay.
    return route.abort('failed')
  }

  function read(route: Route, version: ExploreVersion) {
    const saved = [...records.values()]
      .map(({ receipt }) => receipt)
      .filter(({ versionId }) => versionId === version.id)
    return route.fulfill({ json: recoverySeen ? saved : [] })
  }

  return { posts, views, recoveries, recovery, grant, post, read, savedCount: () => records.size }
}
