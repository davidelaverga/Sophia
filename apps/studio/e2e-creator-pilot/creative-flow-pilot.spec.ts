import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test'
import { wireList } from '../fixtures/conversation-wire.ts'
import { mission } from '../fixtures/data.ts'
import {
  brief as prototypeBrief,
  childQuote,
  parent,
  research as prototypeResearch,
  rootBrief,
  rootQuote,
  saved as prototypeFeedback,
} from '../fixtures/prototype-refresh-data.ts'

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
  alternateConversation: { actorId: actor, projectId: primary, conversationId: otherConversation },
  subject: { actorId: outsider, projectId: primary, conversationId: conversation },
  project: { actorId: actor, projectId: secondary, conversationId: conversation },
  invalid: { actorId: actor, projectId: primary, conversationId: 'ambiguous' },
  extra: { actorId: actor, projectId: primary, conversationId: conversation, resourceId: resource },
}
const nav = (page: Page) => page.getByRole('navigation', { name: 'Project views' })
const resources = (page: Page) => nav(page).getByRole('link', { name: 'Resources' })
const binding = (page: Page) => page.getByRole('combobox', { name: 'OpenAI binding' })
const catalogRow = (page: Page) => page.locator('.resource-tile').filter({ hasText: 'Fictional catalog owner' })
const ask = (page: Page) => page.getByRole('button', { name: 'Ask Sophia with OpenAI', exact: true })
const research = (page: Page) => page.getByRole('button', { name: 'Start funded research' })
const openBrief = (page: Page) => page.getByRole('button', { name: 'Open Brief', exact: true })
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
            /\/(creative-flow-pilot|creative-flow-live-resources|creative-flow-live-ask|creative-flow-resources|native-resources|explore)(\/|$)/u.test(
              path,
            )
          const mockResearchRequest =
            path.endsWith('/research/qualified') ||
            (path.endsWith('/mission') && sessionStorage.getItem('pilot-research-mission') === '1')
          if ((direct || mockResearchRequest) && depth === layers.length) return network(input, init)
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

function nativeCatalog(route: Route) {
  return route.fulfill({
    json: {
      observedAt: '2026-12-16T00:00:00.000Z',
      resources: [
        {
          id: '00000000-0000-4000-8000-000000000314',
          tool: 'codex',
          state: 'active',
          owner: {
            id: '00000000-0000-4000-8000-000000000315',
            label: 'Fictional catalog owner',
            isYou: false,
            isMember: true,
          },
          mine: null,
        },
      ],
      nextCursor: null,
      complete: true,
      notReported: ['sessions', 'assignments', 'models', 'efforts', 'capacity', 'readiness', 'signIn', 'accounts'],
    },
  })
}

function liveBinding(route: Route, changed: boolean) {
  const connected = changed ? '00000000-0000-4000-8000-000000000316' : resource
  return route.fulfill({
    json: {
      mode: 'live',
      projectId: primary,
      selectionRevision: changed ? '2:0' : '1:0',
      connectedResourceId: connected,
      resources: [
        {
          resourceId: connected,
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

function liveAskReplay(
  route: Route,
  attempts: { key: string | undefined; body: string | null }[],
  accepted: Map<string, string | null>,
  disabled: boolean,
) {
  const request = route.request()
  expect(request.method()).toBe('POST')
  const attempt = { key: request.headers()['idempotency-key'], body: request.postData() }
  attempts.push(attempt)
  if (disabled)
    return route.fulfill({
      status: 404,
      json: {
        code: 'not_found',
        message: 'Creative Flow pilot unavailable',
        retry: 'never',
        requestId: '00000000-0000-4000-8000-000000000317',
      },
    })
  if (!attempt.key) return route.fulfill({ status: 400 })
  if (!accepted.has(attempt.key)) {
    accepted.set(attempt.key, attempt.body)
    return route.abort()
  }
  expect(attempt.body).toBe(accepted.get(attempt.key))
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

function pausableRead() {
  let hold: Promise<void> | undefined
  return {
    wait: () => hold,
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

async function fixture(context: BrowserContext, initial: Mode = 'exact', subject = actor) {
  const { user, accessToken, session } = sessionFor(subject)
  const state = { mode: initial, bindingChanged: false }
  const accepted = new Map<string, string | null>()
  const pilotRead = pausableRead()
  const bindingRead = pausableRead()
  const reads: string[] = []
  const creative: string[] = []
  const catalogReads: string[] = []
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
      await pilotRead.wait()
      return pilotResponse(route, state.mode, subject, accessToken)
    }
    if (pathname.endsWith('/native-resources')) {
      catalogReads.push(pathname)
      return nativeCatalog(route)
    }
    if (pathname.endsWith('/creative-flow-live-resources')) {
      creative.push(pathname)
      await bindingRead.wait()
      return liveBinding(route, state.bindingChanged)
    }
    if (pathname.endsWith('/creative-flow-live-ask'))
      return liveAskReplay(route, attempts, accepted, state.mode === 'missing')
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
    catalogReads,
    attempts,
    accepted,
    outside,
    switchBinding: () => {
      state.bindingChanged = true
    },
    respond: (next: Mode) => {
      state.mode = next
    },
    pause: pilotRead.pause,
    pauseBinding: bindingRead.pause,
  }
}

async function denied(page: Page) {
  await expect(resources(page)).toBeVisible()
  await deniedWork(page)
}

async function ordinaryResources(page: Page) {
  await expect(resources(page)).toHaveAttribute('aria-current', 'page')
  await expect(catalogRow(page)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Owner API funding' })).toBeVisible()
  await expect(page.getByText(/purchased API balance are unverified/)).toBeVisible()
  await expect(binding(page)).toHaveCount(0)
  await expect(page.getByText('Fixture credits', { exact: true })).toHaveCount(0)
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
  await expect(draft(page)).toHaveValue('')
  await expect(page.getByText('Fictional Finch draft', { exact: true })).toBeVisible()
  expect(api.outside).toEqual([])
})

test('Resources catalog stays mounted while Creator funding is pending, allowed and revoked', async ({
  context,
  page,
}) => {
  const api = await fixture(context)
  const admit = api.pause()
  const path = `/api/v1/projects/${primary}`
  await page.goto(`/p/${primary}/resources?work=lost&vision=off`)
  await ordinaryResources(page)
  expect(api.reads).toEqual([`${path}/creative-flow-pilot`])
  expect(api.catalogReads).toEqual([`${path}/native-resources`])
  expect(api.creative).toEqual([])

  admit()
  await expect(binding(page)).toBeVisible()
  await expect(page.getByText('Fixture credits', { exact: true })).toBeVisible()
  expect(api.creative).toEqual([`${path}/creative-flow-live-resources`])

  const revoke = api.pause()
  api.respond('denied')
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(() => api.reads.length).toBe(2)
  await ordinaryResources(page)
  const refusal = page.waitForResponse(
    (response) => response.url().endsWith('/creative-flow-pilot') && response.status() === 403,
  )
  revoke()
  await refusal
  await ordinaryResources(page)
  expect(api.catalogReads).toEqual([`${path}/native-resources`])
  expect(api.creative).toEqual([`${path}/creative-flow-live-resources`])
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

async function sendTeam(page: Page, words: string) {
  await page.getByRole('radio', { name: 'Message team' }).check()
  await draft(page).fill(words)
  await page.getByRole('button', { name: 'Send to team' }).click()
  await expect(draft(page)).toHaveValue('')
  await expect(page.getByText(words, { exact: true })).toBeVisible()
}

test('a structured pilot-disabled 404 keeps the original unanswered Ask for recovery', async ({ context, page }) => {
  const api = await fixture(context)
  const words = 'Fictional held Finch draft'
  const retry = page.getByRole('button', { name: 'Retry live OpenAI Ask' })
  await page.goto(work(primary, conversation))
  await draft(page).fill(words)
  await ask(page).click()
  await expect(retry).toBeEnabled()
  const original = api.attempts[0]
  expect(original?.key).toBeTruthy()
  expect(api.accepted.size).toBe(1)

  // Studio still holds a successful scope read when the server closes the pilot before receipt lookup.
  api.respond('missing')
  const refusal = page.waitForResponse(
    (response) => response.url().endsWith('/creative-flow-live-ask') && response.status() === 404,
  )
  const scopeRefusal = page.waitForResponse(
    (response) => response.url().endsWith('/creative-flow-pilot') && response.status() === 404,
  )
  await retry.click()
  await refusal
  await scopeRefusal
  await expect(page.getByText(/^Not confirmed/)).toBeVisible()
  await expect(retry).toHaveCount(0)
  await deniedWork(page)
  await expect(draft(page)).toHaveValue(words)
  expect(api.attempts).toEqual([original, original])

  await page.reload()
  await expect(draft(page)).toHaveValue(words)
  await expect(retry).toHaveCount(0)
  await deniedWork(page)
  expect(api.attempts).toHaveLength(2)
  await page.goto(work(primary, otherConversation))
  await sendTeam(page, 'Fictional team message while the pilot is disabled')
  expect(api.attempts).toHaveLength(2)

  api.respond('exact')
  api.switchBinding()
  await page.goto(work(primary, conversation))
  const currentBinding = page.waitForResponse(
    (response) => response.url().endsWith('/creative-flow-live-resources') && response.ok(),
  )
  await page.reload()
  expect(await (await currentBinding).json()).toMatchObject({ selectionRevision: '2:0' })
  await expect(retry).toBeEnabled()
  const receipt = page.waitForResponse(
    (response) => response.url().endsWith('/creative-flow-live-ask') && response.status() === 202,
  )
  await retry.click()
  expect(await (await receipt).json()).toMatchObject({
    message: { id: '00000000-0000-4000-8000-000000000312', text: words },
    reply: { id: '00000000-0000-4000-8000-000000000313' },
  })
  await expect(draft(page)).toHaveValue('')
  expect(api.attempts).toEqual([original, original, original])
  expect(api.accepted.size).toBe(1)

  await sendTeam(page, 'Fictional ordinary team message after recovery')
  expect(api.attempts).toHaveLength(3)
  expect(api.outside).toEqual([])
})

test('a same-page focus refresh restores held Ask Retry without dispatching', async ({ context, page }) => {
  const api = await fixture(context)
  await page.setViewportSize({ width: 390, height: 844 })
  const words = 'Fictional held Finch draft'
  const retry = page.getByRole('button', { name: 'Retry live OpenAI Ask' })
  await page.goto(work(primary, conversation))
  await draft(page).fill(words)
  await ask(page).click()
  await expect(retry).toBeEnabled()
  const original = api.attempts[0]
  expect(original?.key).toBeTruthy()

  api.respond('missing')
  const deniedScope = page.waitForResponse(
    (response) => response.url().endsWith('/creative-flow-pilot') && response.status() === 404,
  )
  await retry.click()
  await deniedScope
  await expect(page.getByText(/^Not confirmed/)).toBeVisible()
  await expect(retry).toHaveCount(0)
  expect(api.attempts).toEqual([original, original])

  api.respond('exact')
  const release = api.pause()
  const restoredScope = page.waitForResponse(
    (response) => response.url().endsWith('/creative-flow-pilot') && response.status() === 200,
  )
  const timeOrigin = await page.evaluate(() => performance.timeOrigin)
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(() => api.reads.length).toBe(3)
  await expect(retry).toHaveCount(0)
  expect(api.attempts).toEqual([original, original])
  release()
  const restored = await restoredScope
  expect(restored.headers()['cache-control']).toBe('private, no-store')
  expect(await restored.json()).toEqual(scopes.exact)
  await expect(retry).toBeEnabled()
  await expect(draft(page)).toHaveValue(words)
  await draft(page).press('Enter')
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin)
  expect(api.attempts).toEqual([original, original])

  await retry.click()
  await expect(draft(page)).toHaveValue('')
  expect(api.attempts).toEqual([original, original, original])
  expect(api.accepted.size).toBe(1)
  expect(api.outside).toEqual([])
})

const researchWords = 'Where should fictional Finch hand its work back?'
const researchBrief = '00000000-0000-4000-8000-0000000000ad'
const researchPath = `/api/v1/conversations/${conversation}/research/qualified`
const researchRetry = (page: Page) => page.getByRole('button', { name: 'Retry original research request' })

function researchResponse(route: Route) {
  return route.fulfill({
    status: 202,
    json: {
      scope: { conversationId: conversation, briefDecisionId: researchBrief },
      message: {
        id: '00000000-0000-4000-8000-000000000321',
        seq: 95,
        author: 'member',
        actorId: actor,
        name: 'Fictional member',
        text: researchWords,
        at: '2026-12-16T00:00:00.000Z',
        withdrawn: null,
        ask: null,
        replyTo: null,
      },
      input: {
        id: '00000000-0000-4000-8000-000000000322',
        interactionContract: 'automatic_v1',
        contractVersion: 1,
        state: 'recorded',
        effect: 'none',
      },
      task: {
        projectId: primary,
        taskId: '00000000-0000-4000-8000-000000000323',
        commandId: '00000000-0000-4000-8000-000000000324',
        goalId: '00000000-0000-4000-8000-000000000325',
        attemptId: '00000000-0000-4000-8000-000000000326',
        kind: 'research',
        stage: 'admitted',
        cursor: '1',
        goalRevision: 1,
        authorityEpoch: 1,
        contextSourceId: '00000000-0000-4000-8000-000000000327',
      },
    },
  })
}

async function researchFixture(context: BrowserContext) {
  const api = await fixture(context)
  const posts: { key: string | undefined; body: string | null }[] = []
  const accepted = new Map<string, string | null>()
  const response = pausableRead()
  const selection = { denied: false, brief: researchBrief, executor: 'original' }
  await context.route(`**/api/v1/projects/${primary}/mission*`, (route) => {
    const current = mission(1)
    if (!current.mission) throw new Error('Expected the fictional accepted Brief')
    return route.fulfill({ json: { ...current, mission: { ...current.mission, decisionId: selection.brief } } })
  })
  await context.route(`**${researchPath}`, async (route) => {
    const req = route.request()
    expect(req.method()).toBe('POST')
    const attempt = { key: req.headers()['idempotency-key'], body: req.postData() }
    posts.push(attempt)
    await response.wait()
    if (selection.denied)
      return route.fulfill({
        status: 403,
        json: {
          code: 'forbidden',
          message: 'Creative Flow pilot unavailable',
          retry: 'never',
          requestId: '00000000-0000-4000-8000-000000000317',
        },
      })
    if (selection.brief !== researchBrief || selection.executor !== 'original')
      return route.fulfill({
        status: 503,
        json: {
          code: 'native_capability_unavailable',
          message: 'No research runtime can use the current Work Research approval',
          retry: 'never',
          requestId: '00000000-0000-4000-8000-000000000317',
        },
      })
    if (!attempt.key) return route.fulfill({ status: 400 })
    if (!accepted.has(attempt.key)) {
      accepted.set(attempt.key, attempt.body)
      return route.abort()
    }
    expect(attempt.body).toBe(accepted.get(attempt.key))
    return researchResponse(route)
  })
  return {
    api,
    posts,
    accepted,
    pauseResponse: response.pause,
    select: (brief: string, executor: 'original' | 'replacement') => {
      selection.brief = brief
      selection.executor = executor
    },
    deny: (next: boolean) => {
      selection.denied = next
    },
  }
}

for (const width of [1440, 390]) {
  test.describe(`Work Brief handoff at ${String(width)}px`, () => {
    const phone = width === 390
    test.use({ viewport: { width, height: 900 }, hasTouch: phone })

    test('opens the accepted Brief and keeps the Work draft without sending', async ({ context, page }) => {
      const { api, posts } = await researchFixture(context)
      const accepted = mission(1).mission
      if (!accepted) throw new Error('Expected the fictional accepted Brief')
      await page.goto(work(primary, conversation))
      await draft(page).fill(researchWords)
      await expect(research(page)).toBeEnabled()
      if (phone) await openBrief(page).tap()
      else await openBrief(page).click()
      await expect(page.locator('.mission').getByText(accepted.statement, { exact: true })).toBeVisible()
      expect(posts).toEqual([])
      expect(api.attempts).toEqual([])

      await page.goBack()
      await expect(draft(page)).toHaveValue(researchWords)
      await expect(openBrief(page)).toBeVisible()
      expect(posts).toEqual([])
      expect(api.outside).toEqual([])
    })
  })
}

async function refuseNextResearchHold(page: Page) {
  await page.evaluate(() => {
    const descriptor = Object.getOwnPropertyDescriptor(Storage.prototype, 'setItem')
    const original: unknown = descriptor?.value
    if (!descriptor || typeof original !== 'function') throw new Error('Storage.setItem is unavailable')
    Storage.prototype.setItem = function (key, value) {
      if (this === sessionStorage && key.startsWith('sophia.held.v1:') && key.includes('qualified-work-research-v1')) {
        Object.defineProperty(Storage.prototype, 'setItem', descriptor)
        throw new DOMException('Fictional research hold storage failure', 'QuotaExceededError')
      }
      Reflect.apply(original, this, [key, value])
    }
  })
}

test.describe('one-use Research storage recovery', () => {
  test.skip(process.env.VITE_SOPHIA_CREATIVE_FLOW_RESEARCH_ONE_USE !== '1', 'Uses the one-use pilot build flag')

  test('a never-sent draft can start once after storage recovers', async ({ context, page }) => {
    const { posts, accepted } = await researchFixture(context)
    await page.goto(work(primary, conversation))
    await draft(page).fill(researchWords)
    await expect(research(page)).toBeEnabled()
    await refuseNextResearchHold(page)
    await research(page).click()
    await expect(page.getByRole('alert').filter({ hasText: /research.*(sent|request)/i })).toBeVisible()
    expect(posts).toHaveLength(0)
    await expect(draft(page)).toHaveValue(researchWords)
    await expect(research(page)).toBeEnabled()
    await expect(
      page.getByText('Research wasn’t sent because this tab couldn’t save the request. You can try again.'),
    ).toBeVisible()

    await nav(page).getByRole('link', { name: 'Studio', exact: true }).click()
    await page.goBack()
    await expect(draft(page)).toHaveValue(researchWords)
    expect(posts).toHaveLength(0)
    await research(page).click()
    const check = page.getByRole('button', { name: 'Check original request', exact: true })
    await expect(check).toBeVisible()
    expect(posts).toHaveLength(1)
    expect(accepted.size).toBe(1)
    await page.reload()
    await expect(check).toBeVisible()
    await expect(research(page)).toHaveCount(0)
    await expect(researchRetry(page)).toHaveCount(0)
    expect(posts).toHaveLength(1)
  })

  test('a restored older claim keeps its key and blocks fresh admission', async ({ context, page }) => {
    const { posts } = await researchFixture(context)
    await page.goto(work(primary, conversation))
    await draft(page).fill(researchWords)
    await expect(research(page)).toBeEnabled()
    await refuseNextResearchHold(page)
    await research(page).click()
    await expect(
      page.getByText('Research wasn’t sent because this tab couldn’t save the request. You can try again.'),
    ).toBeVisible()
    const slot =
      'sophia.held.v1:' + JSON.stringify([actor, 'talk', primary, 'qualified-work-research-v1', conversation])
    const original = JSON.stringify({
      key: '00000000-0000-4000-8000-000000000398',
      args: { question: 'An earlier fictional request.', briefDecisionId: researchBrief },
    })
    await page.evaluate(({ key, value }) => sessionStorage.setItem(key, value), { key: slot, value: original })
    await research(page).click()
    await expect(page.getByRole('button', { name: 'Check original request', exact: true })).toBeVisible()
    await expect(research(page)).toHaveCount(0)
    await expect(researchRetry(page)).toHaveCount(0)
    expect(await page.evaluate((key) => sessionStorage.getItem(key), slot)).toBe(original)
    expect(posts).toHaveLength(0)
  })
})

test('a pre-lookup pilot refusal keeps an accepted funded Research request for recovery', async ({ context, page }) => {
  const { api, posts, accepted, deny } = await researchFixture(context)
  await page.goto(work(primary, conversation))
  await draft(page).fill(researchWords)
  await research(page).click()
  await expect(researchRetry(page)).toBeEnabled()
  const original = posts[0]
  expect(original?.key).toBeTruthy()
  expect(original?.body).toBe(JSON.stringify({ question: researchWords, briefDecisionId: researchBrief }))
  expect(accepted.size).toBe(1)

  deny(true)
  api.respond('subject')
  const refusal = page.waitForResponse((response) => response.url().endsWith(researchPath) && response.status() === 403)
  await researchRetry(page).click()
  await refusal
  await expect(research(page)).toHaveCount(0)
  await expect(researchRetry(page)).toHaveCount(0)
  await expect(draft(page)).toHaveValue(researchWords)
  expect(posts).toEqual([original, original])

  await page.reload()
  await deniedWork(page)
  await expect(draft(page)).toHaveValue(researchWords)
  expect(posts).toHaveLength(2)
  deny(false)
  api.respond('exact')
  const restored = page.waitForResponse((response) => response.url().endsWith('/creative-flow-pilot') && response.ok())
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await restored
  await expect(researchRetry(page)).toBeEnabled()
  expect(posts).toHaveLength(2)
  await researchRetry(page).click()
  await expect(draft(page)).toHaveValue('')
  await expect(page.getByRole('link', { name: 'Open research task' })).toBeVisible()
  expect(posts).toEqual([original, original, original])
  expect(accepted.size).toBe(1)
  await sendTeam(page, 'Fictional ordinary team message after Research recovery')
  expect(posts).toHaveLength(3)
  expect(api.outside).toEqual([])
})

test('a new Brief and executor cannot replace the held Research key or payload', async ({ context, page }) => {
  const { api, posts, accepted, select } = await researchFixture(context)
  await page.goto(work(primary, conversation))
  await draft(page).fill(researchWords)
  await research(page).click()
  await expect(researchRetry(page)).toBeEnabled()
  const original = posts[0]

  const newer = '00000000-0000-4000-8000-000000000328'
  select(newer, 'replacement')
  await page.evaluate(() => sessionStorage.setItem('pilot-research-mission', '1'))
  const brief = page.waitForResponse(
    (response) => new URL(response.url()).pathname === `/api/v1/projects/${primary}/mission` && response.ok(),
  )
  await page.reload()
  expect(await (await brief).json()).toMatchObject({ mission: { decisionId: newer } })
  await expect(researchRetry(page)).toBeEnabled()
  expect(posts).toHaveLength(1)

  const unavailable = page.waitForResponse(
    (response) => response.url().endsWith(researchPath) && response.status() === 503,
  )
  const refreshed = page.waitForResponse((response) => response.url().endsWith('/creative-flow-pilot') && response.ok())
  await researchRetry(page).click()
  await unavailable
  await refreshed
  await expect(researchRetry(page)).toBeEnabled()
  await expect(draft(page)).toHaveValue(researchWords)
  expect(posts).toEqual([original, original])
  expect(accepted.size).toBe(1)

  select(researchBrief, 'original')
  await page.reload()
  await expect(researchRetry(page)).toBeEnabled()
  expect(posts).toHaveLength(2)
  await researchRetry(page).click()
  await expect(page.getByRole('link', { name: 'Open research task' })).toBeVisible()
  expect(posts).toEqual([original, original, original])
  expect(accepted.size).toBe(1)
  expect(api.outside).toEqual([])
})

test('a different signed Research subject cannot resume the previous subject’s request', async ({ context, page }) => {
  const { api, posts } = await researchFixture(context)
  await page.goto(work(primary, conversation))
  await draft(page).fill(researchWords)
  await research(page).click()
  await expect(researchRetry(page)).toBeEnabled()
  const hasResearchHold = () =>
    page.evaluate(() =>
      Object.keys(sessionStorage).some(
        (key) => key.startsWith('sophia.held.v1:') && key.includes('qualified-work-research-v1'),
      ),
    )
  await expect.poll(hasResearchHold).toBe(true)

  const other = sessionFor(outsider)
  await context.route('**/synthetic-auth/auth/v1/user', (route) => route.fulfill({ json: other.user }))
  await context.route('**/synthetic-auth/auth/v1/token', (route) => route.fulfill({ json: other.session }))
  await context.route('**/creative-flow-pilot', (route) => {
    expect(route.request().headers().authorization === `Bearer ${other.accessToken}`).toBe(true)
    return route.fulfill({ status: 403 })
  })
  await page.evaluate((session) => localStorage.setItem('sb-127-auth-token', JSON.stringify(session)), other.session)
  await page.reload()
  await expect(draft(page)).toHaveValue('')
  await deniedWork(page)
  await expect(researchRetry(page)).toHaveCount(0)
  await expect.poll(hasResearchHold).toBe(false)
  expect(posts).toHaveLength(1)
  expect(api.outside).toEqual([])
})

test('a fresh funded Research refusal leaves ordinary team Send available', async ({ context, page }) => {
  const { api, posts, accepted, deny } = await researchFixture(context)
  await page.goto(work(primary, conversation))
  await draft(page).fill(researchWords)
  await expect(research(page)).toBeEnabled()
  deny(true)
  await research(page).click()
  await expect(page.getByRole('alert')).toHaveText('Creative Flow pilot unavailable')
  await expect(researchRetry(page)).toHaveCount(0)
  await expect(draft(page)).toHaveValue(researchWords)
  expect(posts).toHaveLength(1)
  expect(accepted.size).toBe(0)
  await sendTeam(page, 'Fictional ordinary message after fresh Research refusal')
  expect(posts).toHaveLength(1)
  expect(api.outside).toEqual([])
})

async function refreshDuringResearch(page: Page, api: Awaited<ReturnType<typeof fixture>>) {
  const expected = api.reads.length + 1
  const resume = api.pause()
  const restored = page.waitForResponse((response) => response.url().endsWith('/creative-flow-pilot') && response.ok())
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(() => api.reads.length).toBe(expected)
  await deniedWork(page)
  await expect(researchRetry(page)).toHaveCount(0)
  resume()
  expect(await (await restored).json()).toEqual(scopes.exact)
}

const researchSending = (page: Page) => page.getByRole('button', { name: 'Starting research…' })
const researchTask = (page: Page) => page.getByRole('link', { name: 'Open research task' })
const hasHeldResearch = (page: Page) =>
  page.evaluate(() =>
    Object.keys(sessionStorage).some(
      (key) => key.startsWith('sophia.held.v1:') && key.includes('qualified-work-research-v1'),
    ),
  )

test('a pending Research recovery settles visibly after a scope refresh and preserves later edits', async ({
  context,
  page,
}) => {
  const { api, posts, accepted, pauseResponse } = await researchFixture(context)
  await page.goto(work(primary, conversation))
  await draft(page).fill(researchWords)
  await research(page).click()
  await expect(researchRetry(page)).toBeEnabled()
  const original = posts[0]
  expect(original?.key).toBeTruthy()

  const release = pauseResponse()
  await researchRetry(page).click()
  await expect.poll(() => posts.length).toBe(2)
  const later = 'Fictional later edit while the receipt is pending'
  await draft(page).fill(later)
  await refreshDuringResearch(page, api)
  await expect.soft(researchSending(page)).toBeDisabled({ timeout: 1_500 })
  await expect.soft(researchRetry(page)).toHaveCount(0, { timeout: 1_500 })
  expect(posts).toEqual([original, original])

  release()
  await expect(researchTask(page)).toBeVisible()
  await expect(researchRetry(page)).toHaveCount(0)
  await expect(draft(page)).toHaveValue(later)
  await expect.poll(() => hasHeldResearch(page)).toBe(false)
  expect(posts).toEqual([original, original])
  expect(accepted.size).toBe(1)
  expect(api.outside).toEqual([])
})

test('a fresh definitive Research refusal settles after refresh before a new unanswered request', async ({
  context,
  page,
}) => {
  const { api, posts, accepted, deny, pauseResponse } = await researchFixture(context)
  await page.goto(work(primary, conversation))
  await draft(page).fill(researchWords)
  await expect(research(page)).toBeEnabled()
  deny(true)
  const release = pauseResponse()
  await research(page).click()
  await expect.poll(() => posts.length).toBe(1)
  const refused = posts[0]
  await refreshDuringResearch(page, api)
  await expect.soft(researchSending(page)).toBeDisabled({ timeout: 1_500 })
  await expect.soft(researchRetry(page)).toHaveCount(0, { timeout: 1_500 })
  release()

  await expect(page.getByRole('alert')).toHaveText('Creative Flow pilot unavailable')
  await expect(researchRetry(page)).toHaveCount(0)
  await expect(draft(page)).toHaveValue(researchWords)
  await expect.poll(() => hasHeldResearch(page)).toBe(false)
  expect(accepted.size).toBe(0)

  deny(false)
  await research(page).click()
  await expect(researchRetry(page)).toBeEnabled()
  const original = posts[1]
  expect(original?.key).toBeTruthy()
  expect(original?.key).not.toBe(refused?.key)
  await expect.poll(() => hasHeldResearch(page)).toBe(true)
  await page.reload()
  await expect(researchRetry(page)).toBeEnabled()
  expect(posts).toEqual([refused, original])
  await researchRetry(page).click()
  await expect(researchTask(page)).toBeVisible()
  await expect(draft(page)).toHaveValue('')
  expect(posts).toEqual([refused, original, original])
  expect(accepted.size).toBe(1)
  expect(api.outside).toEqual([])
})

test('switching Work conversations leaves a pending Research request on its original key', async ({
  context,
  page,
}) => {
  const { api, posts, accepted, pauseResponse } = await researchFixture(context)
  await page.goto(work(primary, conversation))
  await draft(page).fill(researchWords)
  const release = pauseResponse()
  await research(page).click()
  await expect.poll(() => posts.length).toBe(1)
  const original = posts[0]

  const list = page.getByRole('region', { name: 'All conversations' })
  await list.getByRole('button', { name: /What makes a report worth reading/ }).click()
  await deniedWork(page)
  await expect(researchRetry(page)).toHaveCount(0)
  await list.getByRole('button', { name: /Short or long briefs/ }).click()
  await expect(researchSending(page)).toBeDisabled()
  await expect(researchRetry(page)).toHaveCount(0)
  expect(posts).toEqual([original])

  release()
  await expect(researchRetry(page)).toBeEnabled()
  await expect.poll(() => hasHeldResearch(page)).toBe(true)
  await researchRetry(page).click()
  await expect(researchTask(page)).toBeVisible()
  expect(posts).toEqual([original, original])
  expect(accepted.size).toBe(1)
  expect(api.outside).toEqual([])
})

async function holdAskPreflight(page: Page, api: Awaited<ReturnType<typeof fixture>>, words: string) {
  await page.goto(work(primary, conversation))
  await draft(page).fill(words)
  await expect(ask(page)).toBeEnabled()
  const release = api.pauseBinding()
  const expected = api.creative.length + 1
  await ask(page).click()
  await expect.poll(() => api.creative.length).toBe(expected)
  return release
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
]) {
  test(`late preflight after scope denial sends zero Ask POSTs at ${viewport.width}px`, async ({ context, page }) => {
    const api = await fixture(context)
    await page.setViewportSize(viewport)
    const words = 'Fictional draft awaiting a binding check'
    const release = await holdAskPreflight(page, api, words)

    api.respond('denied')
    const refusal = page.waitForResponse(
      (response) => response.url().endsWith('/creative-flow-pilot') && response.status() === 403,
    )
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await refusal
    await deniedWork(page)
    release()
    await expect(page.getByText('Live Work access couldn’t be confirmed. Your draft is still here.')).toBeVisible()
    await expect(draft(page)).toHaveValue(words)
    expect(api.attempts).toEqual([])

    api.respond('exact')
    await page.reload()
    await expect(draft(page)).toHaveValue(words)
    await expect(ask(page)).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Retry live OpenAI Ask' })).toHaveCount(0)
    expect(api.attempts).toEqual([])
    expect(
      await page.evaluate(() =>
        (window.appFixture?.asked ?? []).filter((request) => request.startsWith('POST /api/v1/conversations/')),
      ),
    ).toEqual([])
    expect(api.outside).toEqual([])
  })
}

test('reloading during an undispatched Ask preflight keeps only the draft', async ({ context, page }) => {
  const api = await fixture(context)
  const words = 'Fictional draft before a reload'
  const release = await holdAskPreflight(page, api, words)
  await page.reload()
  release()
  await expect(draft(page)).toHaveValue(words)
  await expect(ask(page)).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Retry live OpenAI Ask' })).toHaveCount(0)
  expect(api.attempts).toEqual([])
  expect(api.outside).toEqual([])
})

test('switching Work conversations cancels an Ask preflight under the same signed grant', async ({ context, page }) => {
  const api = await fixture(context)
  const words = 'Fictional draft before switching threads'
  const release = await holdAskPreflight(page, api, words)
  const list = page.getByRole('region', { name: 'All conversations' })
  await list.getByRole('button', { name: /What makes a report worth reading/ }).click()
  await expect(page.getByRole('heading', { name: 'What makes a report worth reading?' })).toBeVisible()
  release()
  await deniedWork(page)
  await list.getByRole('button', { name: /Short or long briefs/ }).click()
  await expect(draft(page)).toHaveValue(words)
  await expect(ask(page)).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Retry live OpenAI Ask' })).toHaveCount(0)
  expect(api.reads).toHaveLength(1)
  expect(api.attempts).toEqual([])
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
  await resources(page).click()
  await ordinaryResources(page)
  expect(api.catalogReads).toEqual([`/api/v1/projects/${secondary}/native-resources`])
  expect(api.creative).toEqual([])
  expect(api.outside).toEqual([])
})

async function deniedWork(page: Page) {
  await expect(ask(page)).toHaveCount(0)
  await expect(research(page)).toHaveCount(0)
  await expect(openBrief(page)).toHaveCount(0)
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
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/p/${primary}/resources?work=lost&vision=off`)
  await expect(page.locator('h1.project-name:visible')).toContainText('Fixture project')
  await ordinaryResources(page)
  expect(api.catalogReads).toEqual([`/api/v1/projects/${primary}/native-resources`])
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

const buildPath = `/build-review/${primary}/${resource}/${otherConversation}/${conversation}`
const buildEvidence = `/api/v1/projects/${primary}/explore/sessions/${resource}/handoff/${otherConversation}/verifications/source-evidence`
const buildTarget = {
  returnId: conversation,
  exportId: '00000000-0000-4000-8000-000000000404',
  exportSha256: 'a'.repeat(64),
  repository: 'fictional/creator-pilot',
  repositoryId: '42',
  candidateSha: 'b'.repeat(40),
  pullRequestNumber: 7,
  mergeSha: 'c'.repeat(40),
  deploymentReference: 'https://fictional.example.test/releases/7',
  deployedSha: 'c'.repeat(40),
}
const buildObservation = [
  ['Role and scenario', 'Fictional creator reviewing a Build return'],
  ['Expected behavior', 'Show the fictional release'],
  ['Observed behavior', 'The fictional release matched'],
] as const
const buildSourceDraft = [
  ['Observed export manifest SHA-256', 'd'.repeat(64)],
  ['Reviewed candidate commit', buildTarget.candidateSha],
  ['Reviewed merge commit', buildTarget.mergeSha],
  ['Retained evidence ID', resource],
  ['Retained evidence SHA-256', 'e'.repeat(64)],
  ['Supplementary evidence URL (optional)', 'https://fictional.example.test/checks/7'],
] as const
const buildDeploymentDraft = [
  ['Mapped source commit', buildTarget.mergeSha],
  ['Observed deployed commit', buildTarget.deployedSha],
  ['Observed deployment URL', buildTarget.deploymentReference],
  ['Evidence URL (optional)', 'https://fictional.example.test/checks/7'],
] as const

const saveBuild = (page: Page) => page.getByRole('button', { name: 'Save verification' })
const buildUnavailable = (page: Page) => page.getByRole('heading', { name: 'Build review is unavailable' })

async function buildFixture(context: BrowserContext, kind: 'source_review' | 'deployed_app' = 'source_review') {
  const api = await fixture(context)
  const traffic: string[] = []
  let revision = 4
  await context.route(
    (url) => url.pathname === buildEvidence,
    (route) => {
      const method = route.request().method()
      traffic.push(method)
      if (method !== 'GET') return route.fulfill({ status: 409 })
      return route.fulfill({ json: { revision, kind, target: buildTarget } })
    },
  )
  return {
    api,
    traffic,
    advanceRevision: () => {
      revision++
    },
  }
}

async function changeBuildGrant(page: Page, api: Awaited<ReturnType<typeof fixture>>, refresh: 'focus' | 'periodic') {
  const next = api.reads.length + 1
  const release = api.pause()
  if (refresh === 'periodic') await page.clock.runFor(60_001)
  else await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(() => api.reads.length).toBe(next)
  await expect(buildUnavailable(page)).toBeVisible()
  await expect(saveBuild(page)).toHaveCount(0)
  await expect(page.getByLabel('Observed behavior')).toHaveCount(0)
  return release
}

for (const refresh of ['focus', 'periodic'] as const) {
  test(`an ordinary Build verification draft survives a signed ${refresh} refresh`, async ({ context, page }) => {
    const source = refresh === 'focus'
    const { api, traffic } = await buildFixture(context, source ? 'source_review' : 'deployed_app')
    const fields = [...buildObservation, ...(source ? buildSourceDraft : buildDeploymentDraft)]
    if (refresh === 'periodic') await page.clock.install()
    await page.goto(buildPath)
    await page.getByLabel('Outcome').selectOption('passed')
    const merge = page.getByLabel('Reviewed merge relationship')
    if (source) await merge.selectOption('candidate_ancestor')
    for (const [label, value] of fields) await page.getByLabel(label, { exact: true }).fill(value)
    await expect(saveBuild(page)).toBeEnabled()
    const before = [...traffic]
    const release = await changeBuildGrant(page, api, refresh)
    expect(traffic).toEqual(before)
    release()
    await expect(page.getByLabel('Outcome')).toHaveValue('passed')
    if (source) await expect(merge).toHaveValue('candidate_ancestor')
    for (const [label, value] of fields) await expect(page.getByLabel(label, { exact: true })).toHaveValue(value)
    await expect(saveBuild(page)).toBeEnabled()
    expect(traffic.every((method) => method === 'GET')).toBe(true)
    expect(api.outside).toEqual([])
  })
}

async function respondToBuildRefresh(page: Page, api: Awaited<ReturnType<typeof fixture>>, mode: Mode) {
  const release = await changeBuildGrant(page, api, 'focus')
  const reply = page.waitForResponse((response) => response.url().endsWith('/creative-flow-pilot'))
  api.respond(mode)
  release()
  return reply
}

test('a denied Build grant hides the draft and a new review revision cannot restore it', async ({ context, page }) => {
  const { api, traffic, advanceRevision } = await buildFixture(context)
  await page.goto(buildPath)
  const observed = page.getByLabel('Observed behavior')
  const value = 'Fictional observation on the first revision'
  await observed.fill(value)
  const before = [...traffic]
  expect((await respondToBuildRefresh(page, api, 'denied')).status()).toBe(403)
  await expect(buildUnavailable(page)).toBeVisible()
  expect(traffic).toEqual(before)
  await respondToBuildRefresh(page, api, 'exact')
  await expect(observed).toHaveValue(value)

  advanceRevision()
  await respondToBuildRefresh(page, api, 'exact')
  await expect(observed).toHaveValue('')
  await expect(saveBuild(page)).toBeDisabled()
  expect(traffic.every((method) => method === 'GET')).toBe(true)
  expect(api.outside).toEqual([])
})

test('a changed approved Work conversation cannot inherit a Build verification draft', async ({ context, page }) => {
  const { api, traffic } = await buildFixture(context)
  await page.goto(buildPath)
  const observed = page.getByLabel('Observed behavior')
  await observed.fill('Fictional observation under the original tuple')
  await respondToBuildRefresh(page, api, 'alternateConversation')
  await expect(observed).toHaveValue('')
  await respondToBuildRefresh(page, api, 'exact')
  await expect(observed).toHaveValue('')
  expect(traffic.every((method) => method === 'GET')).toBe(true)
  expect(api.outside).toEqual([])
})

test('a signed full-transfer review keeps its own draft and defers evidence during focus refresh', async ({
  context,
  page,
}) => {
  const { api, traffic } = await buildFixture(context)
  const transferId = '00000000-0000-4000-8000-000000000405'
  const fullEvidence = buildEvidence.replace(
    /\/verifications\/source-evidence$/u,
    `/transfers/${transferId}/returns/${conversation}/verification`,
  )
  const target = {
    ...buildTarget,
    format: 'full_transfer_v1',
    transferId,
    transferSha256: 'a'.repeat(64),
    approvalId: otherConversation,
    versionId: resource,
    baseRef: 'refs/heads/main',
    seedCommit: 'f'.repeat(40),
    implementationRef: 'refs/heads/fictional/review',
  }
  await context.route(
    (url) => url.pathname === fullEvidence,
    (route) => {
      traffic.push(route.request().method())
      return route.fulfill({ json: { kind: 'source_review', revision: 6, target } })
    },
  )
  await page.goto(`${buildPath}/transfers/${transferId}`)
  await expect(page.getByRole('heading', { name: 'Full-transfer source review' })).toBeVisible()
  await page.getByLabel('Outcome').selectOption('blocked')
  await page.getByLabel('Retained evidence ID').fill(resource)
  const before = [...traffic]
  const release = await changeBuildGrant(page, api, 'focus')
  expect(traffic).toEqual(before)
  release()
  await expect(page.getByLabel('Outcome')).toHaveValue('blocked')
  await expect(page.getByLabel('Retained evidence ID')).toHaveValue(resource)
  expect(traffic.every((method) => method === 'GET')).toBe(true)
  expect(api.creative).toEqual([])
  expect(api.outside).toEqual([])
})

const questionPage = '/interactive-work-question.html'
const questionText = 'Fictional held Finch draft'
const openQuestion = (page: Page) => page.getByRole('button', { name: 'Ask Sophia about B1 in Work' })
const question = (page: Page) => page.getByRole('textbox', { name: 'Your question' })
const retryQuestion = (page: Page) => page.getByRole('button', { name: 'Retry Send' })
const freshQuestion = (page: Page) => page.getByRole('button', { name: 'Send question' })
const questionHold = (page: Page) =>
  page.evaluate(() =>
    Object.keys(sessionStorage).filter(
      (key) => key.startsWith('sophia.held.v1:') && key.includes('interactive-work-question'),
    ),
  )

async function workQuestionFixture(context: BrowserContext) {
  const api = await fixture(context)
  const posts: { key: string | undefined; body: string | null; path: string }[] = []
  const accepted = new Map<string, string | null>()
  let status: 403 | 404 | undefined
  await context.route(
    (url) => url.pathname === `/api/v1/projects/${primary}/conversations`,
    (route) =>
      route.fulfill({
        json: wireList(
          [
            {
              id: conversation,
              title: 'Fictional Work',
              summary: null,
              lastAt: '2026-12-16T00:00:00.000Z',
              contributors: [],
              sophia: true,
              openQuestions: 0,
              output: null,
            },
          ],
          {},
          { lastShown: false, viewer: false, admin: false },
        ),
      }),
  )
  await context.route(
    (url) => url.pathname.endsWith('/work-question'),
    (route) => {
      const req = route.request()
      if (req.method() === 'GET') return route.fulfill({ json: { available: true } })
      posts.push({ key: req.headers()['idempotency-key'], body: req.postData(), path: new URL(req.url()).pathname })
      if (!status) return liveAskReplay(route, [], accepted, false)
      api.respond(status === 403 ? 'denied' : 'missing')
      return route.fulfill({
        status,
        json: {
          code: status === 403 ? 'forbidden' : 'not_found',
          message: 'Creative Flow pilot unavailable',
          retry: 'never',
          requestId: '00000000-0000-4000-8000-000000000431',
        },
      })
    },
  )
  return {
    api,
    posts,
    accepted,
    refuse: (next?: 403 | 404) => {
      status = next
    },
  }
}

async function startWorkQuestion(page: Page) {
  await page.goto(questionPage)
  await openQuestion(page).click()
  await page.getByLabel('Existing Work conversation').selectOption(conversation)
  await question(page).fill(questionText)
  await freshQuestion(page).click()
}

for (const status of [403, 404] as const) {
  test(`an unanswered interactive Work question keeps its key after pilot ${status}`, async ({ page, context }) => {
    const { api, posts, accepted, refuse } = await workQuestionFixture(context)
    await startWorkQuestion(page)
    await expect(retryQuestion(page)).toBeEnabled()
    const original = posts[0]
    expect(original?.key).toBeTruthy()
    expect(accepted.size).toBe(1)

    refuse(status)
    await retryQuestion(page).click()
    await expect.poll(() => posts.length).toBe(2)
    await expect.soft(openQuestion(page)).toHaveCount(0, { timeout: 1_500 })
    await expect
      .poll(async () => {
        const [address] = await questionHold(page)
        if (!address) return null
        return page.evaluate((key) => {
          const saved: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null')
          return saved
        }, address)
      })
      .toMatchObject({ key: original?.key, sending: false })
    expect(posts).toEqual([original, original])

    refuse()
    api.respond('exact')
    await page.reload()
    await openQuestion(page).click()
    await expect(question(page)).toHaveValue(questionText)
    await expect(retryQuestion(page)).toBeEnabled()
    expect(posts).toEqual([original, original])
    await retryQuestion(page).click()
    await expect.poll(() => questionHold(page)).toEqual([])
    expect(posts).toEqual([original, original, original])
    expect(accepted.size).toBe(1)
    expect(api.outside).toEqual([])
  })
}

async function refreshQuestionGrant(page: Page, api: Awaited<ReturnType<typeof fixture>>, mode: Mode) {
  const response = page.waitForResponse((reply) => reply.url().endsWith('/creative-flow-pilot'))
  api.respond(mode)
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await response
}

async function switchQuestionAccount(page: Page, session: string) {
  await page.evaluate((value) => localStorage.setItem('sb-127-auth-token', value), session)
  await page.goto(questionPage)
  await openQuestion(page).click()
}

async function keepLaterQuestionEdit(page: Page, text: string) {
  const [held] = await questionHold(page)
  expect(held).toBeTruthy()
  await page.evaluate(
    ({ address, words }) => {
      const draftKey = address?.replace('sophia.held.v1:', 'sophia.drafts.v1:')
      const saved: unknown = draftKey ? JSON.parse(sessionStorage.getItem(draftKey) ?? 'null') : null
      if (!draftKey || typeof saved !== 'object' || saved === null) throw new Error('Expected the original test draft')
      sessionStorage.setItem(draftKey, JSON.stringify({ ...saved, text: words, editId: crypto.randomUUID() }))
    },
    { address: held, words: text },
  )
}

test('interactive Work question recovery stays bound to its destination, revision and account', async ({
  page,
  context,
}) => {
  const { api, posts, accepted } = await workQuestionFixture(context)
  await startWorkQuestion(page)
  await expect(retryQuestion(page)).toBeEnabled()
  const original = posts[0]
  const originalSession = await page.evaluate(() => localStorage.getItem('sb-127-auth-token'))
  if (!originalSession) throw new Error('Expected the original fictional session')
  const later = 'Fictional later edit in the original viewed revision'
  await keepLaterQuestionEdit(page, later)

  await refreshQuestionGrant(page, api, 'alternateConversation')
  await expect(retryQuestion(page)).toBeDisabled()
  await refreshQuestionGrant(page, api, 'exact')
  await expect(retryQuestion(page)).toBeEnabled()
  expect(posts).toEqual([original])

  await page.goto(`${questionPage}?revision=other`)
  await openQuestion(page).click()
  await expect(question(page)).toHaveValue('')
  await expect(retryQuestion(page)).toHaveCount(0)

  const otherSession = sessionFor(outsider)
  await context.route('**/creative-flow-pilot', (route) =>
    route.request().headers().authorization === `Bearer ${otherSession.accessToken}`
      ? route.fulfill({
          headers: { 'cache-control': 'private, no-store' },
          json: { ...scopes.exact, actorId: outsider },
        })
      : route.fallback(),
  )
  await switchQuestionAccount(page, JSON.stringify(otherSession.session))
  await expect(question(page)).toHaveValue('')
  await expect(retryQuestion(page)).toHaveCount(0)
  expect(posts).toEqual([original])

  await switchQuestionAccount(page, originalSession)
  await expect(question(page)).toHaveValue(questionText)
  await retryQuestion(page).click()
  await expect.poll(() => questionHold(page)).toEqual([])
  await expect(question(page)).toHaveValue(later)
  expect(posts).toEqual([original, original])
  expect(accepted.size).toBe(1)
  expect(api.outside).toEqual([])
})

test('a fresh interactive Work question refusal clears its key and keeps its unsent draft', async ({
  context,
  page,
}) => {
  const { api, posts, accepted, refuse } = await workQuestionFixture(context)
  refuse(403)
  await startWorkQuestion(page)
  await expect(page.getByRole('alert')).toHaveText(/Work didn’t accept the question/)
  await expect(retryQuestion(page)).toHaveCount(0)
  await expect(question(page)).toHaveValue(questionText)
  expect(await questionHold(page)).toEqual([])
  expect(posts).toHaveLength(1)
  expect(accepted.size).toBe(0)
  expect(api.outside).toEqual([])
})

async function pauseQuestionReply(page: Page) {
  const arrived = Promise.withResolvers<void>()
  const pending = Promise.withResolvers<void>()
  await page.route(
    (url) => url.pathname.endsWith('/work-question'),
    async (route) => {
      if (route.request().method() === 'POST') {
        arrived.resolve()
        await pending.promise
      }
      await route.fallback()
    },
  )
  return { arrived: arrived.promise, release: pending.resolve }
}

async function reopenPendingQuestion(page: Page, api: Awaited<ReturnType<typeof fixture>>, by: 'close' | 'refresh') {
  if (by === 'close') {
    await question(page).press('Escape')
    await expect(question(page)).toHaveCount(0)
    await openQuestion(page).click()
  } else {
    const resume = api.pause()
    const grant = page.waitForResponse((response) => response.url().endsWith('/creative-flow-pilot'))
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await expect(question(page)).toHaveCount(0)
    resume()
    await grant
  }
  await expect(question(page)).toHaveValue(questionText)
}

for (const by of ['close', 'refresh'] as const) {
  for (const result of ['receipt', 'refusal'] as const) {
    test(`an interactive Work question settles after sheet ${by} with a delayed ${result}`, async ({
      page,
      context,
    }) => {
      const { api, posts, accepted, refuse } = await workQuestionFixture(context)
      if (result === 'receipt') {
        await startWorkQuestion(page)
        await expect(retryQuestion(page)).toBeEnabled()
      } else {
        refuse(403)
      }
      const pending = await pauseQuestionReply(page)
      if (result === 'receipt') await retryQuestion(page).click()
      else await startWorkQuestion(page)
      await pending.arrived

      await reopenPendingQuestion(page, api, by)
      await expect.soft(retryQuestion(page)).toHaveCount(0, { timeout: 1_000 })
      await expect.soft(page.getByRole('button', { name: 'Checking and sending…' })).toBeDisabled({ timeout: 1_000 })
      const later = by === 'refresh' ? 'Fictional later edit while the Work question response is pending' : undefined
      if (later) await keepLaterQuestionEdit(page, later)
      const reply = page.waitForResponse(
        (response) => response.url().endsWith('/work-question') && response.request().method() === 'POST',
      )
      pending.release()
      expect((await reply).status()).toBe(result === 'receipt' ? 202 : 403)

      await expect.poll(() => questionHold(page)).toEqual([])
      await expect(retryQuestion(page)).toHaveCount(0)
      await expect(question(page)).toHaveValue(later ?? (result === 'receipt' ? '' : questionText))
      await expect(question(page)).toBeEditable()
      if (result === 'refusal') await expect(page.getByRole('alert')).toHaveText(/Work didn’t accept the question/)
      expect(posts).toEqual(result === 'receipt' ? [posts[0], posts[0]] : [posts[0]])
      expect(accepted.size).toBe(result === 'receipt' ? 1 : 0)
      expect(api.outside).toEqual([])
    })
  }
}

test('reloading during an interactive Work question POST permits explicit original-key recovery', async ({
  page,
  context,
}) => {
  const { api, posts, accepted } = await workQuestionFixture(context)
  const recorded = Promise.withResolvers<(typeof posts)[number]>()
  const dropReply = Promise.withResolvers<void>()
  let intercepted = false
  await page.route(
    (url) => url.pathname.endsWith('/work-question'),
    async (route) => {
      const request = route.request()
      if (request.method() !== 'POST' || intercepted) return route.fallback()
      intercepted = true
      const key = request.headers()['idempotency-key']
      if (!key) throw new Error('Expected the original Work question key')
      const body = request.postData()
      accepted.set(key, body)
      recorded.resolve({ key, body, path: new URL(request.url()).pathname })
      await dropReply.promise
      return route.abort()
    },
  )
  await startWorkQuestion(page)
  const original = await recorded.promise
  await expect(page.getByRole('button', { name: 'Checking and sending…' })).toBeDisabled()
  await page.reload()
  dropReply.resolve()
  await openQuestion(page).click()
  await expect(question(page)).toHaveValue(questionText)
  await expect(retryQuestion(page)).toBeEnabled()
  expect(posts).toEqual([])

  await retryQuestion(page).click()
  await expect.poll(() => questionHold(page)).toEqual([])
  expect(posts).toEqual([original])
  expect(accepted.size).toBe(1)
  expect(api.outside).toEqual([])
})

async function openQuestionDraft(page: Page) {
  await page.goto(questionPage)
  await openQuestion(page).click()
  await page.getByLabel('Existing Work conversation').selectOption(conversation)
  return question(page)
}

for (const reopen of ['close', 'refresh'] as const) {
  test(`an interactive Work question keeps the caret and inserted text across sheet ${reopen}`, async ({
    context,
    page,
  }) => {
    const { api, posts } = await workQuestionFixture(context)
    const field = await openQuestionDraft(page)
    const expected = 'Can Finch check this?'
    await field.fill('Can Finch check?')
    await field.press('End')
    await field.press('ArrowLeft')
    await field.pressSequentially(' this', { delay: 85 })
    await expect.soft(field).toHaveValue(expected, { timeout: 1_000 })
    expect
      .soft(await field.evaluate((input) => (input instanceof HTMLTextAreaElement ? input.selectionStart : null)))
      .toBe(expected.length - 1)

    if (reopen === 'close') {
      await field.press('Escape')
      await expect(field).toHaveCount(0)
      await openQuestion(page).click()
    } else {
      const release = api.pause()
      const refreshed = page.waitForResponse((response) => response.url().endsWith('/creative-flow-pilot'))
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
      await expect(field).toHaveCount(0)
      release()
      await refreshed
    }
    await expect.soft(field).toHaveValue(expected, { timeout: 1_000 })
    await page.reload()
    await openQuestion(page).click()
    await expect(field).toHaveValue(expected, { timeout: 1_000 })
    expect(posts).toEqual([])
    expect(api.outside).toEqual([])
  })
}

test('an interactive Work question saves every rapid keystroke through page reload', async ({ context, page }) => {
  const { api, posts } = await workQuestionFixture(context)
  const field = await openQuestionDraft(page)
  const expected = 'Fictional draft typed quickly'
  await field.pressSequentially(expected)
  await expect.soft(field).toHaveValue(expected, { timeout: 1_000 })
  await field.press('Escape')
  await openQuestion(page).click()
  await expect.soft(field).toHaveValue(expected, { timeout: 1_000 })
  await page.reload()
  await openQuestion(page).click()
  await expect(field).toHaveValue(expected, { timeout: 1_000 })
  expect(posts).toEqual([])
  expect(api.outside).toEqual([])
})

async function prototypeRefreshFixture(context: BrowserContext) {
  const api = await fixture(context)
  const traffic: string[] = []
  const reads: Record<string, unknown> = {
    mission: { ...mission(prototypeBrief.revision), mission: prototypeBrief },
    preflight: rootQuote,
    'revision-preflight': {
      state: 'target_ready',
      bindingSha256: childQuote.bindingSha256,
      binding: {
        projectId: primary,
        actorId: actor,
        lineageRevision: 1,
        brief: rootBrief,
        briefSourceReleases: [{ releaseId: resource, sourceId: rootBrief.sourceId, sha256: rootBrief.sha256 }],
        parent,
        feedback: prototypeFeedback,
        feedbackBodySha256: createHash('sha256').update(prototypeFeedback.text).digest('hex'),
      },
      admission: { state: 'unavailable', reason: 'child_execution_authority_unavailable' },
    },
    'revision-quote': childQuote,
  }
  await context.route(
    (url) =>
      url.pathname.startsWith('/api/v1/projects/') &&
      /\/(?:mission|native-interactive-runs|explore)(?:\/|$)/u.test(url.pathname),
    (route) => {
      const request = route.request()
      const name = new URL(request.url()).pathname.split('/').at(-1) ?? ''
      traffic.push(`${request.method()} ${name}`)
      return name in reads ? route.fulfill({ json: reads[name] }) : route.fulfill({ status: 409 })
    },
  )
  return { api, traffic }
}

const prototypeDisclosure = (page: Page) => page.getByRole('button', { name: 'Prototype from Brief', exact: true })
const rootTerms = (page: Page) => page.getByRole('checkbox', { name: 'Use these terms for one run', exact: true })
const revisionTerms = (page: Page) =>
  page.getByRole('checkbox', { name: 'Use these terms for one revision', exact: true })
const revisionReview = (page: Page) => page.getByRole('region', { name: 'Finch B2 revision', exact: true })
const chooseFeedback = (page: Page) => page.getByRole('button', { name: 'Check revision terms', exact: true })
const postTraffic = (traffic: string[]) => traffic.filter((item) => item.startsWith('POST '))
const refreshPilot = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))

async function openPrototypeIntent(page: Page) {
  await page.goto('/prototype-refresh.html')
  await prototypeDisclosure(page).click()
  await rootTerms(page).check()
  await chooseFeedback(page).click()
  await revisionTerms(page).check()
}

async function holdPrototypeRefresh(page: Page, api: Awaited<ReturnType<typeof fixture>>) {
  const next = api.reads.length + 1
  const release = api.pause()
  await refreshPilot(page)
  await expect.poll(() => api.reads.length).toBe(next)
  await expect(prototypeDisclosure(page)).toHaveCount(0)
  await expect(revisionReview(page)).toHaveCount(0)
  await expect(page.getByText(prototypeFeedback.text, { exact: true })).toHaveCount(0)
  return release
}

test('same pilot refresh restores Prototype intent and requires fresh explicit consent', async ({ context, page }) => {
  const { api, traffic } = await prototypeRefreshFixture(context)
  await openPrototypeIntent(page)
  const original = [...traffic]
  expect(postTraffic(original)).toEqual(['POST revision-preflight', 'POST revision-quote'])
  const release = await holdPrototypeRefresh(page, api)
  expect.soft(traffic).toEqual(original)
  release()

  await expect.soft(prototypeDisclosure(page)).toHaveAttribute('aria-expanded', 'true')
  await expect.soft(chooseFeedback(page)).toHaveAttribute('aria-current', 'true')
  await expect(rootTerms(page)).toBeVisible()
  await expect(rootTerms(page)).not.toBeChecked()
  await expect(page.getByRole('button', { name: 'Start interactive prototype' })).toBeDisabled()
  await expect(revisionReview(page).getByText(prototypeFeedback.text, { exact: true })).toBeVisible()
  await expect(revisionTerms(page)).toHaveCount(0)
  expect(postTraffic(traffic)).toEqual(postTraffic(original))
  expect(traffic.filter((item) => item === 'GET preflight')).toHaveLength(2)

  await revisionReview(page).getByRole('button', { name: 'Check again' }).click()
  await expect(revisionTerms(page)).toBeVisible()
  await expect(revisionTerms(page)).not.toBeChecked()
  await expect(page.getByRole('button', { name: 'Start Finch B2 revision' })).toBeDisabled()
  expect(postTraffic(traffic)).toEqual([...postTraffic(original), 'POST revision-preflight', 'POST revision-quote'])
  expect(api.outside).toEqual([])
})

for (const mode of ['denied', 'alternateConversation', 'changed targets'] as const) {
  test(`Prototype refresh clears the open terms and selection after ${mode}`, async ({ context, page }) => {
    const { api, traffic } = await prototypeRefreshFixture(context)
    await openPrototypeIntent(page)
    const original = [...traffic]
    const release = await holdPrototypeRefresh(page, api)
    if (mode === 'changed targets') await page.getByRole('button', { name: 'Change fixture Brief and B1' }).click()
    else api.respond(mode)
    const refreshed = page.waitForResponse((response) => response.url().endsWith('/creative-flow-pilot'))
    release()
    expect((await refreshed).status()).toBe(mode === 'denied' ? 403 : 200)
    if (mode === 'denied') {
      await expect(prototypeDisclosure(page)).toHaveCount(0)
      await expect(chooseFeedback(page)).toHaveCount(0)
      api.respond('exact')
      await refreshPilot(page)
    } else {
      await expect(prototypeDisclosure(page)).toHaveAttribute('aria-expanded', 'false')
      if (mode === 'alternateConversation') {
        const originalScope = await holdPrototypeRefresh(page, api)
        api.respond('exact')
        originalScope()
      }
    }
    await expect(prototypeDisclosure(page)).toHaveAttribute('aria-expanded', 'false')
    await expect(chooseFeedback(page)).toBeVisible()
    await expect(chooseFeedback(page)).not.toHaveAttribute('aria-current', 'true')
    await expect(revisionReview(page)).toHaveCount(0)
    expect(traffic).toEqual(original)
    expect(api.outside).toEqual([])
  })
}

async function servePrototypeReports(
  context: BrowserContext,
  traffic: string[],
  sourceRead: ReturnType<typeof pausableRead>,
) {
  const { artifactId, title, input } = prototypeResearch
  const path = `/api/v1/artifacts/${artifactId}/versions`
  await context.route(
    (url) => url.pathname === path,
    async (route) => {
      traffic.push('GET report-versions')
      await sourceRead.wait()
      return route.fulfill({
        json: [
          {
            id: input.versionId,
            artifactId,
            projectId: primary,
            parentId: null,
            sourceId: input.sourceId,
            sourceHash: input.sha256,
            versionNumber: 1,
            state: 'stable',
            previewId: null,
            format: 'markdown',
            exportEditability: 'source_editable',
            title,
            trigger: { kind: 'research', taskId: resource },
          },
        ],
      })
    },
  )
  await context.route(
    (url) => url.pathname === `${path}/${input.versionId}/sources`,
    async (route) => {
      traffic.push('GET report-sources')
      await sourceRead.wait()
      return route.fulfill({
        json: {
          sources: [input.citationA, input.citationB].map((sourceId) => ({
            sourceId,
            title,
            kind: 'input',
            provider: null,
            url: null,
            coverage: null,
            originHttpStatus: null,
            limitations: [],
            mime: 'text/markdown',
            retrievedAt: null,
          })),
        },
      })
    },
  )
}

async function allowPrototypeResearch(context: BrowserContext, traffic: string[]) {
  const { input } = prototypeResearch
  const sourceRead = pausableRead()
  const gate = pausableRead()
  await servePrototypeReports(context, traffic, sourceRead)
  await context.route(
    (url) => url.pathname.endsWith('/sourced-eligibility'),
    async (route) => {
      traffic.push(`${route.request().method()} sourced-eligibility`)
      expect(route.request().postDataJSON()).toEqual({ grantId: rootQuote.resource.grantId, sourcedInput: input })
      await gate.wait()
      return route.fulfill({ json: { eligible: true } })
    },
  )
  return { pauseSources: sourceRead.pause, pauseEligibility: gate.pause }
}

test('sourced Prototype terms reopen after a periodic pilot refresh without automatically posting eligibility', async ({
  context,
  page,
}) => {
  const { api, traffic } = await prototypeRefreshFixture(context)
  await allowPrototypeResearch(context, traffic)
  await page.clock.install()
  await page.goto('/prototype-refresh.html')
  await page.getByRole('button', { name: 'Use fixture Research' }).click()
  await prototypeDisclosure(page).click()
  const eligible = page.getByText('Research is eligible for these terms.', { exact: true })
  await expect(eligible).toBeVisible()
  await rootTerms(page).check()

  const next = api.reads.length + 1
  const release = api.pause()
  await page.clock.runFor(60_001)
  await expect.poll(() => api.reads.length).toBe(next)
  await expect(prototypeDisclosure(page)).toHaveCount(0)
  expect(postTraffic(traffic)).toEqual(['POST sourced-eligibility'])
  release()

  await expect(prototypeDisclosure(page)).toHaveAttribute('aria-expanded', 'true')
  await expect(rootTerms(page)).toBeVisible()
  await expect(rootTerms(page)).not.toBeChecked()
  await expect(eligible).toHaveCount(0)
  const checkResearch = page.getByRole('button', { name: 'Check Research again', exact: true })
  await expect(checkResearch).toBeEnabled()
  expect(postTraffic(traffic)).toEqual(['POST sourced-eligibility'])
  await checkResearch.click()
  await expect(eligible).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start interactive prototype' })).toBeDisabled()
  expect(postTraffic(traffic)).toEqual(['POST sourced-eligibility', 'POST sourced-eligibility'])
  expect(api.outside).toEqual([])
})

async function observePrototypeStarts(context: BrowserContext) {
  const starts: { key: string | null; body: unknown }[] = []
  await context.route(
    (url) => url.pathname.endsWith('/native-interactive-runs'),
    async (route) => {
      starts.push({ key: await route.request().headerValue('idempotency-key'), body: route.request().postDataJSON() })
      return route.fulfill({
        status: 202,
        json: {
          id: resource,
          projectId: primary,
          actorId: actor,
          taskId: otherConversation,
          goalId: conversation,
          attemptId: secondary,
          stage: 'admitted',
          termsId: rootQuote.termsId,
          brief: rootBrief,
          resource: rootQuote.resource,
        },
      })
    },
  )
  return starts
}

test('Q19 overlaps the quote and exact Research reads, then sends one explicitly consented start', async ({
  context,
  page,
}) => {
  const { traffic } = await prototypeRefreshFixture(context)
  const sourceFixture = await allowPrototypeResearch(context, traffic)
  const quote = pausableRead()
  const releaseQuote = quote.pause()
  const releaseSources = sourceFixture.pauseSources()
  await context.route(
    (url) => url.pathname.endsWith('/native-interactive-runs/preflight'),
    async (route) => {
      traffic.push('GET preflight')
      await quote.wait()
      return route.fulfill({ json: rootQuote })
    },
  )
  const starts = await observePrototypeStarts(context)

  await page.goto('/prototype-refresh.html')
  await page.getByRole('button', { name: 'Use fixture Research' }).click()
  await prototypeDisclosure(page).click()
  try {
    await expect
      .poll(() => traffic.slice().sort(), { timeout: 2_500 })
      .toEqual(['GET preflight', 'GET report-sources', 'GET report-versions'])
  } finally {
    releaseSources()
    releaseQuote()
  }
  await expect(page.getByText('Research is eligible for these terms.', { exact: true })).toBeVisible()
  expect(starts).toEqual([])

  const releaseFinal = sourceFixture.pauseSources()
  await rootTerms(page).check()
  const start = page.getByRole('button', { name: 'Start interactive prototype', exact: true })
  await start.click()
  try {
    await expect.poll(() => traffic.filter((item) => item.startsWith('GET report-')).length).toBe(4)
    expect(postTraffic(traffic)).toEqual(['POST sourced-eligibility'])
    expect(starts).toEqual([])
  } finally {
    releaseFinal()
  }
  await expect.poll(() => starts.length).toBe(1)
  expect(starts[0]).toMatchObject({
    key: expect.any(String),
    body: { termsId: rootQuote.termsId, grantId: rootQuote.resource.grantId, sourcedInput: prototypeResearch.input },
  })
  expect(postTraffic(traffic)).toEqual(['POST sourced-eligibility', 'POST sourced-eligibility'])
})

const prototypeEligible = (page: Page) => page.getByText('Research is eligible for these terms.', { exact: true })
const startPrototype = (page: Page) => page.getByRole('button', { name: 'Start interactive prototype', exact: true })

async function choosePrototypeResearch(page: Page) {
  await page.goto('/prototype-refresh.html')
  await page.getByRole('button', { name: 'Use fixture Research' }).click()
  await prototypeDisclosure(page).click()
  await expect(prototypeEligible(page)).toBeVisible()
}

for (const mode of ['exact', 'denied', 'alternateConversation'] as const) {
  test(`Q19 stops final sourced Prototype authorization on ${mode} refresh without replay`, async ({
    context,
    page,
  }) => {
    const { api, traffic } = await prototypeRefreshFixture(context)
    const sourceFixture = await allowPrototypeResearch(context, traffic)
    const starts = await observePrototypeStarts(context)
    await choosePrototypeResearch(page)

    const finishEligibility = sourceFixture.pauseEligibility()
    await rootTerms(page).check()
    await startPrototype(page).click()
    await expect.poll(() => postTraffic(traffic).length).toBe(2)
    const finishPilot = await holdPrototypeRefresh(page, api)
    api.respond(mode)
    const readback = page.waitForResponse((response) => response.url().endsWith('/creative-flow-pilot'))
    finishEligibility()
    finishPilot()
    expect((await readback).status()).toBe(mode === 'denied' ? 403 : 200)

    if (mode === 'denied') {
      await expect(prototypeDisclosure(page)).toHaveCount(0)
    } else {
      await expect(prototypeDisclosure(page)).toHaveAttribute('aria-expanded', mode === 'exact' ? 'true' : 'false')
    }
    expect(starts).toEqual([])
    expect(postTraffic(traffic)).toEqual(['POST sourced-eligibility', 'POST sourced-eligibility'])

    if (mode !== 'exact') return
    await expect(rootTerms(page)).not.toBeChecked()
    await page.getByRole('button', { name: 'Check Research again', exact: true }).click()
    await expect(prototypeEligible(page)).toBeVisible()
    await expect(startPrototype(page)).toBeDisabled()
    expect(starts).toEqual([])
    await rootTerms(page).check()
    await startPrototype(page).click()
    await expect.poll(() => starts.length).toBe(1)
    expect(starts[0]?.body).toMatchObject({ sourcedInput: prototypeResearch.input, termsId: rootQuote.termsId })
    expect(postTraffic(traffic)).toHaveLength(4)
    expect(api.outside).toEqual([])
  })
}

test('Q19 stops final sourced Prototype authorization when the viewed Brief changes', async ({ context, page }) => {
  const { api, traffic } = await prototypeRefreshFixture(context)
  const sourceFixture = await allowPrototypeResearch(context, traffic)
  const starts = await observePrototypeStarts(context)
  await choosePrototypeResearch(page)
  const finishEligibility = sourceFixture.pauseEligibility()
  await rootTerms(page).check()
  await startPrototype(page).click()
  await expect.poll(() => postTraffic(traffic).length).toBe(2)
  await page.getByRole('button', { name: 'Change fixture Brief and B1' }).click()
  await expect(
    page.getByText('The quote belongs to a different Brief. Review the current Brief and check again.'),
  ).toBeVisible()
  finishEligibility()
  await expect(rootTerms(page)).toHaveCount(0)
  expect(starts).toEqual([])
  expect(postTraffic(traffic)).toHaveLength(2)
  expect(api.outside).toEqual([])
})
