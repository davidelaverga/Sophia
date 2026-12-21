import { Buffer } from 'node:buffer'
import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test'
import { buildReviewPath, parseRoute } from '../src/app/route.ts'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const actor = id(1)
const address = {
  projectId: id(2),
  sessionId: id(3),
  approvalId: id(4),
  returnId: id(5),
  transferId: id(6),
  conversationId: id(7),
}
const url = buildReviewPath(address)
const review = `/api/v1/projects/${address.projectId}/explore/sessions/${address.sessionId}/handoff/${address.approvalId}/transfers/${address.transferId}/returns/${address.returnId}/verification`
const target = {
  format: 'full_transfer_v1',
  versionId: id(8),
  exportId: id(9),
  returnId: address.returnId,
  transferId: address.transferId,
  approvalId: address.approvalId,
  transferSha256: 'a'.repeat(64),
  exportSha256: 'b'.repeat(64),
  repository: 'FictionalTeam/Finch',
  repositoryId: '12345',
  baseRef: 'refs/heads/main',
  implementationRef: 'refs/heads/finch/review',
  seedCommit: 'c'.repeat(40),
  candidateSha: 'd'.repeat(40),
  mergeSha: 'e'.repeat(40),
  pullRequestNumber: 1,
}
const evidence = {
  id: id(10),
  sha256: 'f'.repeat(64),
  reference: 'fictional/source-review',
  observedAt: '2026-12-19T10:00:00Z',
}

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

async function installReviewerSession(context: BrowserContext, origin: string) {
  const expires = Math.floor(Date.now() / 1000) + 3600
  const user = {
    id: actor,
    email: 'fictional-reviewer@example.test',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email' },
    user_metadata: {},
    created_at: '2026-12-19T10:00:00Z',
  }
  const accessToken = `${part({ alg: 'none' })}.${part({ sub: actor, exp: expires, email: user.email })}.fixture`
  const session = {
    access_token: accessToken,
    refresh_token: 'fixture-only',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expires,
    user,
  }
  await context.addInitScript(
    ({ expectedOrigin, fixtureSession, path }) => {
      if (location.origin !== expectedOrigin) return
      if (!localStorage.getItem('sb-127-auth-token'))
        localStorage.setItem('sb-127-auth-token', JSON.stringify(fixtureSession))
      const network = window.fetch.bind(window)
      let active = network
      Object.defineProperty(window, 'fetch', {
        get() {
          const previous = active
          return (input: RequestInfo | URL, init?: RequestInit) => {
            const endpoint = new URL(input instanceof Request ? input.url : input, location.href)
            return (
              endpoint.pathname === path || endpoint.pathname.endsWith('/creative-flow-pilot') ? network : previous
            )(input, init)
          }
        },
        set(next: typeof fetch) {
          active = next
        },
      })
    },
    { expectedOrigin: origin, fixtureSession: session, path: review },
  )
  return { user, accessToken }
}

function reviewFixture() {
  const calls: string[] = []
  const posts: { key: string; body: string | null }[] = []
  const receipts = new Map<string, object>()
  const state: { revoked: boolean; loseFirstReply: boolean; interruptRead?: (() => Promise<void>) | undefined } = {
    revoked: false,
    loseFirstReply: false,
  }
  return { calls, posts, receipts, state }
}

function reviewEndpoint(route: Route, { posts, receipts, state }: ReturnType<typeof reviewFixture>) {
  const req = route.request()
  if (state.revoked)
    return route.fulfill({
      status: 404,
      json: { code: 'not_found', message: 'Founder Build target not found', retry: 'never', requestId: id(11) },
    })
  if (req.method() === 'GET') {
    const interrupt = state.interruptRead
    state.interruptRead = undefined
    if (interrupt) return interrupt().then(() => route.abort())
    return route.fulfill({ json: { kind: 'source_review', revision: receipts.size ? 7 : 6, target } })
  }
  const key = req.headers()['idempotency-key'] ?? ''
  expect(key).toBeTruthy()
  posts.push({ key, body: req.postData() })
  const saved = receipts.get(key)
  if (saved) return route.fulfill({ json: saved })
  expect(req.postDataJSON()).toEqual({
    expectedRevision: 6,
    outcome: 'passed',
    evidenceId: evidence.id,
    evidenceSha256: evidence.sha256,
  })
  const receipt = {
    id: id(12),
    kind: 'source_review',
    target,
    outcome: 'passed',
    matchAtRecord: 'matched',
    evidence,
    observation: {},
    reviewerId: actor,
    sourceAuthorId: id(13),
    recordedAt: '2026-12-19T10:01:00Z',
    revision: 7,
  }
  receipts.set(key, receipt)
  return state.loseFirstReply ? route.abort() : route.fulfill({ json: receipt })
}

async function reviewer(context: BrowserContext, baseURL: string | undefined) {
  const origin = new URL(baseURL ?? '').origin
  const { user, accessToken } = await installReviewerSession(context, origin)
  const fixture = reviewFixture()
  await context.routeWebSocket('**/*', (socket) => {
    if (new URL(socket.url()).host === new URL(origin).host) socket.connectToServer()
    else void socket.close()
  })
  await context.route('**/*', (route) => {
    const req = route.request()
    const endpoint = new URL(req.url())
    if (endpoint.origin !== origin) return route.abort()
    if (endpoint.pathname === '/synthetic-auth/auth/v1/user') return route.fulfill({ json: user })
    if (!endpoint.pathname.startsWith('/api/')) return route.continue()
    fixture.calls.push(req.method() + ' ' + endpoint.pathname)
    expect(endpoint.pathname).toBe(review)
    expect(endpoint.search).toBe('?conversationId=' + address.conversationId)
    expect(req.headers()['authorization']).toBe('Bearer ' + accessToken)
    return reviewEndpoint(route, fixture)
  })
  return fixture
}

test('a signed reviewer opens the exact transfer on reload and checks again before saving', async ({
  baseURL,
  context,
  page,
}) => {
  const { calls } = await reviewer(context, baseURL)
  expect(parseRoute(url).buildReview).toEqual(address)
  await page.goto(url)
  const idField = page.getByLabel('Retained evidence ID')
  await idField.fill(evidence.id)
  await page.getByLabel('Retained evidence SHA-256').fill(evidence.sha256)
  await page.getByLabel('Outcome').selectOption('passed')
  await page.reload()
  await expect(idField).toHaveValue(evidence.id)
  const before = calls.length
  await page.getByRole('button', { name: 'Save verification' }).click()
  await expect(page.getByRole('region', { name: 'Saved full-transfer observation' })).toBeVisible()
  expect(calls.slice(before, before + 2)).toEqual([`GET ${review}`, `POST ${review}`])
})

test('revocation immediately before submission blocks the write and removes the review form', async ({
  baseURL,
  context,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { calls, state } = await reviewer(context, baseURL)
  await page.goto(url)
  await page.getByLabel('Retained evidence ID').fill(evidence.id)
  await page.getByLabel('Retained evidence SHA-256').fill(evidence.sha256)
  await page.getByLabel('Outcome').selectOption('passed')
  state.revoked = true
  await page.getByRole('button', { name: 'Save verification' }).click()
  await expect(page.getByText('This full-transfer return is unavailable to this account.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save verification' })).toHaveCount(0)
  expect(calls.every((call) => call === `GET ${review}`)).toBe(true)
})

async function enterOriginalReview(page: Page) {
  await page.getByLabel('Retained evidence ID').fill(evidence.id)
  await page.getByLabel('Retained evidence SHA-256').fill(evidence.sha256)
  await page.getByLabel('Outcome').selectOption('passed')
}

async function interruptRetry(
  page: Page,
  state: ReturnType<typeof reviewFixture>['state'],
  mode: 'failed' | 'revoked' | 'canceled',
) {
  const reached = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  if (mode === 'revoked') state.revoked = true
  else
    state.interruptRead = () => {
      reached.resolve()
      return mode === 'canceled' ? release.promise : Promise.resolve()
    }
  const retry = page.getByRole('button', { name: 'Retry earlier Passed save' })
  const interrupted =
    mode === 'revoked'
      ? page.waitForResponse((response) => response.url().includes(review) && response.status() === 404)
      : page.waitForEvent('requestfailed', {
          predicate: (request) => request.url().includes(review) && request.method() === 'GET',
        })
  try {
    await retry.click()
    if (mode === 'canceled') {
      await reached.promise
      await page.getByRole('button', { name: 'Stop waiting' }).click()
      release.resolve()
    }
    await interrupted
    if (mode === 'revoked') {
      await expect(page.getByText('This full-transfer return is unavailable to this account.')).toBeVisible()
      await expect(retry).toHaveCount(0)
    }
  } finally {
    release.resolve()
  }
}

for (const mode of ['failed', 'revoked', 'canceled'] as const) {
  test(`a saved review with a lost reply survives a ${mode} retry access check`, async ({ baseURL, context, page }) => {
    const { state, posts, receipts } = await reviewer(context, baseURL)
    state.loseFirstReply = true
    await page.goto(url)
    await enterOriginalReview(page)
    await page.getByRole('button', { name: 'Save verification' }).click()
    const retry = page.getByRole('button', { name: 'Retry earlier Passed save' })
    await expect(retry).toBeEnabled()
    const idField = page.getByLabel('Retained evidence ID')
    await idField.fill(id(20))
    await page.getByLabel('Retained evidence SHA-256').fill('0'.repeat(64))
    await page.getByLabel('Outcome').selectOption('failed')

    await interruptRetry(page, state, mode)
    expect(posts).toHaveLength(1)
    expect(receipts.size).toBe(1)
    if (mode === 'revoked') {
      await page.reload()
      await expect(page.getByText('This full-transfer return is unavailable to this account.')).toBeVisible()
      expect(posts).toHaveLength(1)
      state.revoked = false
    } else {
      await expect(page.getByRole('button', { name: 'Stop waiting' })).toHaveCount(0)
    }
    await page.reload()
    await expect(retry).toBeEnabled()
    await expect(idField).toHaveValue(id(20))
    await retry.click()
    await expect(page.getByRole('region', { name: 'Saved full-transfer observation' })).toBeVisible()
    expect(posts).toHaveLength(2)
    expect(posts[0]).toEqual(posts[1])
    expect(receipts.size).toBe(1)
    await expect(idField).toHaveValue(id(20))
    await expect(page.getByLabel('Retained evidence SHA-256')).toHaveValue('0'.repeat(64))
    await expect(page.getByLabel('Outcome')).toHaveValue('failed')
  })
}
