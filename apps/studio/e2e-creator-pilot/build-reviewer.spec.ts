import { Buffer } from 'node:buffer'
import { expect, test, type BrowserContext } from '@playwright/test'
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

async function reviewer(context: BrowserContext, baseURL: string | undefined) {
  const origin = new URL(baseURL ?? '').origin
  const { user, accessToken } = await installReviewerSession(context, origin)
  const calls: string[] = []
  const state = { revoked: false }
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
    calls.push(req.method() + ' ' + endpoint.pathname)
    expect(endpoint.pathname).toBe(review)
    expect(endpoint.search).toBe('?conversationId=' + address.conversationId)
    expect(req.headers()['authorization']).toBe('Bearer ' + accessToken)
    if (state.revoked)
      return route.fulfill({
        status: 404,
        json: { code: 'not_found', message: 'Founder Build target not found', retry: 'never', requestId: id(11) },
      })
    if (req.method() === 'GET') return route.fulfill({ json: { kind: 'source_review', revision: 6, target } })
    expect(req.postDataJSON()).toEqual({
      expectedRevision: 6,
      outcome: 'passed',
      evidenceId: evidence.id,
      evidenceSha256: evidence.sha256,
    })
    return route.fulfill({
      json: {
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
      },
    })
  })
  return { calls, state }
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
