import { Buffer } from 'node:buffer'
import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test'

const origin = 'http://127.0.0.1:5186'
const primary = '00000000-0000-4000-8000-0000000000aa'
const secondary = '00000000-0000-4000-8000-00000000009a'
const actor = '00000000-0000-4000-8000-0000000000a1'
const outsider = '00000000-0000-4000-8000-0000000000a2'
const conversation = '00000000-0000-4000-8000-0000000000c2'
const otherConversation = '00000000-0000-4000-8000-0000000000c1'
const resource = '00000000-0000-4000-8000-000000000311'
const scopes = {
  exact: { actorId: actor, projectId: primary, conversationId: conversation },
  subject: { actorId: outsider, projectId: primary, conversationId: conversation },
  project: { actorId: actor, projectId: secondary, conversationId: conversation },
  invalid: { actorId: actor, projectId: primary, conversationId: 'ambiguous' },
  extra: { actorId: actor, projectId: primary, conversationId: conversation, resourceId: resource },
}
const nav = (page: Page) => page.getByRole('navigation', { name: 'Project views' })
const resources = (page: Page) => nav(page).getByRole('link', { name: 'Resources' })
const ask = (page: Page) => page.getByRole('button', { name: 'Ask Sophia with OpenAI', exact: true })
const research = (page: Page) => page.getByRole('button', { name: 'Start funded research' })
const draft = (page: Page) => page.getByRole('textbox', { name: 'Continue this conversation' })
const work = (project: string, id: string) =>
  `/p/${project}/conversations?work=lost&projects=two&vision=off#conversation-${id}`
type Mode = keyof typeof scopes | 'denied' | 'missing' | 'failed' | 'cached'

const part = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url')

function sessionFor(subject: string) {
  const user = {
    id: subject,
    email: 'fictional-creator@finch.invalid',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email' },
    user_metadata: {},
    created_at: '2026-10-01T00:00:00Z',
  }
  const expires = Math.floor(Date.now() / 1000) + 3600
  const accessToken = `${part({ alg: 'none', typ: 'JWT' })}.${part({ sub: subject, aud: user.aud, email: user.email, role: user.role, exp: expires })}.synthetic`
  const session = {
    access_token: accessToken,
    refresh_token: 'fixture-only',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expires,
    user,
  }
  return { user, accessToken, session }
}

async function installBrowserSession(context: BrowserContext, session: ReturnType<typeof sessionFor>['session']) {
  await context.addInitScript(
    ({ loopback, fixtureSession }) => {
      if (location.origin !== loopback) return
      if (!localStorage.getItem('sb-127-auth-token'))
        localStorage.setItem('sb-127-auth-token', JSON.stringify(fixtureSession))
      const network = window.fetch.bind(window)
      const layers = [network]
      const at =
        (depth: number): typeof fetch =>
        (input, init) => {
          const url = new URL(input instanceof Request ? input.url : input, location.href)
          const path = url.pathname
          const direct =
            /\/(creative-flow-pilot|creative-flow-live-resources|creative-flow-live-ask|explore)(\/|$)/u.test(path)
          if (direct && depth === layers.length) return network(input, init)
          const under = layers[depth - 1] ?? network
          return under(input, init)
        }
      Object.defineProperty(window, 'fetch', {
        get: () => at(layers.length),
        set: (next: typeof fetch) => layers.push(next),
      })
    },
    { loopback: origin, fixtureSession: session },
  )
}

function liveBinding(route: Route) {
  return route.fulfill({
    json: {
      mode: 'live',
      projectId: primary,
      selectionRevision: '1:0',
      connectedResourceId: resource,
      resources: [
        {
          resourceId: resource,
          provider: 'openai',
          organization: 'org_fictional',
          providerProject: 'proj_fictional',
          payer: 'Fixture credits',
          model: 'gpt-6-luna',
          allowedTools: [],
          status: 'eligible',
          fundingEvidence: 'verified_no_cash',
          expiresAt: '2099-01-01T00:00:00Z',
          capMicros: 500000,
        },
      ],
    },
  })
}

function pilotResponse(route: Route, mode: Mode, subject: string, accessToken: string) {
  const request = route.request()
  const expectedPath = `/api/v1/projects/${primary}/creative-flow-pilot`
  expect(request.method()).toBe('GET')
  expect(request.headers().authorization === `Bearer ${accessToken}`).toBe(true)
  if (new URL(request.url()).pathname !== expectedPath || subject !== actor || mode === 'denied')
    return route.fulfill({ status: 403 })
  if (mode === 'missing' || mode === 'failed') return route.fulfill({ status: mode === 'missing' ? 404 : 503 })
  return route.fulfill({
    headers: { 'cache-control': mode === 'cached' ? 'public' : 'private, no-store' },
    json: mode === 'cached' ? scopes.exact : scopes[mode],
  })
}

function liveAskReplay(route: Route, attempts: { key: string | undefined; body: string | null }[]) {
  const request = route.request()
  expect(request.method()).toBe('POST')
  const attempt = { key: request.headers()['idempotency-key'], body: request.postData() }
  attempts.push(attempt)
  if (attempts.length === 1) return route.abort()
  const at = '2026-12-16T00:00:00.000Z'
  const id = '00000000-0000-4000-8000-000000000312'
  const replyId = '00000000-0000-4000-8000-000000000313'
  const reply = {
    id: replyId,
    messageId: id,
    state: 'blocked',
    reason: 'runtime_unavailable',
    answerId: null,
    askedAt: at,
    settledAt: at,
  }
  const message = {
    id,
    seq: 90,
    author: 'member',
    actorId: actor,
    name: 'Fictional member',
    text: 'Fictional held Finch draft',
    at,
    withdrawn: null,
    ask: reply,
    replyTo: null,
  }
  return route.fulfill({ status: 202, json: { message, sophia: 'asked', reply } })
}

async function fixture(context: BrowserContext, initial: Mode = 'exact', subject = actor) {
  const { user, accessToken, session } = sessionFor(subject)
  let mode = initial
  let hold: Promise<void> | undefined
  const reads: string[] = []
  const creative: string[] = []
  const attempts: Parameters<typeof liveAskReplay>[1] = []
  const outside: string[] = []
  await context.routeWebSocket(/^(?!ws:\/\/127\.0\.0\.1:5186(?:\/|$)).+/, (socket) => socket.close())
  await context.route('**/*', async (route) => {
    const { origin: destination, pathname } = new URL(route.request().url())
    if (destination !== origin) {
      outside.push(destination)
      return route.abort()
    }
    if (pathname === '/synthetic-auth/auth/v1/user') return route.fulfill({ json: user })
    if (pathname === '/synthetic-auth/auth/v1/token') return route.fulfill({ json: session })
    if (pathname.endsWith('/creative-flow-pilot')) {
      reads.push(pathname)
      await hold
      return pilotResponse(route, mode, subject, accessToken)
    }
    if (pathname.endsWith('/creative-flow-live-resources')) {
      creative.push(pathname)
      return liveBinding(route)
    }
    if (pathname.endsWith('/creative-flow-live-ask')) return liveAskReplay(route, attempts)
    if (pathname.startsWith('/api/')) {
      creative.push(pathname)
      return route.fulfill({ status: 404 })
    }
    return route.continue()
  })
  await installBrowserSession(context, session)
  return {
    reads,
    creative,
    attempts,
    outside,
    respond: (next: Mode) => {
      mode = next
    },
    pause: () => {
      const pending = Promise.withResolvers<void>()
      hold = pending.promise
      return () => {
        hold = undefined
        pending.resolve()
      }
    },
  }
}

async function denied(page: Page) {
  await expect(resources(page)).toHaveCount(0)
  await expect(ask(page)).toHaveCount(0)
  await expect(research(page)).toHaveCount(0)
}

test('pending and revoked scope hide controls while the same Work draft survives', async ({ context, page }) => {
  const api = await fixture(context)
  const resume = api.pause()
  await page.goto(work(primary, conversation))
  await expect(draft(page)).toBeVisible()
  expect(api.reads).toHaveLength(1)
  await denied(page)
  expect(api.creative).toEqual([])
  await draft(page).fill('Fictional Finch draft')
  resume()
  await expect(resources(page)).toBeVisible()
  await expect(ask(page)).toBeEnabled()
  await expect(research(page)).toBeVisible()

  api.respond('denied')
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(() => api.reads.length).toBe(2)
  await denied(page)
  await expect(draft(page)).toHaveValue('Fictional Finch draft')
  await page.getByRole('radio', { name: 'Message team' }).check()
  await expect(page.getByRole('button', { name: 'Send to team' })).toBeEnabled()
  await page.getByRole('button', { name: 'Send to team' }).click()
  await expect(page.getByText('Fictional Finch draft', { exact: true })).toBeVisible()
  expect(api.outside).toEqual([])
})

test('holds the original Ask through expiry, refused recheck and reload', async ({ context, page }) => {
  const api = await fixture(context)
  await page.clock.install()
  await page.goto(work(primary, conversation))
  await draft(page).fill('Fictional held Finch draft')
  await ask(page).click()
  const retry = page.getByRole('button', { name: 'Retry live OpenAI Ask' })
  await expect(retry).toBeEnabled()
  expect(api.attempts).toHaveLength(1)
  expect(api.attempts[0]?.key).toBeTruthy()

  const resume = api.pause()
  await page.clock.fastForward(61_000)
  await expect.poll(() => api.reads.length).toBe(2)
  await denied(page)
  await expect(retry).toHaveCount(0)
  await expect(draft(page)).toHaveValue('Fictional held Finch draft')
  api.respond('denied')
  resume()

  const deniedReply = page.waitForResponse(
    (response) => response.url().endsWith('/creative-flow-pilot') && response.status() === 403,
  )
  await page.reload()
  await deniedReply
  await expect(draft(page)).toHaveValue('Fictional held Finch draft')
  await expect(retry).toHaveCount(0)
  expect(api.attempts).toHaveLength(1)

  api.respond('exact')
  await page.reload()
  await expect(retry).toBeEnabled()
  await retry.click()
  await expect(draft(page)).toHaveValue('')
  expect(api.attempts).toEqual([api.attempts[0], api.attempts[0]])
  expect(api.outside).toEqual([])
})

test('same subject cannot use Work Ask or Research in another conversation or project', async ({ context, page }) => {
  const api = await fixture(context)
  await page.goto(work(primary, otherConversation))
  await expect(resources(page)).toBeVisible()
  await expect(draft(page)).toBeVisible()
  await deniedWork(page)
  expect(api.creative).toEqual([])

  await page.goto(work(secondary, conversation))
  await expect(page.locator('h1.project-name:visible')).toContainText('Research notes')
  await expect.poll(() => api.reads.length).toBe(2)
  await denied(page)
  expect(api.creative).toEqual([])
  expect(api.outside).toEqual([])
})

async function deniedWork(page: Page) {
  await expect(ask(page)).toHaveCount(0)
  await expect(research(page)).toHaveCount(0)
}

for (const mode of ['subject', 'project', 'invalid', 'extra', 'cached', 'missing', 'failed'] as const) {
  test(`signed Studio fails closed when the reply is ${mode}`, async ({ context, page }) => {
    const api = await fixture(context, mode)
    await page.goto(work(primary, conversation))
    await expect.poll(() => api.reads.length).toBe(1)
    await expect(draft(page)).toBeVisible()
    await denied(page)
    expect(api.creative).toEqual([])
    expect(api.outside).toEqual([])
  })
}

test('same account name with a different signed subject cannot open direct Creator routes', async ({
  context,
  page,
}) => {
  const api = await fixture(context, 'exact', outsider)
  await page.goto(`/p/${primary}/resources?work=lost&vision=off`)
  await expect(page.locator('h1.project-name:visible')).toContainText('Fixture project')
  await denied(page)
  await page.goto(`/p/${primary}/studio/explore/${resource}/versions/${conversation}?work=lost&vision=off`)
  await expect(page.getByText('This Explore version is unavailable.')).toBeVisible()
  await page.goto(`/build-review/${primary}/${resource}/${otherConversation}/${conversation}`)
  await expect(page.getByRole('heading', { name: 'Build review is unavailable' })).toBeVisible()
  await expect.poll(() => api.reads.length).toBe(3)
  expect(api.creative).toEqual([])
  expect(api.outside).toEqual([])
})

test('the exact scope lets direct Explore and Build links reach their own authorization reads', async ({
  context,
  page,
}) => {
  const api = await fixture(context)
  const explore = `/p/${primary}/studio/explore/${resource}/versions/${conversation}?work=lost&vision=off`
  const sessionPath = `/api/v1/projects/${primary}/explore/sessions/${resource}`
  const verificationPath = `${sessionPath}/handoff/${otherConversation}/verifications/source-evidence`
  await page.goto(explore)
  await expect.poll(() => api.creative).toContain(sessionPath)
  await page.goto(`/build-review/${primary}/${resource}/${otherConversation}/${conversation}`)
  await expect.poll(() => api.creative).toContain(verificationPath)
  expect(api.reads).toHaveLength(2)
  expect(api.outside).toEqual([])
})
