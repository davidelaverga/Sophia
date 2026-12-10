// The signed-in Studio's Resources, from A51's catalog (INC01-DES-002, docs/plans/inc01-resources-service-adapter.md),
// behind its own read flag, VITE_SOPHIA_NATIVE_RESOURCES, off by default. The app itself (fixtures/app.tsx, its own
// synthetic Auth answered here), its project's reads answered in the page (`work=lost`), and the catalog read answered by
// this check in the page, wrapping the page's fetch: synthetic pages, no account, host, tool or service read.
// Every page loads with `vision=off`: the fixture servers set the vision flag, which shows every view; off, the views are
// what production shows (docs/plans/prod-honesty.md), so only the read flag decides Resources.
// Off (the default build, on the checks' own server): no Resources in the project's views and no catalog read at all.
// On: a build of the same app with the flag set, on a server each worker owns (REC01-F01): started by that worker on a
// port the system assigns, ready only while that same process serves the flagged build, and stopped with every process
// it started, never another worker's. Its whole start is under one deadline that also stops it, so a stalled answer
// never outlives the hook, and a failure to stop it is said, never read as gone (REC01-F02). Resources in the views, read as the signed-in account, refused at once on a 404.
// UX iteration 001: the project settled (its reads answered, its call joined through the fixtures' fake LiveKit), the
// call's switches in reach over the sheet, and a final 401's Sign in again, which only a press starts: this device's
// sign-out, the sign-in at the same address, a failure said with the person still in, no row shown again and no call
// joined again. Auth, API, room and devices are all synthetic, answered in the page or by this check.
import { spawn, type ChildProcess } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'
import type { ConversationList, NativeStaticDesignPreflight } from '@sophia/contracts'

const OFF = 'http://127.0.0.1:5198'
/** The synthetic Auth service the app's build names (vite.app.config.ts), answered here: whichever server serves. */
const AUTH = 'http://127.0.0.1:5198/synthetic-auth'
const SESSION_KEY = 'sb-127-auth-token'
const PROJECT = '00000000-0000-4000-8000-0000000000aa'
const DAVIDE = { id: '00000000-0000-4000-8000-00000000d001', email: 'davide@sophia.test' }
const T = '2026-11-12T14:00:00.000Z'

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

/** A synthetic session, unsigned, for Davide: only this check's synthetic Auth ever sees it. */
function session() {
  const exp = Math.floor(Date.now() / 1000) + 24 * 3600
  const claims = { sub: DAVIDE.id, email: DAVIDE.email, role: 'authenticated', aud: 'authenticated', exp }
  return {
    access_token: `${part({ alg: 'none', typ: 'JWT' })}.${part({ ...claims, is_anonymous: false })}.synthetic`,
    refresh_token: `synthetic-refresh-${DAVIDE.id}`,
    token_type: 'bearer',
    expires_in: 24 * 3600,
    expires_at: exp,
    user: {
      id: DAVIDE.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: DAVIDE.email,
      is_anonymous: false,
      app_metadata: { provider: 'email' },
      user_metadata: {},
      created_at: '2026-10-01T00:00:00Z',
    },
  }
}

/** One synthetic catalog page, Davide's own Codex and a teammate's Claude Code. */
const PAGE = {
  observedAt: T,
  resources: [
    {
      id: '10000000-0000-4000-8000-000000000001',
      tool: 'codex',
      state: 'active',
      owner: { id: DAVIDE.id, label: 'Davide', isYou: true, isMember: true },
      mine: {
        connection: { state: 'linked', expired: false },
        host: { state: 'active', helloOk: true, helloConflict: false, lastSeenAt: T, secondsSinceSeen: 120 },
        recordedQualification: { state: 'none', operations: [], qualifiedAt: null, expiresAt: null },
      },
    },
    {
      id: '10000000-0000-4000-8000-000000000002',
      tool: 'claude',
      state: 'active',
      owner: { id: '00000000-0000-4000-8000-00000000e001', label: 'Luis', isYou: false, isMember: true },
      mine: null,
    },
  ],
  nextCursor: null,
  complete: true,
  notReported: ['sessions', 'assignments', 'models', 'efforts', 'capacity', 'readiness', 'signIn', 'accounts'],
}

const PROJECT_API = `/api/v1/projects/${PROJECT}`
const DESIGN_PATH = `${PROJECT_API}/native-static-designs/preflight`
const CONVERSATIONS_PATH = `${PROJECT_API}/conversations`
const designReady = {
  state: 'ready',
  brief: { revision: 3, decisionId: PAGE.resources[0]?.id ?? '', sourceId: PROJECT, sha256: 'b'.repeat(64) },
  resource: {
    grantId: PROJECT,
    resourceId: PROJECT,
    label: 'Fixture research executor',
    routeId: 'research-sol-medium-v1',
    capUsd: '1.250000',
    currency: 'USD',
    payerLabel: 'Fixture owner API account',
  },
  termsId: 'a'.repeat(64),
} satisfies NativeStaticDesignPreflight
const conversationsRead = {
  projectId: PROJECT,
  conversations: [],
  more: false,
  policy: null,
  capability: { state: 'enabled', write: true, moderate: false, ask: 'unavailable', askReason: 'grant_expired' },
} satisfies ConversationList
type ChoiceResponses = Record<string, { status: number; body: unknown }>
const choiceResponses = (ready: boolean): ChoiceResponses => ({
  [DESIGN_PATH]: ready ? { status: 200, body: designReady } : { status: 404, body: {} },
  [CONVERSATIONS_PATH]: { status: 200, body: ready ? conversationsRead : { projectId: PROJECT, conversations: [] } },
})

declare global {
  interface Window {
    catalogAsked?: { path: string; subject: string | null }[]
    resourceChoiceRequests?: { method: string; path: string; authenticated: boolean }[]
    /** How the catalog is answered now: a page, a 404 or a 401, each body never ending when refused. */
    catalogMode?: Mode
  }
}

type Mode = 'page' | 'empty' | 'refuse' | 'unauthorized'

/**
 * The page's catalog reads, answered in the page as `mode` says (changed later through `window.catalogMode`); every
 * other request goes to the app's own fetch. The app's fixture installs its fetch layers as it starts, each reading
 * `window.fetch` to call the one under it: each read hands it the layer under it, never itself, so the project's own
 * reads are answered as the fixture answers them and the project settles; only the catalog's path is answered here.
 */
async function answerCatalog(context: BrowserContext, mode: Mode, choices: ChoiceResponses = {}) {
  await context.addInitScript(
    ([body, how, declared]) => {
      const asked: { path: string; subject: string | null }[] = []
      window.catalogAsked = asked
      window.catalogMode = how
      const choiceRequests: NonNullable<Window['resourceChoiceRequests']> = []
      window.resourceChoiceRequests = choiceRequests
      const layers: (typeof fetch)[] = [window.fetch.bind(window)]
      const pages = { page: body, empty: { ...body, resources: [] } }
      const answer = (url: URL, init?: RequestInit) => {
        const token = new Headers(init?.headers).get('authorization')?.split('.')[1] ?? ''
        let subject: string | null = null
        try {
          const claims: unknown = JSON.parse(atob(token.replaceAll('-', '+').replaceAll('_', '/')))
          const sub: unknown = typeof claims === 'object' && claims !== null ? Reflect.get(claims, 'sub') : null
          subject = typeof sub === 'string' ? sub : null
        } catch {
          subject = null
        }
        asked.push({ path: url.pathname + url.search, subject })
        const now = window.catalogMode ?? 'page'
        if (now === 'refuse' || now === 'unauthorized') {
          const status = now === 'refuse' ? 404 : 401
          return Promise.resolve(new Response(new ReadableStream({ start() {} }), { status }))
        }
        return Promise.resolve(Response.json(pages[now]))
      }
      const observe = (input: RequestInfo | URL, init?: RequestInit) => {
        const fromRequest = input instanceof Request
        const url = new URL(fromRequest ? input.url : input, window.location.href)
        const options = fromRequest ? { headers: input.headers, method: input.method, ...init } : init
        const method = (options?.method ?? 'GET').toUpperCase()
        const choice = declared[url.pathname]
        if (choice || (url.pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(method))) {
          const authenticated = new Headers(options?.headers).get('authorization')?.startsWith('Bearer ') === true
          choiceRequests.push({ method, path: url.pathname, authenticated })
        }
        return { url, choice }
      }
      /** The fetch as read at `depth`: the catalog answered, anything else the layer under it. */
      const at =
        (depth: number): typeof fetch =>
        (input, init) => {
          const { url, choice } = observe(input, init)
          if (url.pathname.endsWith('/native-resources')) return answer(url, init)
          if (choice) return Promise.resolve(Response.json(choice.body, { status: choice.status }))
          const under = layers[depth - 1] ?? layers[0]
          return under ? under(input, init) : Promise.reject(new Error('no fetch'))
        }
      Object.defineProperty(window, 'fetch', {
        configurable: true,
        get: () => at(layers.length),
        set: (next: typeof fetch) => {
          layers.push(next)
        },
      })
    },
    [PAGE, mode, choices] as const,
  )
}

/**
 * The synthetic Auth service, as this check answers it: a renewal gives Davide's session again (so a refused read is
 * the API's, never a session that ended by itself), a sign-out is answered or refused, anything else is not found.
 * Each sign-out's scope is kept.
 */
async function auth(context: BrowserContext, logoutStatus = 204) {
  const logouts: string[] = []
  await context.route(`${AUTH}/**`, (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/auth/v1/logout')) {
      logouts.push(url.searchParams.get('scope') ?? 'none')
      return route.fulfill({ status: logoutStatus, json: logoutStatus === 204 ? {} : { code: logoutStatus } })
    }
    if (url.pathname.endsWith('/auth/v1/token')) return route.fulfill({ json: session() })
    return route.fulfill({ status: 404, json: { code: 404, msg: 'Synthetic' } })
  })
  return logouts
}

/** A tab already signed in as Davide, on `origin`. */
async function signedIn(context: BrowserContext, origin: string): Promise<Page> {
  const page = await context.newPage()
  await page.goto(`${origin}/favicon.svg`)
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
    SESSION_KEY,
    JSON.stringify(session()),
  ] as const)
  return page
}

const nav = (page: Page) => page.getByRole('navigation').first()
const account = (page: Page) => page.getByRole('button', { name: 'Account' }).first()
const tiles = (page: Page) => page.locator('.resource-tile')
const leaveRoom = (page: Page) => page.getByRole('button', { name: 'Leave the room' })
const SCOPE = 'Saved coding-resource records. Live activity, usage and controls aren’t reported here.'

/** The fixture project opened and settled: its name read, nothing still loading or connecting. */
async function settled(page: Page) {
  await expect(page.locator('h1.project-name:visible')).toContainText('Fixture project', { timeout: 20_000 })
  await expect(page.getByText(/^Loading…$/)).toHaveCount(0)
  await expect(page.getByText(/Connecting/)).toHaveCount(0)
}

/** The project's call joined, from the room's own controls (the fixtures' fake LiveKit; no server behind it). */
async function joined(page: Page) {
  await page
    .getByRole('navigation', { name: 'Room controls' })
    .getByRole('button', { name: /^Join the room/ })
    .click()
  await expect(leaveRoom(page).first()).toBeVisible({ timeout: 15_000 })
}

test.describe('default build: the read flag off', () => {
  test('no Resources in the views, its address opens the Studio, and the catalog is never read', async ({
    context,
  }) => {
    await answerCatalog(context, 'page')
    await auth(context)
    const page = await signedIn(context, OFF)
    await page.goto(`${OFF}/p/${PROJECT}/resources?work=lost&vision=off`)
    await expect(account(page)).toBeVisible({ timeout: 10_000 })
    await expect(page.getByRole('link', { name: 'Studio', exact: true }).first()).toBeVisible()
    await expect(nav(page).getByRole('link', { name: 'Resources', exact: true })).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`/p/${PROJECT}(/studio)?`))
    await settled(page)
    // Fixed wait kept: negative check: no read may follow in this window, and no event marks an absence
    await page.waitForTimeout(1000)
    expect(await page.evaluate(() => window.catalogAsked?.length ?? 0)).toBe(0)
  })
})

/** Resources in the views; the catalog read as the signed-in account, its rows shown read only. */
async function viewsAndRows(context: BrowserContext, on: string) {
  await answerCatalog(context, 'page')
  await auth(context)
  const page = await signedIn(context, on)
  await page.goto(`${on}/p/${PROJECT}/studio?work=lost&vision=off`)
  await expect(account(page)).toBeVisible({ timeout: 20_000 })
  const resources = nav(page).getByRole('link', { name: 'Resources', exact: true })
  await expect(resources).toBeVisible()
  await resources.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`/p/${PROJECT}/resources`))
  await expect(tiles(page)).toHaveCount(2)
  await expect(page.locator('.resources-scope')).toHaveText(SCOPE)
  const asked = await page.evaluate(() => window.catalogAsked ?? [])
  expect(asked.length).toBeGreaterThan(0)
  for (const a of asked) expect(a).toEqual({ path: `/api/v1/projects/${PROJECT}/native-resources`, subject: DAVIDE.id })
  await tiles(page).filter({ hasText: 'You' }).click()
  await expect(page.getByRole('dialog')).toContainText('Connection linked')
  await expect(page.getByRole('dialog')).toContainText(
    'Work activity, remaining usage and controls aren’t reported by this view.',
  )
  await page.keyboard.press('Escape')
  await tiles(page).filter({ hasText: 'Luis' }).click()
  await expect(page.getByRole('dialog')).toContainText('Its host and connection details are private to its owner.')
  await expect(page.getByRole('dialog').locator('.resource-evidence')).toHaveCount(0)
}

/** A 404 from the catalog, its body never ending: said at once, nothing read shown, no sign-in asked. */
async function refused404(context: BrowserContext, on: string) {
  await answerCatalog(context, 'refuse')
  await auth(context)
  const page = await signedIn(context, on)
  await page.goto(`${on}/p/${PROJECT}/resources?work=lost&vision=off`)
  await expect(account(page)).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('.resources-read')).toHaveAttribute('data-read', 'refused')
  await expect(page.locator('.resources-read')).toContainText('can’t be read with your access')
  await expect(page.getByRole('button', { name: 'Sign in again' })).toHaveCount(0)
  await expect(tiles(page)).toHaveCount(0)
}

/** What Sign in again says before it signs this device out (REC01). */
const SIGN_IN_WARNING =
  'Signing in again signs out this device. It ends any call you’re in and removes everything unsent on this device: drafts and messages in your projects and your personal space.'

/** The project view's stored draft (useViewerState's format, as app-auth's checks seed it): Davide's, in this project. */
const VIEWER_KEY = `sophia.viewer.v1.${DAVIDE.id}.${PROJECT}`
const VIEWER_DRAFT = JSON.stringify({ lens: 'build', drafts: { build: 'secret plan' } })
/** Words typed into a project conversation's composer and not sent: kept while the Studio is open (talk-store.ts). */
const UNSENT = 'words for the team, not sent yet'

const storedViewer = (page: Page) => page.evaluate((k) => localStorage.getItem(k), VIEWER_KEY)
const composer = (page: Page) => page.getByPlaceholder('Continue this conversation')

/** The first conversation's composer: open already beside the list, or opened from it where the list comes first. */
async function openConversation(page: Page) {
  await expect(page.getByText('What makes a report worth reading?').first()).toBeVisible()
  if (!(await composer(page).isVisible())) await page.getByText('What makes a report worth reading?').first().click()
  await expect(composer(page)).toBeVisible()
}

/** The project's Conversations, by its views (never a reload, which a tab's kept words don't survive). */
async function toConversations(page: Page) {
  await nav(page).getByRole('link', { name: 'Conversations', exact: true }).click()
  await openConversation(page)
}

/**
 * Two real unsent drafts before the call: words typed into a project conversation's composer through the app, and the
 * project view's stored draft. The fixture's own views flag is on here, as it serves the Conversations view; only the
 * read flag decides Resources.
 */
async function withDrafts(page: Page, on: string) {
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [VIEWER_KEY, VIEWER_DRAFT] as const)
  await page.goto(`${on}/p/${PROJECT}/conversations?work=lost`)
  await expect(account(page)).toBeVisible({ timeout: 20_000 })
  await settled(page)
  await openConversation(page)
  await composer(page).fill(UNSENT)
  await nav(page).getByRole('link', { name: 'Studio', exact: true }).click()
  await settled(page)
  await joined(page)
}

/**
 * Back in (as another tab of this browser signs in), after Sign out and continue: read anew as Davide, rows shown, no
 * call joined by itself, still one sign-out, and the drafts that went stay gone.
 */
async function backInWithoutDrafts(page: Page, logouts: string[]) {
  await page.evaluate(() => {
    window.catalogMode = 'page'
  })
  const reads = await page.evaluate(() => window.catalogAsked?.length ?? 0)
  await page.evaluate(
    ([key, signed]) => {
      localStorage.setItem(key, signed)
      // oxlint-disable-next-line unicorn/require-post-message-target-origin
      new BroadcastChannel(key).postMessage({ event: 'SIGNED_IN', session: JSON.parse(signed) as unknown })
    },
    [SESSION_KEY, JSON.stringify(session())] as const,
  )
  await expect(account(page)).toBeVisible({ timeout: 20_000 })
  await expect(page).toHaveURL(new RegExp(`/p/${PROJECT}/resources`))
  await expect(tiles(page)).toHaveCount(2)
  expect(await page.evaluate(() => window.catalogAsked?.length ?? 0)).toBeGreaterThan(reads)
  await expect(leaveRoom(page)).toHaveCount(0)
  expect(logouts).toEqual(['local'])
  await toConversations(page)
  await expect(composer(page)).toHaveValue('')
  expect(JSON.parse((await storedViewer(page)) ?? '{}')).toEqual({ lens: 'build', drafts: {} })
}

/**
 * A final 401 in a settled project, in a call, with two unsent drafts: Sign in again asks first. Stay here, or leaving
 * for another view before answering, signs nothing out, reads nothing, keeps the call and both drafts byte for byte.
 * Then Sign out and continue: this device only, once; both drafts gone; no row; the sign-in at the same address; back
 * in, a fresh read and no call joined by itself.
 */
async function stayThenSignOut(context: BrowserContext, on: string) {
  await answerCatalog(context, 'unauthorized')
  const logouts = await auth(context)
  const page = await signedIn(context, on)
  await withDrafts(page, on)
  await nav(page).getByRole('link', { name: 'Resources', exact: true }).click()
  const notice = page.locator('.resources-read')
  await expect(notice).toHaveAttribute('data-read', 'refused')
  await expect(notice).toContainText('Your session has ended. Sign in again to read the resources.')
  await expect(tiles(page)).toHaveCount(0)
  const asked = await page.evaluate(() => window.catalogAsked?.length ?? 0)
  const signIn = notice.getByRole('button', { name: 'Sign in again' })
  const choice = notice.getByRole('group', { name: 'Sign in again' })
  // Asked first: what it ends and removes, said plainly, Stay here focused. A second Enter keeps.
  await signIn.focus()
  await page.keyboard.press('Enter')
  await expect(choice).toContainText(SIGN_IN_WARNING)
  await expect(choice).toBeInViewport()
  await expect(choice.getByRole('button', { name: 'Stay here' })).toBeFocused()
  await expect(choice.getByRole('button', { name: 'Sign out and continue' })).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(choice).toHaveCount(0)
  await expect(signIn).toBeFocused()
  // Leaving for another view before answering is no answer either.
  await signIn.click()
  await expect(choice).toBeVisible()
  await toConversations(page)
  // Nothing signed out, nothing read, the call live with its switches, both drafts exactly as they were.
  // Fixed wait kept: negative check: nothing signs out or reads in this window
  await page.waitForTimeout(800)
  expect(logouts).toEqual([])
  expect(await page.evaluate(() => window.catalogAsked?.length ?? 0)).toBe(asked)
  await expect(account(page)).toBeVisible()
  await expect(leaveRoom(page).first()).toBeVisible()
  await expect(composer(page)).toHaveValue(UNSENT)
  expect(await storedViewer(page)).toBe(VIEWER_DRAFT)
  // Back to Resources (a new read, as any opening is), then Sign out and continue: the disclosed sign-out, once.
  await nav(page).getByRole('link', { name: 'Resources', exact: true }).click()
  await expect(notice).toHaveAttribute('data-read', 'refused')
  await signIn.click()
  await choice.getByRole('button', { name: 'Sign out and continue' }).click()
  await expect(page.locator('input[type="email"]')).toBeVisible()
  expect(logouts).toEqual(['local'])
  await expect(page).toHaveURL(new RegExp(`/p/${PROJECT}/resources`))
  await expect(leaveRoom(page)).toHaveCount(0)
  await expect(tiles(page)).toHaveCount(0)
  expect(JSON.parse((await storedViewer(page)) ?? '{}')).toEqual({ lens: 'build', drafts: {} })
  await backInWithoutDrafts(page, logouts)
}

/**
 * A final 401 whose sign-out fails, confirmed: said, the person still in, the refusal kept, no row shown, no read again.
 * The drafts go even so (App's `leaving` forgets them before and after the attempt), as the warning says.
 */
async function signOutFails(context: BrowserContext, on: string) {
  await answerCatalog(context, 'unauthorized')
  await auth(context)
  const page = await signedIn(context, on)
  await page.goto(`${on}/p/${PROJECT}/resources?work=lost&vision=off`)
  await expect(account(page)).toBeVisible({ timeout: 20_000 })
  const notice = page.locator('.resources-read')
  await expect(notice).toHaveAttribute('data-read', 'refused')
  // The browser's storage refuses to let the session go: the sign-out fails, as app-auth's check makes it.
  await page.evaluate((key) => {
    const removeItem = Storage.prototype.removeItem.bind(localStorage)
    Storage.prototype.removeItem = (name: string) => {
      if (name === key && document.documentElement.dataset['refuse'] === 'yes') throw new Error('Storage refused')
      removeItem(name)
    }
    document.documentElement.dataset['refuse'] = 'yes'
  }, SESSION_KEY)
  // A good page now waits behind it: nothing may read it by itself.
  await page.evaluate(() => {
    window.catalogMode = 'page'
  })
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [VIEWER_KEY, VIEWER_DRAFT] as const)
  const asked = await page.evaluate(() => window.catalogAsked?.length ?? 0)
  await notice.getByRole('button', { name: 'Sign in again' }).click()
  const choice = notice.getByRole('group', { name: 'Sign in again' })
  await expect(choice).toContainText(SIGN_IN_WARNING)
  await choice.getByRole('button', { name: 'Sign out and continue' }).click()
  const toast = page.locator('.toast')
  await expect(toast).toContainText('Couldn’t sign out: this device is still signed in.')
  await expect(toast.getByRole('button', { name: 'Try again' })).toBeVisible()
  await expect(account(page)).toBeVisible()
  await expect(notice).toHaveAttribute('data-read', 'refused')
  // Fixed wait kept: negative check: no read may follow in this window, and no event marks an absence
  await page.waitForTimeout(1000)
  await expect(tiles(page)).toHaveCount(0)
  expect(await page.evaluate(() => window.catalogAsked?.length ?? 0)).toBe(asked)
  expect(JSON.parse((await storedViewer(page)) ?? '{}')).toEqual({ lens: 'build', drafts: {} })
}

/**
 * A settled project in a call: Resources by its views, its sheet stepped and closed, the call's switches in reach in the
 * sheet and in the dock, and Leave ending the call with nothing rejoining it.
 */
async function settledInCall(context: BrowserContext, on: string, phone: boolean) {
  await answerCatalog(context, 'page')
  await auth(context)
  const page = await signedIn(context, on)
  await page.goto(`${on}/p/${PROJECT}/studio?work=lost&vision=off`)
  await expect(account(page)).toBeVisible({ timeout: 20_000 })
  await settled(page)
  await joined(page)
  // Resources while in the call, by the project's views: the project still settled, the call live in the dock.
  await nav(page).getByRole('link', { name: 'Resources', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/p/${PROJECT}/resources`))
  await settled(page)
  await expect(tiles(page)).toHaveCount(2)
  const dock = page.getByRole('group', { name: 'Project room' })
  await expect(dock).toBeVisible()
  await expect(dock).toHaveAttribute('data-live', 'true')
  await expect(dock.getByRole('button', { name: /Microphone/ })).toBeVisible()
  await expect(page.locator('.resources-scope')).toBeInViewport()
  // The owner's sheet: the call's switches in its head, inside the dialog; its evidence opens; J steps.
  await tiles(page).filter({ hasText: 'You' }).click()
  const sheet = page.getByRole('dialog')
  const call = sheet.getByRole('group', { name: 'Your call' })
  await expect(call).toBeVisible()
  await expect(call.getByRole('button', { name: /Microphone/ })).toBeVisible()
  await expect(call.getByRole('button', { name: 'Leave the room' })).toBeVisible()
  await sheet.getByText('Recorded host and capability evidence').click()
  await expect(sheet.getByText('Connected once')).toBeVisible()
  await sheet.locator('.resource-connection').click()
  await page.keyboard.press('j')
  await expect(sheet).toContainText('Its host and connection details are private to its owner.')
  await expect(sheet.locator('.resource-evidence')).toHaveCount(0)
  await expect(call.getByRole('button', { name: 'Leave the room' })).toBeVisible()
  if (phone) {
    const box = await sheet.boundingBox()
    expect(box?.width ?? 0).toBeLessThanOrEqual(390)
  }
  // The microphone from inside the sheet, by keys: its state turns; then Escape back to the tile.
  const mic = call.getByRole('button', { name: /Microphone/ })
  const before = await mic.getAttribute('aria-pressed')
  await mic.focus()
  await page.keyboard.press('Enter')
  await expect(mic).not.toHaveAttribute('aria-pressed', before ?? '')
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
  // Leave from the dock: the call ends here, and nothing rejoins it.
  await page.getByRole('group', { name: 'Project room' }).getByRole('button', { name: 'Leave the room' }).click()
  await expect(leaveRoom(page)).toHaveCount(0)
  // Fixed wait kept: negative check: nothing rejoins the call after Leave
  await page.waitForTimeout(800)
  await expect(leaveRoom(page)).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone ? 390 : 1280)
}

/** The Studio app's directory, where its Vite config is: the flagged server's working directory. */
const STUDIO = fileURLToPath(new URL('..', import.meta.url))
/** The flag's module as a server transforms it: what this worker's server must serve before it is used. */
const FLAG_MODULE = `/@fs${STUDIO}src/app/native-resources.ts`
const FLAGGED = '"VITE_SOPHIA_NATIVE_RESOURCES": "1"'
/** How long a server may take to say its address and serve the flagged build; inside the hook's 120 s. */
const START_MS = 90_000
/** How long its processes may take to go once asked, before they are made to. */
const STOP_MS = 10_000
const COLOUR = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g')

/** A worker's own flagged server: the address its own process printed, and that process (its group's leader). */
interface Owned {
  origin: string
  child: ChildProcess
  /** What it printed last, colour stripped: said when it fails, never its environment. */
  out: () => string
}

/** Why the deadline ended, as an Error, whatever it was aborted with. */
const reasonOf = (signal: AbortSignal | undefined): Error =>
  signal?.reason instanceof Error ? signal.reason : new Error(String(signal?.reason ?? 'aborted'))
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(reasonOf(signal))
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop)
      resolve()
    }, ms)
    const stop = () => {
      clearTimeout(timer)
      reject(reasonOf(signal))
    }
    signal?.addEventListener('abort', stop, { once: true })
  })
const running = (child: ChildProcess) => child.exitCode === null && child.signalCode === null

/** Whether an error from signalling a group says the group is gone: ESRCH alone; anything else is no proof of that. */
const gone = (error: unknown) => error instanceof Error && 'code' in error && error.code === 'ESRCH'

/** Whether any process of the group `pid` leads is still there; a query refused for another reason is said, not read as gone. */
function groupAlive(pid: number): boolean {
  try {
    process.kill(-pid, 0)
    return true
  } catch (error) {
    if (gone(error)) return false
    throw new Error(`could not tell whether its processes (group ${String(pid)}) are gone`, { cause: error })
  }
}

/** Stops every process of the server's own group: asked, then made to; never another worker's. */
async function stopOwned(child: ChildProcess) {
  const pid = child.pid
  if (pid === undefined) return
  for (const signal of ['SIGTERM', 'SIGKILL'] as const) {
    try {
      process.kill(-pid, signal)
    } catch (error) {
      if (gone(error)) return
      throw new Error(`could not send ${signal} to its processes (group ${String(pid)})`, { cause: error })
    }
    for (let waited = 0; waited < STOP_MS && groupAlive(pid); waited += 100) await sleep(100)
    if (!groupAlive(pid)) return
  }
  throw new Error(`its processes (group ${String(pid)}) did not stop`)
}

/** The address the server's own process prints, unless startup's deadline (or the child's end) comes first. */
function announced(child: ChildProcess, out: { text: string }, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(reasonOf(signal))
    if (signal.aborted) return abort()
    signal.addEventListener('abort', abort, { once: true })
    const read = (chunk: Buffer) => {
      out.text = (out.text + chunk.toString()).replace(COLOUR, '').slice(-4000)
      const url = /Local:\s+(http:\/\/127\.0\.0\.1:\d+)\//.exec(out.text)?.[1]
      if (url) {
        signal.removeEventListener('abort', abort)
        resolve(url)
      }
    }
    child.stdout?.on('data', read)
    child.stderr?.on('data', read)
  })
}

/** A page of the server's, its headers and its whole body under startup's deadline; '' when it isn't served yet. */
async function served(origin: string, path: string, signal: AbortSignal): Promise<string> {
  try {
    const response = await fetch(`${origin}${path}`, { signal })
    return response.ok ? await response.text() : ''
  } catch {
    if (signal.aborted) throw reasonOf(signal)
    return '' // not listening yet: asked again
  }
}

/** Ready: the app and the flag set served at the address it printed, and this same process still running. */
async function servesFlag(owned: Owned, signal: AbortSignal) {
  for (;;) {
    if (!running(owned.child)) throw new Error('ended before it was ready')
    const app = await served(owned.origin, '/app.html', signal)
    const flag = app ? await served(owned.origin, FLAG_MODULE, signal) : ''
    if (flag.includes(FLAGGED) && running(owned.child)) return
    await sleep(250, signal)
  }
}

/**
 * This worker's own flagged server (REC01-F01, F02): a port the system assigns, its own process group, the address its
 * own process prints, and ready only while that process serves the flagged build. One deadline covers the whole start
 * (the address, each request's headers and its body, and the waits between), and the child's end or failure to start
 * ends it at once. Failing, it stops its own group before it says why, with the end of its own output, and adds any
 * cleanup failure beside the cause; it never falls back to another listener. Done, the deadline is cleared.
 */
async function startFlagged(choiceReads = false): Promise<Owned> {
  const child = spawn('pnpm', ['exec', 'vite', '--config', 'vite.app.config.ts', '--port', '0', '--strictPort'], {
    cwd: STUDIO,
    env: {
      ...process.env,
      VITE_SOPHIA_NATIVE_RESOURCES: '1',
      ...(choiceReads ? { VITE_SOPHIA_NATIVE_STATIC_DESIGN: '1', VITE_SOPHIA_CONVERSATIONS: '1' } : {}),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  })
  const out = { text: '' }
  const deadline = new AbortController()
  const timer = setTimeout(() => deadline.abort(new Error(`was not ready within ${String(START_MS)} ms`)), START_MS)
  const ended = (code: number | null, signal: NodeJS.Signals | null) =>
    deadline.abort(new Error(`ended before it was ready (code ${String(code)}, signal ${String(signal)})`))
  const failed = (error: Error) => deadline.abort(new Error(`could not start: ${error.message}`))
  child.once('exit', ended)
  child.once('error', failed)
  try {
    const origin = await announced(child, out, deadline.signal)
    const owned = { origin, child, out: () => out.text }
    await servesFlag(owned, deadline.signal)
    return owned
  } catch (error) {
    throw await stoppedAfter(child, error, out.text)
  } finally {
    clearTimeout(timer)
    child.off('exit', ended)
    child.off('error', failed)
  }
}

/** Startup's failure, after its own group is stopped: its cause, and beside it any failure to stop that group. */
async function stoppedAfter(child: ChildProcess, error: unknown, out: string): Promise<Error> {
  const why = error instanceof Error ? error.message : String(error)
  try {
    await stopOwned(child)
  } catch (cleanup) {
    const how =
      cleanup instanceof Error
        ? `${cleanup.message}${cleanup.cause instanceof Error ? ` (${cleanup.cause.message})` : ''}`
        : String(cleanup)
    return new Error(
      `the flagged app server ${why}; and stopping it failed: ${how}; its output ended: ${out.slice(-1500)}`,
      {
        cause: new AggregateError([error, cleanup], 'startup and its cleanup both failed'),
      },
    )
  }
  return new Error(`the flagged app server ${why}; its output ended: ${out.slice(-1500)}`, { cause: error })
}

test.describe('a build with the read flag on (its own server)', () => {
  let owned: Owned | null = null
  let on = ''
  test.beforeAll(async () => {
    test.setTimeout(120_000)
    owned = await startFlagged()
    on = owned.origin
  })
  test.afterAll(async () => {
    if (owned) await stopOwned(owned.child)
  })

  test('Resources in the views; the catalog read as the signed-in account, its rows shown read only', ({ context }) =>
    viewsAndRows(context, on))
  test('a 404 from the catalog, its body never ending, is said at once and shows nothing read', ({ context }) =>
    refused404(context, on))
  test('a settled project in a call: Resources, its sheet stepped and closed, the call’s switches in reach', ({
    context,
  }) => settledInCall(context, on, false))
  test('@phone a settled project in a call: Resources, its sheet stepped and closed, the call’s switches in reach', ({
    context,
  }) => settledInCall(context, on, true))
  test('a final 401 in a call with unsent drafts: Sign in again asks first; Stay here keeps all; Sign out and continue signs this device out only', ({
    context,
  }) => stayThenSignOut(context, on))
  test('@phone a final 401 in a call with unsent drafts: Sign in again asks first; Stay here keeps all; Sign out and continue signs this device out only', ({
    context,
  }) => stayThenSignOut(context, on))
  test('a final 401 whose sign-out fails: said, the person still in, the refusal kept, no row shown, no read again', ({
    context,
  }) => signOutFails(context, on))
})

async function inspectChoices({
  context,
  origin,
  ready,
  empty = false,
}: {
  context: BrowserContext
  origin: string
  ready: boolean
  empty?: boolean
}) {
  await answerCatalog(context, empty ? 'empty' : 'page', choiceResponses(ready))
  await auth(context)
  const page = await signedIn(context, origin)
  await page.goto(`${origin}/p/${PROJECT}/resources?work=lost&vision=off`)
  await settled(page)
  const design = page.getByRole('region', { name: 'Design and conversation' })
  const coding = page.getByRole('region', { name: 'Repository coding' })
  await expect(design).toBeVisible()
  await expect(
    design.getByText('Eligible OpenAI and Claude grants and any purchased API balance are unverified here.'),
  ).toBeVisible()
  await expect(design.getByText('A funded project allocation isn’t reported in Resources.')).toBeVisible()
  await expect(coding.getByText(/uses their own signed-in Codex checkout/)).toBeVisible()
  await expect(tiles(page)).toHaveCount(empty ? 0 : 2)
  if (empty) {
    const resources = page.locator('section.resources')
    await expect(resources).toContainText('No tool is enrolled for this project yet.')
    await expect(resources.getByRole('button')).toHaveText(['Open project Brief'])
    await expect(resources.getByRole('link')).toHaveCount(0)
  }
  if (ready) {
    await expect(design.getByText('Fixture research executor', { exact: true })).toBeVisible()
    await expect(design.getByText('Fixture owner API account', { exact: true })).toBeVisible()
    await expect(design.getByText('1.25 USD', { exact: true })).toBeVisible()
    await expect(design.getByText(/reply grant is unavailable/)).toBeVisible()
    await expect(design.locator('time')).toHaveCount(2)
  } else {
    await expect(design.getByText('Native design terms couldn’t be verified.')).toBeVisible()
    await expect(design.getByText('Saved conversation readiness couldn’t be verified.')).toBeVisible()
    await expect(design.locator('time')).toHaveCount(0)
    await expect(design.getByText('Reported payer')).toHaveCount(0)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()?.width ?? 0,
  )
  const beforeNavigation = await page.evaluate(() => performance.timeOrigin)
  await coding.getByRole('button', { name: 'Open project Brief' }).click()
  await expect(page).toHaveURL(
    (url) => url.pathname === `/p/${PROJECT}/studio` && url.searchParams.get('panel') === 'brief',
  )
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true')
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(beforeNavigation)
  const requests = await page.evaluate(() => window.resourceChoiceRequests ?? [])
  expect([...new Set(requests.map(({ path }) => path))].toSorted()).toEqual(
    [CONVERSATIONS_PATH, DESIGN_PATH].toSorted(),
  )
  expect(requests.every(({ method, authenticated }) => method === 'GET' && authenticated)).toBe(true)
}

// Bring a control to the bottom of the Resources scrollport, where the old fixed room button covered it.
async function nearRoomRow(target: Locator, gap = 8) {
  await target.evaluate((el, spaceBelow) => {
    const page = el.closest('main')
    if (!page) throw new Error('Expected the project page')
    page.scrollTop += el.getBoundingClientRect().bottom - page.getBoundingClientRect().bottom + spaceBelow
  }, gap)
}

async function expectUncovered(target: Locator) {
  await expect(target).toBeInViewport({ ratio: 1 })
  await expect
    .poll(() =>
      target.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        const points = [0.2, 0.35, 0.5, 0.65, 0.8]
        return points
          .flatMap((column) =>
            points.map((row) => el.contains(document.elementFromPoint(x + width * column, y + height * row))),
          )
          .filter(Boolean).length
      }),
    )
    .toBe(25)
}

async function useNarrowRoomRow(page: Page) {
  const join = page.getByRole('button', { name: 'Join the room' })
  const dock = page.getByRole('group', { name: 'Project room' })
  const main = page.locator('main[data-content]')
  const sort = page.getByRole('button', { name: 'Sort Owner' })
  const hostStatus = page.getByText('Host private', { exact: true })
  const myResources = page.getByRole('tab', { name: /Mine/ })
  await expect(dock).toHaveCount(1)
  await expect(join).toBeEnabled()
  await expectUncovered(join)
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await main.evaluate((el) => getComputedStyle(el).overflowY)).toBe('auto')
    await nearRoomRow(sort)
    await expectUncovered(sort)
    await expectUncovered(join)
    const scrollBeforeSort = await main.evaluate((el) => el.scrollTop)
    await sort.focus()
    await page.keyboard.press('Enter')
    const menu = page.getByRole('menu', { name: 'Sort' })
    await expectUncovered(menu.getByRole('menuitemradio', { name: 'Tool' }))
    expect(await main.evaluate((el) => el.scrollTop)).toBe(scrollBeforeSort)
    await expectUncovered(join)
    await page.keyboard.press('Escape')
    await expect(sort).toBeFocused()
    await expect(menu).toHaveCount(0)

    await nearRoomRow(hostStatus)
    await expectUncovered(hostStatus)
    await expectUncovered(join)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }

  await nearRoomRow(myResources)
  await expectUncovered(myResources)
  await myResources.tap()
  await expect(tiles(page)).toHaveCount(1)

  // Tab leaves the last card for the one room control, which keeps focus as it moves between placements.
  await tiles(page).last().focus()
  await page.keyboard.press('Tab')
  await expect(join).toBeFocused()
  await page.setViewportSize({ width: 1280, height: 844 })
  await expect(page.locator('.topbar .mini-dock')).toContainText('Join the room')
  await expect(join).toBeFocused()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(join).toBeFocused()
  await expect(dock).toHaveCount(1)
  await expectUncovered(join)
  await join.tap()
  await expect(dock).toHaveAttribute('data-live', 'true')
  await dock.getByRole('button', { name: 'Leave the room' }).press('Enter')
  await expect(join).toBeVisible()
}

async function roomResourcePage(context: BrowserContext, origin: string) {
  await answerCatalog(context, 'page', choiceResponses(true))
  await auth(context)
  const page = await signedIn(context, origin)
  await page.goto(`${origin}/p/${PROJECT}/resources?work=lost&vision=off`)
  await settled(page)
  await expect(tiles(page)).toHaveCount(2)
  return page
}

async function expectMenuSide(menu: Locator, sort: Locator, side: 'above' | 'below') {
  await expect
    .poll(async () => {
      const [panel, anchor] = await Promise.all([menu.boundingBox(), sort.boundingBox()])
      if (!panel || !anchor) return null
      if (panel.y + panel.height <= anchor.y) return 'above'
      if (panel.y >= anchor.y + anchor.height) return 'below'
      return null
    })
    .toBe(side)
}

async function moveWhileSortIsOpen(page: Page) {
  const main = page.locator('main[data-content]')
  const sort = page.getByRole('button', { name: 'Sort Owner' })
  const join = page.getByRole('button', { name: 'Join the room' })
  const menu = page.getByRole('menu', { name: 'Sort' })
  const owner = menu.getByRole('menuitemradio', { name: 'Owner' })
  const tool = menu.getByRole('menuitemradio', { name: 'Tool' })
  await page.setViewportSize({ width: 390, height: 900 })
  await nearRoomRow(sort, 392)
  await sort.press('Enter')
  await expectMenuSide(menu, sort, 'below')
  await expect(owner).toBeFocused()

  await page.setViewportSize({ width: 390, height: 526 })
  await expectMenuSide(menu, sort, 'above')
  await expectUncovered(tool)
  await expectUncovered(join)
  await expect(owner).toBeFocused()
  await page.setViewportSize({ width: 390, height: 900 })
  await expectMenuSide(menu, sort, 'below')

  // Reposition a retained menu on ordinary wheel scrolling, in both directions.
  const wheel = await sort.evaluate((el) => {
    const scrollport = el.closest('main')
    if (!scrollport) throw new Error('Expected the project page')
    const view = scrollport.getBoundingClientRect()
    return { x: view.left + 40, y: view.top + 40, delta: el.getBoundingClientRect().bottom - view.bottom + 16 }
  })
  await page.mouse.move(wheel.x, wheel.y)
  await page.mouse.wheel(0, wheel.delta)
  await expectMenuSide(menu, sort, 'above')
  await expectUncovered(tool)
  await expectUncovered(join)
  await page.mouse.wheel(0, -wheel.delta)
  await expectMenuSide(menu, sort, 'below')
  await page.keyboard.press('Escape')
  await expect(sort).toBeFocused()

  // A focused option stays in view if resizing makes the menu scroll internally.
  await page.setViewportSize({ width: 390, height: 590 })
  await nearRoomRow(sort, 310)
  await sort.press('Enter')
  await page.keyboard.press('ArrowDown')
  await expect(tool).toBeFocused()
  await page.setViewportSize({ width: 390, height: 300 })
  await expect(tool).toBeFocused()
  await expectUncovered(tool)
  await page.keyboard.press('ArrowUp')
  await expect(owner).toBeFocused()
  await expectUncovered(owner)
  await expectUncovered(join)
  await page.keyboard.press('Escape')
  await expect(sort).toBeFocused()

  // If scrolling takes the opener entirely out of view, dismiss and keep focus and scroll within Resources.
  await sort.press('Enter')
  await page.mouse.move(42, 164)
  await page.mouse.wheel(0, 1000)
  await expect(menu).toHaveCount(0)
  await expect(main).toBeFocused()
  expect(await main.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await expectUncovered(join)
}

test.describe('member-scoped resource choices', () => {
  let owned: Owned | null = null
  test.beforeAll(async () => {
    test.setTimeout(120_000)
    owned = await startFlagged(true)
  })
  test.afterAll(async () => {
    if (owned) await stopOwned(owned.child)
  })
  test('@phone Resources keeps the room action separate from sort, filters and card status', async ({ context }) => {
    if (!owned) throw new Error('Expected the flagged Studio fixture')
    await useNarrowRoomRow(await roomResourcePage(context, owned.origin))
  })

  test('@phone an open Resources Sort follows resize and ordinary scroll', async ({ context }) => {
    if (!owned) throw new Error('Expected the flagged Studio fixture')
    await moveWhileSortIsOpen(await roomResourcePage(context, owned.origin))
  })
  for (const viewport of ['', '@phone ']) {
    test(`${viewport}an empty catalog stays read-only and opens the project Brief`, async ({ context }) => {
      if (!owned) throw new Error('Expected the flagged Studio fixture')
      await inspectChoices({ context, origin: owned.origin, ready: false, empty: true })
    })

    for (const ready of [true, false]) {
      test(`${viewport}resource choices with ${ready ? 'reported design terms' : 'an older API'} stay read-only and open the Brief`, async ({
        context,
      }) => {
        if (!owned) throw new Error('Expected the flagged Studio fixture')
        await inspectChoices({ context, origin: owned.origin, ready })
      })
    }
  }
})
