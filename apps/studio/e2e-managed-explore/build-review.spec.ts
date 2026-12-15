import { expect, test, type Page } from '@playwright/test'
import { PROJECT } from '../fixtures/data.ts'
import type { VerificationKind } from '../src/api/explore-build-handoff.ts'
import { buildReviewPath } from '../src/app/route.ts'
import { approval, fixtureSessionId } from './api-fixture.ts'
import { exportId, returnId, target, verificationDeploymentReference } from './build-fixture.ts'

const address = { projectId: PROJECT, sessionId: fixtureSessionId, approvalId: approval.id, returnId }
const path = buildReviewPath(address)
const apiPath = `/api/v1/projects/${PROJECT}/explore/sessions/${fixtureSessionId}/handoff/${approval.id}/verifications`
const sourcePath = `${apiPath}/source-evidence`
const transferId = '00000000-0000-4000-8000-000000000086'
const fullPath = buildReviewPath({ ...address, transferId })
const fullApiPath = apiPath.replace(/\/verifications$/u, `/transfers/${transferId}/returns/${returnId}/verification`)
const exactTarget = {
  returnId,
  exportId,
  exportSha256: 'a'.repeat(64),
  repository: target.repository,
  repositoryId: target.repositoryId,
  candidateSha: 'b'.repeat(40),
  pullRequestNumber: 7,
  mergeSha: 'c'.repeat(40),
  deploymentReference: verificationDeploymentReference,
  deployedSha: 'c'.repeat(40),
}
const sourceScenario = {
  scenario: 'Inspect the final candidate for the fictional vessel release.',
  expected: 'The release enforces the chief engineer role.',
  observed: 'The check output was unavailable.',
}
const authorizations = new Map<string, VerificationKind>([
  ['Bearer synthetic-source-reviewer', 'source_review'],
  ['Bearer synthetic-deployment-verifier', 'deployed_app'],
])

async function routeReview(page: Page, dropNextReply = false) {
  const traffic: string[] = []
  const posts: { key: string; body: unknown }[] = []
  const receipts = new Map<string, object>()
  let revision = 4
  let rejectNext: { status: 403 | 409; revision: number } | null = null
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      traffic.push(url.pathname)
      const kind = authorizations.get(request.headers()['authorization'] ?? '')
      if (url.pathname !== apiPath || !kind) return route.fulfill({ status: 404 })
      if (request.method() === 'GET') {
        if (url.searchParams.get('returnId') !== returnId) return route.fulfill({ status: 404 })
        return route.fulfill({ json: { revision, kind, target: exactTarget } })
      }
      const key = request.headers()['idempotency-key'] ?? ''
      const body: unknown = request.postDataJSON()
      if (!body || typeof body !== 'object') throw new Error('Expected verification request body')
      posts.push({ key, body })
      const saved = receipts.get(key)
      if (saved) return route.fulfill({ json: saved })
      expect(body).toMatchObject({ returnId, kind, expectedRevision: revision })
      if (rejectNext) {
        const refusal = rejectNext
        rejectNext = null
        revision = refusal.revision
        return route.fulfill({ status: refusal.status })
      }
      const receipt = {
        ...body,
        id: `00000000-0000-4000-8000-${String(revision).padStart(12, '0')}`,
        target: exactTarget,
        recordedAt: '2026-11-22T20:00:00Z',
      }
      receipts.set(key, receipt)
      revision++
      if (dropNextReply) {
        dropNextReply = false
        return route.abort()
      }
      return route.fulfill({ json: receipt })
    },
  )
  return {
    traffic,
    posts,
    receipts,
    loseNextReply: () => {
      dropNextReply = true
    },
    rejectNextPost: (status: 403 | 409, nextRevision = revision) => {
      rejectNext = { status, revision: nextRevision }
    },
  }
}

async function signInAs(page: Page, identity: string) {
  await page.addInitScript((name) => sessionStorage.setItem('sophia.dev.identity', name), identity)
}

const fullReviewEvidence = {
  id: '00000000-0000-4000-8000-000000000087',
  sha256: 'd'.repeat(64),
  reference: 'fixture/source',
  observedAt: '2026-12-10T11:00:00Z',
}

const fullReviewers = [
  {
    actor: 'Source reviewer',
    kind: 'source_review',
    authorization: 'Bearer synthetic-source-reviewer',
    heading: 'Full-transfer source review',
  },
  {
    actor: 'Deployment verifier',
    kind: 'deployed_app',
    authorization: 'Bearer synthetic-deployment-verifier',
    heading: 'Full-transfer deployed app check',
  },
] as const

const reviewRelease = {
  id: '00000000-0000-4000-8000-000000000091',
  sha256: 'e'.repeat(64),
  reference: 'fixture/release',
  observedAt: '2026-12-10T10:00:00Z',
  identity: {
    environment: 'fixture',
    deploymentId: 'generation-1',
    deploymentReference: verificationDeploymentReference,
    deployedSha: exactTarget.deployedSha,
    mappingSourceSha: exactTarget.mergeSha,
    artifactSha256: 'b'.repeat(64),
    configurationSha256: 'c'.repeat(64),
  },
}

const nextReviewRelease = {
  ...reviewRelease,
  id: '00000000-0000-4000-8000-000000000093',
  identity: { ...reviewRelease.identity, deploymentId: 'generation-2' },
}

async function routeFullReview(page: Page, { kind, authorization }: (typeof fullReviewers)[number]) {
  let fullTarget = {
    format: 'full_transfer_v1',
    transferId,
    transferSha256: 'a'.repeat(64),
    approvalId: approval.id,
    versionId: approval.versionId,
    returnId,
    exportId,
    exportSha256: exactTarget.exportSha256,
    repository: target.repository,
    repositoryId: target.repositoryId,
    baseRef: 'refs/heads/main',
    seedCommit: target.seedCommit,
    implementationRef: 'refs/heads/Finch/Local-Review',
    candidateSha: exactTarget.candidateSha,
    mergeSha: exactTarget.mergeSha,
    pullRequestNumber: exactTarget.pullRequestNumber,
    ...(kind === 'deployed_app' && { release: reviewRelease }),
  }
  const posts: { key: string; body: unknown }[] = []
  let revision = 6
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request()
      expect(new URL(request.url()).pathname).toBe(fullApiPath)
      expect(request.headers()['authorization']).toBe(authorization)
      if (request.method() === 'GET') return route.fulfill({ json: { revision, kind, target: fullTarget } })
      const key = request.headers()['idempotency-key'] ?? ''
      expect(key).toBeTruthy()
      posts.push({ key, body: request.postDataJSON() })
      if (posts.length === 1) {
        revision++
        return route.abort()
      }
      return route.fulfill({
        json: {
          id: '00000000-0000-4000-8000-000000000088',
          kind,
          target: fullTarget,
          outcome: 'passed',
          matchAtRecord: 'matched',
          evidence: fullReviewEvidence,
          observation: {},
          reviewerId: '00000000-0000-4000-8000-000000000089',
          sourceAuthorId: '00000000-0000-4000-8000-000000000090',
          recordedAt: '2026-12-10T11:01:00Z',
          revision,
        },
      })
    },
  )

  const advanceRelease = () => {
    fullTarget = { ...fullTarget, release: nextReviewRelease }
    revision++
  }
  return { posts, advanceRelease }
}

for (const reviewer of fullReviewers) {
  test(`${reviewer.actor} keeps a newer draft after replaying the original full-transfer review`, async ({ page }) => {
    const { posts } = await routeFullReview(page, reviewer)
    const evidence = fullReviewEvidence
    const next = { id: '00000000-0000-4000-8000-000000000092', sha256: 'f'.repeat(64) }
    await signInAs(page, reviewer.actor)
    await page.goto(fullPath)
    await expect(page.getByRole('heading', { name: reviewer.heading })).toBeVisible()
    await expect(page.getByText('refs/heads/Finch/Local-Review', { exact: true })).toBeVisible()
    const id = page.getByRole('textbox', { name: 'Retained evidence ID' })
    const digest = page.getByRole('textbox', { name: 'Retained evidence SHA-256' })
    const outcome = page.getByLabel('Outcome')
    const save = page.getByRole('button', { name: 'Save verification' })
    await expect(id).toHaveValue('')
    await expect(digest).toHaveValue('')
    await id.fill(evidence.id)
    await digest.fill(evidence.sha256)
    await outcome.selectOption('passed')
    const retry = page.getByRole('button', { name: 'Retry earlier Passed save' })
    await save.click()
    await expect(retry).toBeEnabled()
    await expect(save).toBeDisabled()
    await id.fill(next.id)
    await digest.fill(next.sha256)
    await expect(page.getByRole('heading', { name: 'Unsent draft' })).toBeVisible()
    await expect(page.getByText(evidence.id, { exact: true })).toBeVisible()
    await outcome.selectOption('failed')
    const expectDraft = async () => {
      await expect(id).toHaveValue(next.id)
      await expect(digest).toHaveValue(next.sha256)
      await expect(outcome).toHaveValue('failed')
    }
    await page.reload()
    await expectDraft()
    await expect(page.getByText(evidence.id, { exact: true })).toBeVisible()
    await retry.click()
    const saved = page.getByRole('region', { name: 'Saved full-transfer observation' })
    await expect(saved.getByText('Submitted disposition · Passed')).toBeVisible()
    await expectDraft()
    await expect(save).toBeEnabled()
    await page.reload()
    await expectDraft()
    expect(posts).toHaveLength(2)
    expect(posts[0]).toEqual(posts[1])
    expect(posts[0]?.body).toEqual({
      expectedRevision: 6,
      outcome: 'passed',
      evidenceId: evidence.id,
      evidenceSha256: evidence.sha256,
    })
  })
}

test('a newly admitted deployment opens an empty review while the earlier retry is held', async ({ page }) => {
  const reviewer = fullReviewers[1]
  const { posts, advanceRelease } = await routeFullReview(page, reviewer)
  await signInAs(page, reviewer.actor)
  await page.goto(fullPath)
  const review = page.getByRole('region', { name: reviewer.heading })
  const id = review.getByRole('textbox', { name: 'Retained evidence ID' })
  const digest = review.getByRole('textbox', { name: 'Retained evidence SHA-256' })
  const outcome = review.getByLabel('Outcome')
  await id.fill(fullReviewEvidence.id)
  await digest.fill(fullReviewEvidence.sha256)
  await outcome.selectOption('passed')
  await review.getByRole('button', { name: 'Save verification' }).click()
  await expect(review.getByRole('button', { name: 'Retry earlier Passed save' })).toBeVisible()

  advanceRelease()
  await page.reload()
  await expect(review.getByText('Deployment generation · generation-2')).toBeVisible()
  const clear = review.getByRole('button', { name: 'Clear this local retry' })
  await expect(clear).toBeEnabled()
  const expectEmpty = async () => {
    await expect(review.getByRole('heading', { name: 'Record verification' })).toBeVisible()
    await expect(id).toHaveValue('')
    await expect(digest).toHaveValue('')
    await expect(outcome).toHaveValue('')
    await expect(review.getByText(fullReviewEvidence.id, { exact: true })).toHaveCount(0)
    await expect(review.getByRole('button', { name: 'Retry earlier Passed save' })).toHaveCount(0)
  }
  await expectEmpty()
  await clear.click()
  await expect(clear).toHaveCount(0)
  await expectEmpty()
  expect(posts).toHaveLength(1)
})

test('full-transfer review distinguishes old routes from a scoped refusal without falling back', async ({ page }) => {
  await signInAs(page, 'Deployment verifier')
  let available = false
  const calls: { path: string; method: string }[] = []
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request()
      calls.push({ path: new URL(request.url()).pathname, method: request.method() })
      return available
        ? route.fulfill({
            status: 404,
            json: { code: 'not_found', message: 'Founder Build target not found', retry: 'never', requestId: returnId },
          })
        : route.fulfill({ status: 404 })
    },
  )
  await page.goto(fullPath)
  await expect(page.getByText('Full-transfer review is unavailable on this server.')).toBeVisible()
  available = true
  await page.getByRole('button', { name: 'Check again' }).click()
  await expect(page.getByText('This full-transfer return is unavailable to this account.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save verification' })).toHaveCount(0)
  expect(calls.length).toBeGreaterThanOrEqual(2)
  expect(calls.every(({ path: requested, method }) => requested === fullApiPath && method === 'GET')).toBe(true)
})

async function fillObservation(page: Page, outcome: 'unknown' | 'passed' | 'failed') {
  await page.getByLabel('Outcome').selectOption(outcome)
  await page.getByLabel('Role and scenario').fill(sourceScenario.scenario)
  await page.getByLabel('Expected behavior').fill(sourceScenario.expected)
  await page.getByLabel('Observed behavior').fill(sourceScenario.observed)
}

test('requires sign-in, scopes source review to the exact return and retries an unconfirmed save once', async ({
  page,
}) => {
  const fixture = await routeReview(page, true)
  await page.goto(path)
  await expect(page.getByRole('button', { name: /Source reviewer/ })).toBeVisible()
  expect(fixture.traffic).toEqual([])
  await page.getByRole('button', { name: /Source reviewer/ }).click()
  await expect(page).toHaveURL(new RegExp(`${path}$`, 'u'))
  await expect(page.getByRole('heading', { name: 'Source review' })).toBeVisible()
  await expect(page.getByText(exactTarget.candidateSha)).toBeVisible()
  await expect(page.getByRole('group', { name: 'Measured deployment identities' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Download approved source' })).toHaveCount(0)
  await fillObservation(page, 'unknown')
  await page.getByRole('button', { name: 'Save verification' }).click()
  await expect(page.getByText('Sophia hasn’t confirmed the save.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Sophia hasn’t confirmed the save.')).toBeVisible()
  await page.getByRole('button', { name: 'Retry same request' }).click()
  await expect(page.getByText('Verification saved · unknown')).toBeVisible()
  expect(fixture.posts).toHaveLength(2)
  expect(fixture.posts[0]).toEqual(fixture.posts[1])
  expect(fixture.posts[0]?.body).toEqual({
    ...sourceScenario,
    kind: 'source_review',
    outcome: 'unknown',
    returnId,
    expectedRevision: 4,
  })
  expect(fixture.receipts.size).toBe(1)
  fixture.loseNextReply()
  await fillObservation(page, 'passed')
  const retestObservation = 'The recovered check output confirms the role restriction.'
  await page.getByLabel('Observed behavior').fill(retestObservation)
  await page.getByRole('button', { name: 'Save verification' }).click()
  await expect(page.getByText('Sophia hasn’t confirmed the save.')).toBeVisible()
  await expect(page.getByText('Verification saved · unknown')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save verification' })).toBeDisabled()
  await page.getByRole('button', { name: 'Retry same request' }).click()
  await expect(page.getByText('Verification saved · passed')).toBeVisible()
  expect(fixture.posts).toHaveLength(4)
  expect(fixture.posts[2]).toEqual(fixture.posts[3])
  expect(fixture.posts[2]?.key).not.toBe(fixture.posts[0]?.key)
  expect(fixture.posts[2]?.body).toMatchObject({ expectedRevision: 5, outcome: 'passed', observed: retestObservation })
  expect(fixture.receipts.size).toBe(2)
  expect(new Set(fixture.traffic)).toEqual(new Set([sourcePath, apiPath]))
})

test('a founder and a different return get the restricted door without any founder data reads', async ({ page }) => {
  const fixture = await routeReview(page)
  await signInAs(page, 'Founder')
  await page.goto(path)
  await expect(page.getByText('This Build return is unavailable to this account.')).toBeVisible()
  await expect(page.getByText(target.repository)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Save verification' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('button', { name: /Source reviewer/ }).click()
  await expect(page.getByRole('heading', { name: 'Source review' })).toBeVisible()
  await signInAs(page, 'Source reviewer')
  await page.goto(buildReviewPath({ ...address, returnId: approval.id }))
  await expect(page.getByText('This Build return is unavailable to this account.')).toBeVisible()
  expect(new Set(fixture.traffic)).toEqual(new Set([sourcePath, apiPath]))
  expect(fixture.posts).toEqual([])
})

test('a deployment verifier confirms the exact mapping without overflowing a phone', async ({ page }, info) => {
  const fixture = await routeReview(page)
  await signInAs(page, 'Deployment verifier')
  await page.goto(path)
  await expect(page.getByRole('heading', { name: 'Deployed app check' })).toBeVisible()
  await expect(page.getByText(exactTarget.deploymentReference)).toBeVisible()
  await page.screenshot({ path: info.outputPath('scoped-reviewer.png'), fullPage: true, animations: 'disabled' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()?.width ?? 0,
  )
  await fillObservation(page, 'passed')
  const mapping = page.getByLabel('Mapped source commit')
  await page.getByLabel('Observed deployed commit').fill(exactTarget.deployedSha)
  await page.getByLabel('Observed deployment URL').fill(exactTarget.deploymentReference)
  await mapping.fill('d'.repeat(40))
  await page.getByRole('button', { name: 'Save verification' }).click()
  await expect(page.getByText(/the measured deployment identities must match the return/)).toBeVisible()
  expect(fixture.posts).toEqual([])
  await mapping.fill(exactTarget.mergeSha)
  const save = page.getByRole('button', { name: 'Save verification' })
  await page.getByLabel('Role and scenario').fill('é'.repeat(2001))
  await save.click()
  await expect(page.getByText(/within 2,000 characters/)).toBeVisible()
  expect(fixture.posts).toEqual([])
  const scenario = '🧪'.repeat(2000)
  await page.getByLabel('Role and scenario').fill(scenario)
  await save.click()
  await expect(page.getByText('Verification saved · passed')).toBeVisible()
  expect(fixture.posts[0]?.body).toMatchObject({
    kind: 'deployed_app',
    mappingSourceSha: exactTarget.mergeSha,
    observedDeployedSha: exactTarget.deployedSha,
    observedDeploymentReference: exactTarget.deploymentReference,
    scenario,
  })
  expect(new Set(fixture.traffic)).toEqual(new Set([sourcePath, apiPath]))
})

async function routeMixedSourceReview(page: Page) {
  const { receipts, posts } = await routeReview(page)
  let exactAvailable = true
  await page.route(
    (url) => url.pathname === sourcePath,
    async (route) => {
      const request = route.request()
      if (!exactAvailable) return route.fulfill({ status: 404 })
      if (request.method() === 'GET')
        return route.fulfill({ json: { revision: 4, kind: 'source_review', target: exactTarget } })
      const key = request.headers()['idempotency-key'] ?? ''
      const body: unknown = request.postDataJSON()
      if (!body || typeof body !== 'object' || !('verification' in body) || !('sourceObservation' in body)) {
        throw new Error('Expected structured source evidence')
      }
      if (!body.verification || typeof body.verification !== 'object') throw new Error('Expected verification input')
      posts.push({ key, body })
      const saved = receipts.get(key)
      if (saved) return route.fulfill({ json: saved })
      const receipt = {
        ...body.verification,
        id: '00000000-0000-4000-8000-000000000959',
        target: exactTarget,
        recordedAt: '2026-11-22T20:00:00Z',
      }
      receipts.set(key, {
        receipt,
        sourceEvidence: { receiptId: receipt.id, observation: body.sourceObservation, matchAtRecord: 'unmatched' },
      })
      exactAvailable = false
      return route.abort()
    },
  )
  return {
    receipts,
    posts,
    switchToExact: () => {
      exactAvailable = true
    },
  }
}

test('records independent source measurements and recovers the exact request across mixed API versions', async ({
  page,
}) => {
  const { receipts, posts, switchToExact } = await routeMixedSourceReview(page)
  await signInAs(page, 'Source reviewer')
  await page.goto(path)
  const fields = page.getByRole('group', { name: 'Independent source observations' })
  await expect(page.getByText('Expected export manifest SHA-256')).toBeVisible()
  await expect(page.getByText(exactTarget.exportSha256)).toBeVisible()
  await expect(fields.getByLabel('Observed export manifest SHA-256')).toHaveValue('')
  await expect(fields.getByLabel('Reviewed candidate commit')).toHaveValue('')
  await expect(fields.getByLabel('Reviewed merge relationship')).toHaveValue('')
  await fillObservation(page, 'passed')
  await fields.getByLabel('Reviewed candidate commit').fill('d'.repeat(40))
  await page.getByRole('button', { name: 'Save verification' }).click()
  const retry = page.getByRole('button', { name: 'Retry same request' })
  await expect(retry).toBeEnabled()
  await page.reload()
  await expect(page.getByText(/Exact source evidence is unavailable/)).toBeVisible()
  await retry.click()
  await expect(retry).toBeEnabled()
  expect(posts).toHaveLength(1)
  switchToExact()
  await retry.click()
  await expect(page.getByText('Reviewer disposition · passed')).toBeVisible()
  await expect(page.getByText('Source match at recording · Unmatched')).toBeVisible()
  expect(receipts.size).toBe(1)
  expect(posts).toHaveLength(2)
  expect(posts[0]).toEqual(posts[1])
  expect(posts[0]?.body).toEqual({
    verification: { ...sourceScenario, kind: 'source_review', outcome: 'passed', returnId, expectedRevision: 4 },
    sourceObservation: { reviewedCandidateSha: 'd'.repeat(40) },
  })
})

test('a scoped opt-in refusal hides the target without trying another route', async ({ page }) => {
  const fixture = await routeReview(page)
  await page.route(
    (url) => url.pathname === sourcePath,
    (route) =>
      route.fulfill({
        status: 404,
        json: { code: 'not_found', message: 'Founder Build target not found', retry: 'never', requestId: returnId },
      }),
  )
  await signInAs(page, 'Source reviewer')
  await page.goto(path)
  await expect(page.getByText('This Build return is unavailable to this account.')).toBeVisible()
  await expect(page.getByText(exactTarget.candidateSha)).toHaveCount(0)
  expect(fixture.traffic).toEqual([])
})

test('a failed deployment check can record the different deployed commit without inventing a mapping', async ({
  page,
}) => {
  const fixture = await routeReview(page)
  await signInAs(page, 'Deployment verifier')
  await page.goto(path)
  await fillObservation(page, 'failed')
  const actualCommit = 'd'.repeat(40)
  await page.getByLabel('Observed deployed commit').fill(actualCommit)
  await page.getByRole('button', { name: 'Save verification' }).click()
  await expect(page.getByText('Verification saved · failed')).toBeVisible()
  expect(fixture.posts[0]?.body).toEqual({
    ...sourceScenario,
    expectedRevision: 4,
    returnId,
    kind: 'deployed_app',
    outcome: 'failed',
    observedDeployedSha: actualCommit,
  })
})

test('keeps the previous receipt through a stale withdrawal and saves with the latest revision', async ({ page }) => {
  const fixture = await routeReview(page)
  await signInAs(page, 'Deployment verifier')
  await page.goto(path)
  const save = page.getByRole('button', { name: 'Save verification' })
  const outcome = page.getByLabel('Outcome')
  const observed = page.getByLabel('Observed behavior')
  const mapping = page.getByLabel('Mapped source commit')
  const deployed = page.getByLabel('Observed deployed commit')
  const reference = page.getByLabel('Observed deployment URL')
  const evidence = page.getByLabel('Evidence URL (optional)')
  await fillObservation(page, 'passed')
  await mapping.fill(exactTarget.mergeSha)
  await deployed.fill(exactTarget.deployedSha)
  await reference.fill(exactTarget.deploymentReference)
  await evidence.fill('https://fictional.example.test/checks/first')
  await save.click()
  const passed = page.getByText('Verification saved · passed')
  await expect(passed).toBeVisible()
  await expect(outcome).toBeFocused()
  await expect(outcome).toBeInViewport()
  await expect(save).toBeDisabled()
  for (const field of [outcome, observed, mapping, deployed, reference, evidence]) await expect(field).toHaveValue('')

  fixture.rejectNextPost(409, 8)
  await fillObservation(page, 'failed')
  const loss = 'The deployment now fails the role check.'
  await observed.fill(loss)
  await page.route(
    (url) => url.pathname === apiPath && url.searchParams.has('returnId'),
    (route) => route.fulfill({ status: 503 }),
    { times: 1 },
  )
  await save.click()
  await expect(
    page.getByText('The Build return changed or this evidence already exists.', { exact: false }),
  ).toBeVisible()
  const checkAgain = page.getByRole('button', { name: 'Check again' })
  await expect(passed).toBeVisible()
  await expect(observed).toHaveValue(loss)
  await expect(save).toBeDisabled()
  await checkAgain.click()
  await save.click()
  await expect(page.getByText('Verification saved · failed')).toBeVisible()
  await expect(passed).toHaveCount(0)
  expect(fixture.posts.map(({ body }) => body)).toMatchObject([
    { expectedRevision: 4, outcome: 'passed' },
    { expectedRevision: 5, outcome: 'failed', observed: loss },
    { expectedRevision: 8, outcome: 'failed', observed: loss },
  ])
  expect(new Set(fixture.posts.map(({ key }) => key)).size).toBe(3)
  expect(fixture.receipts.size).toBe(2)

  fixture.rejectNextPost(403)
  await fillObservation(page, 'unknown')
  await save.click()
  await expect(page.getByText('This Build return is unavailable to this account.')).toBeVisible()
  await expect(page.getByText('Verification saved · failed')).toHaveCount(0)
  await expect(save).toHaveCount(0)
  await expect(page.getByText(target.repository)).toHaveCount(0)
  expect(fixture.receipts.size).toBe(2)
})

test('malformed and promotion-off reviewer links make no project requests', async ({ page }) => {
  const fixture = await routeReview(page)
  await signInAs(page, 'Source reviewer')
  await page.goto('/build-review/malformed')
  await expect(page.getByRole('heading', { name: 'Build review is unavailable' })).toBeVisible()
  await page.goto(`http://127.0.0.1:5278${path}`)
  await expect(page.getByRole('heading', { name: 'Build review is unavailable' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Go to Sophia' })).toBeVisible()
  expect(fixture.traffic).toEqual([])
})
