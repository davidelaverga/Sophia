// The Studio app itself (fixtures/app.tsx: App, its sign-in and the Supabase client, unchanged), signed in by a
// synthetic Supabase Auth service these checks answer in the page (vite.app.config.ts): what the app keeps on the
// device as who is in changes. Codex's re-review of 6e9e2a9b found every page load forgetting the review proposals kept
// unanswered (review-proposal.ts): App forgot them in an effect's cleanup, which ran as each load went from finding out
// who is in to signed in. The fixture pages, which have no App, could not see it. Codex's automatic review of 06bf6229
// (P2) found them kept by the email, which an account can change: they are its account's, its token's subject. The
// sessions and proposals here are synthetic, for accounts at sophia.test; nothing reaches an Auth service or an API
// (`work=lost` answers the app's reads in the page, fixtures/app.tsx).
import { expect, test, type BrowserContext, type Locator, type Page, type Route } from '@playwright/test'
import type { ConversationMessage, ConversationMessageSent } from '@sophia/contracts'
import { fixtureSeed, shore, v1, vessel } from '../e2e-managed-explore/api-fixture.ts'
import type { ExploreSession } from '../src/api/managed-explore.ts'
import { withProbe } from './reliability/measure.ts'

const APP = 'http://127.0.0.1:5198'
/** supabase-js's own key for a session with the synthetic Auth service at 127.0.0.1: `sb-<host's first label>-…`. */
const SESSION_KEY = 'sb-127-auth-token'
const PREFIX = 'sophia.review.proposal.v1:'
const PROJECT_A = '00000000-0000-4000-8000-0000000000a1'
const PROJECT_B = '00000000-0000-4000-8000-0000000000b1'
/** What another part of the Studio keeps in the tab: never a proposal, so it always stays. */
const OTHER_PART = 'sophia.plan.seen.v4:["synthetic"]'

interface Person {
  id: string
  email: string
}
const DAVIDE: Person = { id: '00000000-0000-4000-8000-00000000d001', email: 'davide@sophia.test' }
const LUIS: Person = { id: '00000000-0000-4000-8000-00000000e001', email: 'luis@sophia.test' }
/** Davide's account under the address it changed to: the same account, its token's subject unchanged. */
const RENAMED: Person = { ...DAVIDE, email: 'davide.new@sophia.test' }
/** Another account at Davide's old address (his deleted, a new one made): another subject, so nothing of his. */
const SAME_ADDRESS: Person = { id: '00000000-0000-4000-8000-00000000d002', email: DAVIDE.email }
/** The project and goal `work=lost` serves (fixtures/data.ts's PROJECT, work-data.ts's goal). */
const WORK_PROJECT = '00000000-0000-4000-8000-0000000000aa'
const WORK_GOAL = '00000000-0000-4000-8000-0000000000b1'

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

/**
 * A synthetic session, unsigned: only the synthetic Auth service ever sees it, and it signs nothing. `life`: seconds its
 * access token has left, a day unless told; below zero it has expired, and supabase-js asks for a refresh as it loads.
 */
function session(person: Person, life = 24 * 3600) {
  const exp = Math.floor(Date.now() / 1000) + life
  const claims = { sub: person.id, email: person.email, role: 'authenticated', aud: 'authenticated', exp }
  return {
    access_token: `${part({ alg: 'none', typ: 'JWT' })}.${part({ ...claims, is_anonymous: false })}.synthetic`,
    refresh_token: `synthetic-refresh-${person.id}`,
    token_type: 'bearer',
    expires_in: Math.max(0, life),
    expires_at: exp,
    user: {
      id: person.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: person.email,
      is_anonymous: false,
      app_metadata: { provider: 'email' },
      user_metadata: {},
      created_at: '2026-10-01T00:00:00Z',
    },
  }
}

/** A kept proposal's place in the tab (review-proposal.ts's proposalKey: its account, the subject) and what is kept. */
const keyOf = (viewer: Person, project: string, goal: string) =>
  `${PREFIX}${JSON.stringify([viewer.id, project, goal])}`
const keptAs = (goal: string, key: string) =>
  JSON.stringify({
    key,
    request: { goalId: goal, goalRevision: 2, sourceIds: ['source-1'], allowanceUsd: 0.5, purpose: 'Synthetic check' },
  })

/** Davide's two proposals (two projects), Luis's one, and another part's entry. */
const LUIS_A = keyOf(LUIS, PROJECT_A, 'goal-1')
const LUIS_KEPT = keptAs('goal-1', '6f1c7d3e-0b5a-4c2e-9d8f-00000000e0a1')
const HELD: Record<string, string> = {
  [keyOf(DAVIDE, PROJECT_A, 'goal-1')]: keptAs('goal-1', '6f1c7d3e-0b5a-4c2e-9d8f-00000000d0a1'),
  [keyOf(DAVIDE, PROJECT_B, 'goal-7')]: keptAs('goal-7', '6f1c7d3e-0b5a-4c2e-9d8f-00000000d0b7'),
  [LUIS_A]: LUIS_KEPT,
  [OTHER_PART]: '{}',
}
const only = (...keys: string[]) => Object.fromEntries(keys.map((k) => [k, HELD[k]]))
const DAVIDES = [keyOf(DAVIDE, PROJECT_A, 'goal-1'), keyOf(DAVIDE, PROJECT_B, 'goal-7')]

/** What the tab keeps: every proposal, and the other part's entry. */
const tabHolds = (page: Page) =>
  page.evaluate(
    ([prefix, other]) =>
      Object.fromEntries(
        Object.entries(sessionStorage).filter(([k]) => k.startsWith(prefix ?? '') || k === other),
      ) as Record<string, string>,
    [PREFIX, OTHER_PART],
  )

interface Watch {
  /** Each screen the app showed, in turn: finding out who is in, then the signed-in Studio or the sign-in. */
  screens: string[]
}
declare global {
  interface Window {
    appWatch?: Watch
    finchReceiptRace?: { requests: number; readsAfterRelease: number; release?: () => void }
    appFixture?: {
      proposals: readonly { key: string; body: unknown }[]
      asked: readonly string[]
      unexpected: readonly string[]
      attention: readonly string[]
      hold: (by: string, path: string, method?: string) => void
      release: () => void
      expireToken: () => void
      refuseTokens: () => void
      dropStream: () => void
      /** The call's connection is lost, as LiveKit reports it (fixtures/app.tsx). */
      drop: () => void
      /** Each request refused for its token (`expireToken`, `refuseTokens`), as `METHOD /path`. */
      refused: readonly string[]
      /** Each request with an Idempotency-Key, refused or not, as `METHOD /path key`. */
      keys: readonly string[]
    }
    /** "Review sources" buttons the page added since the check began counting them. */
    reviewSourcesAdded?: number
  }
}

/** Every request that left the app's own server: none may (no Auth service, API or font of anyone's is reached). */
const elsewhere = new WeakMap<BrowserContext, string[]>()
test.afterEach(({ context }) => expect(elsewhere.get(context) ?? []).toEqual([]))

/** The code the synthetic Auth refuses a refresh with, when a check sets one (`serve`). */
const refusedWith = new WeakMap<BrowserContext, string>()

/** Whose session the synthetic Auth renews on a refresh, when a check says (`serve`): a new access token each time. */
const renewing = new WeakMap<BrowserContext, Person>()

/**
 * The synthetic Auth service, and an API that answers nothing (the checks need none of its reads). `logout` waits for
 * `release` when given one, and answers `logoutStatus` (a 503: the service unavailable); a refresh is refused as Auth
 * refuses one (API 2024-01-01: a 400 whose body names the cause), a refresh token it no longer knows (every device
 * signed out elsewhere) unless the check set another code (`refusedWith`), or renewed when the check says whose
 * (`renewing`); every call to the Auth service is counted.
 */
async function serve(context: BrowserContext, logout?: Promise<void>, logoutStatus = 204) {
  const calls: string[] = []
  const left: string[] = []
  elsewhere.set(context, left)
  context.on('request', (request) => {
    const { protocol, origin } = new URL(request.url())
    if (origin !== APP && protocol !== 'data:' && protocol !== 'blob:') left.push(request.url())
  })
  await context.route(`${APP}/synthetic-auth/**`, async (route) => {
    const { pathname } = new URL(route.request().url())
    calls.push(`${route.request().method()} ${pathname}`)
    if (pathname.endsWith('/auth/v1/logout')) {
      await logout
      if (logoutStatus !== 204)
        return route.fulfill({ status: logoutStatus, json: { code: logoutStatus, msg: 'Synthetic Auth: unavailable' } })
      return route.fulfill({ status: 204 })
    }
    const renewed = renewing.get(context)
    if (pathname.endsWith('/auth/v1/token') && renewed) {
      const fresh = session(renewed)
      const token = fresh.access_token.replace(/synthetic$/u, `renewed-${String(calls.length)}`)
      return route.fulfill({ json: { ...fresh, access_token: token } })
    }
    if (pathname.endsWith('/auth/v1/token')) {
      const code = refusedWith.get(context) ?? 'refresh_token_not_found'
      const refused = { code, message: `Invalid Refresh Token (synthetic Auth: ${code})` }
      return route.fulfill({ status: 400, headers: { 'x-supabase-api-version': '2024-01-01' }, json: refused })
    }
    return route.fulfill({ status: 404, json: { code: 404, msg: 'Synthetic Auth: nothing here' } })
  })
  await context.route(`${APP}/api/**`, (route) =>
    route.fulfill({ status: 503, json: { code: 'unavailable', message: 'Synthetic: no API in this check' } }),
  )
  await context.addInitScript(() => {
    const seen: Watch = { screens: [] }
    window.appWatch = seen
    new MutationObserver(() => {
      const screen = document.querySelector('button[aria-label="Account"]')
        ? 'signed_in'
        : document.querySelector('main.screen[aria-busy="true"]')
          ? 'finding_out'
          : document.querySelector('input[type="email"]')
            ? 'sign_in'
            : null
      if (screen && seen.screens.at(-1) !== screen) seen.screens.push(screen)
    }).observe(document, { subtree: true, childList: true, attributes: true })
  })
  return calls
}

/** A tab whose kept Supabase session is `kept`, and whose session storage holds `held`, before the app first loads. */
async function keptTab(context: BrowserContext, kept: ReturnType<typeof session>, held: Record<string, string>) {
  const page = await context.newPage()
  await page.goto(`${APP}/favicon.svg`)
  await page.evaluate(
    ([key, signedIn, items]) => {
      localStorage.setItem(key, JSON.stringify(signedIn))
      for (const [k, v] of Object.entries(items)) sessionStorage.setItem(k, v)
    },
    [SESSION_KEY, kept, held] as const,
  )
  return page
}

/** A tab whose Supabase session is `person`'s, and whose session storage holds `held`, before the app first loads. */
const signedInTab = (context: BrowserContext, person: Person, held: Record<string, string> = HELD) =>
  keptTab(context, session(person), held)

const account = (page: Page) => page.getByRole('button', { name: 'Account' }).first()

/**
 * FND-C56: the signed-in Account marks readiness on a fresh document, including a signed-in reload. Start the
 * scenario's assertions after this bounded precondition. INITIAL_READY_MS is a chosen qualification bound: no source
 * documents a bootstrap budget; B78 failed here at the default 5 s expect budget and B79's passing cold loads read
 * 4.2–5.1 s, so twice that default, well inside the 30 s test budget. Not ready in it is a FAILURE carrying its
 * witnesses: goto time, the screens the page showed (appWatch), console errors and warnings, page errors and failed
 * requests (paths only, truncated: no bodies or tokens). The measured time is kept on the test (annotation).
 */
const INITIAL_READY_MS = 10_000

async function initiallyReady(page: Page, url?: string) {
  const seen = { console: [] as string[], pageErrors: [] as string[], failed: [] as string[] }
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') seen.console.push(`${m.type()}: ${m.text().slice(0, 160)}`)
  })
  page.on('pageerror', (e) => seen.pageErrors.push(e.message.slice(0, 160)))
  page.on('requestfailed', (r) =>
    seen.failed.push(`${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText ?? ''}`),
  )
  const path = new URL(url ?? page.url()).pathname
  const start = Date.now()
  if (url === undefined) await page.reload()
  else await page.goto(url)
  const gotoMs = Date.now() - start
  try {
    await expect(account(page)).toBeVisible({ timeout: INITIAL_READY_MS })
  } catch (error) {
    const screens = await page.evaluate(() => window.appWatch?.screens ?? []).catch(() => ['unreadable'])
    throw new Error(
      `initial App/Auth not ready within ${String(INITIAL_READY_MS)} ms: ${JSON.stringify({ gotoMs, screens, ...seen })}`,
      { cause: error },
    )
  }
  test.info().annotations.push({
    type: 'c56-initial-ready',
    description: JSON.stringify({
      path,
      gotoMs,
      readyMs: Date.now() - start,
      console: seen.console.length,
      pageErrors: seen.pageErrors.length,
      failed: seen.failed.length,
    }),
  })
}

/**
 * Another tab of this browser, as Supabase's client there tells this one: another account in, or nobody; `event`
 * USER_UPDATED, the same account changed there (its address).
 */
async function anotherTab(
  context: BrowserContext,
  now: ReturnType<typeof session> | null,
  event = now ? 'SIGNED_IN' : 'SIGNED_OUT',
) {
  const other = await context.newPage()
  await other.goto(`${APP}/favicon.svg`)
  await other.evaluate(
    ([key, signedIn, said]) => {
      if (signedIn) localStorage.setItem(key, JSON.stringify(signedIn))
      else localStorage.removeItem(key)
      // A BroadcastChannel's message has no target origin: the channel is this origin's alone.
      // oxlint-disable-next-line unicorn/require-post-message-target-origin
      new BroadcastChannel(key).postMessage({ event: said, session: signedIn })
    },
    [SESSION_KEY, now, event] as const,
  )
  await other.close()
}

/**
 * Who the app says is in: the address its account menu heads with, read by a poll (`expect.poll`). Each read is bounded
 * and closes the menu again: an identity that changes while the menu is open closes it, and the poll reads again.
 */
async function signedInAs(page: Page) {
  const head = page.locator('.menu-head')
  try {
    await account(page).click({ timeout: 1000 })
    // The head's name line: the picture's initial and how they signed in sit beside it (account-menu.md).
    return (await head.locator('.account-name').textContent({ timeout: 1000 })) ?? ''
  } catch {
    return ''
  } finally {
    if (await head.count()) await page.keyboard.press('Escape')
    await expect(head).toHaveCount(0)
  }
}

/** Each proposal the fixture's service was sent (`work=lost`), with its key and its body. */
const sentTo = (page: Page) => page.evaluate(() => window.appFixture?.proposals ?? [])
/** The API requests the app made (`work=lost`), as `METHOD /path by <subject>`, and those it did not expect. */
const askedOf = (page: Page) => page.evaluate(() => window.appFixture?.asked ?? [])
const unexpectedOf = (page: Page) => page.evaluate(() => window.appFixture?.unexpected)

/** Davide on Tasks (`work=lost`), with a proposal sent and its reply lost: K1, kept, its form still open. */
async function lostOnTasks(context: BrowserContext) {
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/work?work=lost`)
  await page.getByRole('button', { name: 'Review sources' }).first().click()
  const form = page.getByRole('form', { name: 'Review sources' })
  await form.getByRole('checkbox', { name: 'Press plan v2' }).check()
  await form.getByLabel('Purpose (optional)').fill('Check the budgets agree')
  await form.getByRole('button', { name: 'Propose review' }).click()
  await expect(form.getByRole('alert')).toHaveText(
    'No reply from Sophia. Propose again to check; it is the same proposal.',
  )
  const [first] = await sentTo(page)
  if (!first) throw new Error('the fixture was sent no proposal')
  return { page, form, first }
}

test('codex · 6e9e2a9b · a page load keeps the viewer’s proposals: finding out who is in, signed in, and a reload', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await expect(page.getByRole('note')).toContainText('Simulated')
  await expect(account(page)).toBeVisible()
  // The load went through the boundary the regression was at: the app found out who is in, then signed in.
  expect((await page.evaluate(() => window.appWatch?.screens)) ?? []).toEqual(['finding_out', 'signed_in'])
  await expect.poll(() => tabHolds(page)).toEqual(only(...DAVIDES, OTHER_PART))
  await initiallyReady(page)
  await expect(account(page)).toBeVisible()
  expect((await page.evaluate(() => window.appWatch?.screens)) ?? []).toEqual(['finding_out', 'signed_in'])
  // Kept as they were: the same keys and the same requests, so the form proposes the same one again.
  expect(await tabHolds(page)).toEqual(only(...DAVIDES, OTHER_PART))
})

test('codex · 6e9e2a9b · another account coming in, in another tab, keeps only theirs', async ({ context }) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  await expect.poll(() => tabHolds(page)).toEqual(only(...DAVIDES, OTHER_PART))
  // Luis's was forgotten as Davide came in; kept again here, it is what Luis's coming in must keep.
  await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [LUIS_A, LUIS_KEPT] as const)
  await anotherTab(context, session(LUIS))
  await expect.poll(() => tabHolds(page)).toEqual(only(LUIS_A, OTHER_PART))
  await expect(account(page)).toBeVisible()
})

test('codex · 06bf6229 · another account at the viewer’s old address is another account: it keeps none of theirs', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  await expect.poll(() => tabHolds(page)).toEqual(only(...DAVIDES, OTHER_PART))
  await anotherTab(context, session(SAME_ADDRESS))
  await expect.poll(() => tabHolds(page)).toEqual(only(OTHER_PART))
  await expect(account(page)).toBeVisible()
})

test('codex · 06bf6229 · the viewer’s account under a new address keeps its unanswered proposal: the same one after a reload', async ({
  context,
}) => {
  await serve(context)
  const { page, form, first } = await lostOnTasks(context)
  const purpose = form.getByLabel('Purpose (optional)')
  expect(first.body).toMatchObject({ goalId: WORK_GOAL, purpose: 'Check the budgets agree', allowanceUsd: 0.5 })
  const k1 = keyOf(DAVIDE, WORK_PROJECT, WORK_GOAL)
  const keptAsSent = () => ({ [k1]: { key: first.key, request: first.body }, [OTHER_PART]: {} })
  const parsed = async () =>
    Object.fromEntries(Object.entries(await tabHolds(page)).map(([k, v]) => [k, JSON.parse(v) as unknown]))
  expect(await parsed()).toEqual(keptAsSent())
  await expect.poll(() => signedInAs(page)).toBe(DAVIDE.email)

  // Davide changes his address, in another tab: Supabase's client there tells this one, the same account updated.
  await anotherTab(context, session(RENAMED), 'USER_UPDATED')
  await expect.poll(() => signedInAs(page)).toBe(RENAMED.email)
  expect(await parsed()).toEqual(keptAsSent())
  expect(await unexpectedOf(page)).toEqual([])
  await initiallyReady(page)
  await expect(account(page)).toBeVisible()
  await expect.poll(() => signedInAs(page)).toBe(RENAMED.email)
  expect(await parsed()).toEqual(keptAsSent())

  // Under the new address, the form finds the same proposal, frozen, and proposes it again: its key, its request.
  await page.getByRole('button', { name: 'Review sources' }).first().click()
  await expect(form.getByRole('alert')).toHaveText(
    'An earlier proposal may already be recorded. Propose again to check; it is the same proposal, never a second one.',
  )
  await expect(purpose).toHaveValue('Check the budgets agree')
  await expect(purpose).toHaveJSProperty('readOnly', true)
  await expect(form.getByRole('checkbox', { name: 'Press plan v2' })).toBeChecked()
  await expect(form.getByRole('checkbox', { name: 'Launch brief v3' })).toBeDisabled()
  await form.getByRole('button', { name: 'Propose again' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Proposed.' })).toBeVisible()
  const sent = await sentTo(page)
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(first)
  // Answered: nothing is kept.
  await expect.poll(() => tabHolds(page)).toEqual(only(OTHER_PART))
  // Every request the app made, before the reload and after it, was the fixture's to answer.
  expect(await unexpectedOf(page)).toEqual([])
})

test('codex · 1581b4f0 · another account at the same address finds nothing of the viewer’s open proposal: its form, its reads, its key', async ({
  context,
}) => {
  await serve(context)
  const { page, first } = await lostOnTasks(context)
  const asked = askedOf(page)
  const board = `GET /api/v1/projects/${WORK_PROJECT}/plans`
  expect(await asked).toContain(`${board} by ${DAVIDE.id}`)
  expect(await unexpectedOf(page)).toEqual([])

  // Another account, at Davide's address (another subject), comes in from another tab while his form is open.
  await anotherTab(context, session(SAME_ADDRESS))
  await expect.poll(() => tabHolds(page)).toEqual(only(OTHER_PART))
  // Nothing of Davide's stays on the screen: not the form he left open with K1 frozen, nor a way to send it again.
  await expect(page.getByRole('button', { name: 'Propose again' })).toHaveCount(0)
  await expect(page.getByRole('form', { name: 'Review sources' })).toHaveCount(0)
  // Nor what was read for him: the board, and what Sophia offers the viewer (kept fresh for 30 s, under the address
  // both accounts share), are read afresh under the new account's token.
  await expect.poll(() => askedOf(page)).toContain(`${board} by ${SAME_ADDRESS.id}`)
  await expect.poll(() => askedOf(page)).toContain(`${board}/source-review by ${SAME_ADDRESS.id}`)

  // The new account's own proposal is its own: a fresh form, a new key, sent under its token and kept under it.
  await page.getByRole('button', { name: 'Review sources' }).first().click()
  const form = page.getByRole('form', { name: 'Review sources' })
  await expect(form.getByRole('alert')).toHaveCount(0)
  await expect(form.getByLabel('Purpose (optional)')).toHaveValue('')
  await form.getByRole('checkbox', { name: 'Launch brief v3' }).check()
  await form.getByRole('button', { name: 'Propose review' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Proposed.' })).toBeVisible()
  const sent = await sentTo(page)
  expect(sent).toHaveLength(2)
  expect(sent[1]?.key).not.toBe(first.key)
  const proposals = (await askedOf(page)).filter((a) => a.startsWith('POST ') && a.includes('/plans/source-review'))
  expect(proposals).toEqual([
    `POST /api/v1/projects/${WORK_PROJECT}/plans/source-review by ${DAVIDE.id}`,
    `POST /api/v1/projects/${WORK_PROJECT}/plans/source-review by ${SAME_ADDRESS.id}`,
  ])
  await expect.poll(() => tabHolds(page)).toEqual(only(OTHER_PART))
  expect(await unexpectedOf(page)).toEqual([])
})

test('codex · a06db118 · the next account’s first render reads nothing the last one’s cache held', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/work?work=lost`)
  // What Sophia offers Davide is read and cached, under the address both accounts share.
  await expect(page.getByRole('button', { name: 'Review sources' }).first()).toBeVisible()
  const offer = `/api/v1/projects/${WORK_PROJECT}/plans/source-review`
  // The next account's own read of it waits, and from now on every "Review sources" the page adds is counted.
  await page.evaluate(
    ([by, path]) => {
      window.appFixture?.hold(by, path)
      window.reviewSourcesAdded = 0
      new MutationObserver((records) => {
        for (const added of records.flatMap((r) => [...r.addedNodes])) {
          const buttons = added instanceof HTMLElement ? [added, ...added.querySelectorAll('button')] : []
          if (buttons.some((b) => b.tagName === 'BUTTON' && b.textContent === 'Review sources')) {
            window.reviewSourcesAdded = (window.reviewSourcesAdded ?? 0) + 1
          }
        }
      }).observe(document, { subtree: true, childList: true })
    },
    [SAME_ADDRESS.id, offer] as const,
  )
  await anotherTab(context, session(SAME_ADDRESS))
  await expect.poll(() => askedOf(page)).toContain(`GET ${offer} by ${SAME_ADDRESS.id}`)
  // Until the next account's own answer comes, nothing offered to Davide was shown to it, not even for a frame.
  expect(await page.evaluate(() => window.reviewSourcesAdded)).toBe(0)
  await expect(page.getByRole('button', { name: 'Review sources' })).toHaveCount(0)
  await page.evaluate(() => window.appFixture?.release())
  await expect(page.getByRole('button', { name: 'Review sources' }).first()).toBeVisible()
  expect(await unexpectedOf(page)).toEqual([])
})

test('sign out · one that fails says so, the person still in; Try again signs out (Codex P2 on #410)', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  // The browser's storage refuses to let the session go while the root says so: the sign-out fails, the session stays.
  await page.evaluate((key) => {
    const removeItem = Storage.prototype.removeItem.bind(localStorage)
    Storage.prototype.removeItem = (name: string) => {
      if (name === key && document.documentElement.dataset['refuse'] === 'yes') throw new Error('Storage refused')
      removeItem(name)
    }
    document.documentElement.dataset['refuse'] = 'yes'
  }, SESSION_KEY)
  await account(page).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  const toast = page.locator('.toast')
  await expect(toast).toContainText('Couldn’t sign out: this device is still signed in.')
  await expect(account(page)).toBeVisible()
  await page.evaluate(() => {
    delete document.documentElement.dataset['refuse']
  })
  await toast.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('input[type="email"]')).toBeVisible()
})

/** A member invitation for Luis's address, opened by Davide: the join page offers to sign out and continue as Luis. */
const FOR_LUIS = {
  projectTitle: 'Fixture project',
  inviterName: 'Ana',
  kind: 'member',
  role: 'editor',
  email: LUIS.email,
  expiresAt: '2099-01-01T00:00:00Z',
  session: null,
  state: 'open',
}

test('join · a sign-out that fails says so, the person still in; Try again signs out (invite-sign-out-failure.md)', async ({
  context,
}) => {
  await serve(context)
  // The invitation's preview, answered in the page (serve's API answers nothing else).
  await context.route(`${APP}/api/v1/join/preview`, (route) => route.fulfill({ json: FOR_LUIS }))
  const page = await signedInTab(context, DAVIDE)
  // The link's token, kept on this device as the join page keeps it (JoinFlow's PENDING).
  await page.evaluate(() =>
    localStorage.setItem('sophia.join', JSON.stringify({ token: 'synthetic-join-token-0001', at: Date.now() })),
  )
  await page.goto(`${APP}/join`)
  const signOut = page.getByRole('button', { name: `Sign out and continue as ${LUIS.email}` })
  await expect(signOut).toBeVisible()
  // The browser's storage refuses to let the session go while the root says so, as in #410's check above.
  await page.evaluate((key) => {
    const removeItem = Storage.prototype.removeItem.bind(localStorage)
    Storage.prototype.removeItem = (name: string) => {
      if (name === key && document.documentElement.dataset['refuse'] === 'yes') throw new Error('Storage refused')
      removeItem(name)
    }
    document.documentElement.dataset['refuse'] = 'yes'
  }, SESSION_KEY)
  await signOut.click()
  await expect(page.getByRole('alert')).toHaveText(
    'Couldn’t sign out: this device is still signed in. Check your connection and try again.',
  )
  // Still in, on the same page: the line naming who is in stays.
  await expect(page.getByText(`you’re signed in as ${DAVIDE.email}`)).toBeVisible()
  await page.evaluate(() => {
    delete document.documentElement.dataset['refuse']
  })
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText(`Sign in with ${LUIS.email}`, { exact: false })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('codex · 6e9e2a9b · signing out forgets every proposal at once, before the Auth service answers', async ({
  context,
}) => {
  const held = Promise.withResolvers<void>()
  const calls = await serve(context, held.promise)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  await expect.poll(() => tabHolds(page)).toEqual(only(...DAVIDES, OTHER_PART))
  await account(page).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect.poll(() => calls.filter((c) => c.endsWith('/auth/v1/logout')).length).toBe(1)
  // The sign-out is still on its way (its answer is held), and nothing of anyone's is kept.
  expect(await tabHolds(page)).toEqual(only(OTHER_PART))
  expect(await account(page).isVisible()).toBe(true)
  held.resolve()
  await expect(page.locator('input[type="email"]')).toBeVisible()
  expect(await tabHolds(page)).toEqual(only(OTHER_PART))
})

test('sign out everywhere · a logout that fails signs out here, and the sign-in says the others may still be in (Codex P1 on #410)', async ({
  context,
}) => {
  const calls = await serve(context, undefined, 503)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await account(page).click()
  await page.getByRole('menuitem', { name: 'Settings…' }).click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await settings.getByRole('button', { name: 'Sign out of all devices' }).click()
  await settings.getByRole('button', { name: 'Sign out everywhere' }).click()
  await expect.poll(() => calls.filter((c) => c.endsWith('/auth/v1/logout')).length).toBe(1)
  await expect(page.locator('input[type="email"]')).toBeVisible()
  await expect(page.getByText('Your other devices may still be signed in', { exact: false })).toBeVisible()
})

test('codex · 6e9e2a9b · a sign-out in another tab forgets every proposal here', async ({ context }) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  await expect.poll(() => tabHolds(page)).toEqual(only(...DAVIDES, OTHER_PART))
  await anotherTab(context, null)
  await expect(page.locator('input[type="email"]')).toBeVisible()
  await expect.poll(() => tabHolds(page)).toEqual(only(OTHER_PART))
})

// --- Browser-account stores: viewer state and personal flags key by the account (token subject), not the email. ---

const personalFlagOf = (subject: string, flag: string) => `sophia.personal.${flag}.v1.${subject}`
const viewerKeyOf = (subject: string, project: string) => `sophia.viewer.v1.${subject}.${project}`

/** Press Enter from Home (body focused) to navigate to the last-visited place. */
async function enterFromHome(page: Page) {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  })
  await page.keyboard.press('Enter')
}

test('browser-account · navigating to Work stores the flag under the subject, and Enter restores it after an email change', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  // Navigate to Work via shortcut: Places writes `last = work` under the subject.
  await page.keyboard.press('w')
  await expect(page.locator('div.places[data-place="work"]')).toBeVisible()
  const flagKey = personalFlagOf(DAVIDE.id, 'last')
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), flagKey)).toBe('work')
  // No entry was written under the email (the old bug's key).
  const emailFlagKey = personalFlagOf(DAVIDE.email, 'last')
  expect(await page.evaluate((k) => localStorage.getItem(k), emailFlagKey)).toBeNull()
  // Go Home, then Enter: the app reads the subject flag and goes to Work.
  await page.keyboard.press('h')
  await expect(page.locator('div.places[data-place="home"]')).toBeVisible()
  await enterFromHome(page)
  await expect(page.locator('div.places[data-place="work"]')).toBeVisible()
  // Davide changes address from another tab: USER_UPDATED, same subject.
  await page.keyboard.press('h')
  await expect(page.locator('div.places[data-place="home"]')).toBeVisible()
  await anotherTab(context, session(RENAMED), 'USER_UPDATED')
  await expect.poll(() => signedInAs(page)).toBe(RENAMED.email)
  // Enter still goes to Work: same subject, same stored flag.
  await enterFromHome(page)
  await expect(page.locator('div.places[data-place="work"]')).toBeVisible()
})

test('browser-account · another subject at the same address enters Personal, not the first subject stored Work', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  // Seed: Davide's subject flag says Work; a conflicting legacy email flag also says Work.
  const davideFlagKey = personalFlagOf(DAVIDE.id, 'last')
  const emailFlagKey = personalFlagOf(DAVIDE.email, 'last')
  await page.evaluate(
    ([sk, ek]) => {
      localStorage.setItem(sk, 'work')
      localStorage.setItem(ek, 'work')
    },
    [davideFlagKey, emailFlagKey] as const,
  )
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  // Another account at the same address comes in: a different subject.
  await anotherTab(context, session(SAME_ADDRESS))
  await expect.poll(() => signedInAs(page)).toBe(SAME_ADDRESS.email)
  // Enter from Home: the new account has no flag of its own, so it goes to Personal (default),
  // not Work (which would mean it read Davide's subject flag or the legacy email flag).
  await enterFromHome(page)
  await expect(page.locator('.places[data-place="personal"]')).toBeVisible()
  // Davide's flag is untouched.
  expect(await page.evaluate((k) => localStorage.getItem(k), davideFlagKey)).toBe('work')
})

test('browser-account · a legacy email-keyed flag is not read: Enter goes to Personal, not the legacy Work', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  // A legacy entry keyed by the email says Work; no entry under the subject.
  const legacyFlagKey = personalFlagOf(DAVIDE.email, 'last')
  await page.evaluate((k) => localStorage.setItem(k, 'work'), legacyFlagKey)
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  // Enter from Home: the subject has no flag, so the app goes to Personal (default).
  // If the app read the legacy email key, it would go to Work — that is the old bug.
  await enterFromHome(page)
  await expect(page.locator('.places[data-place="personal"]')).toBeVisible()
  // The legacy entry is still on the device, undisturbed but never read.
  expect(await page.evaluate((k) => localStorage.getItem(k), legacyFlagKey)).toBe('work')
})

test('personal · on paper, her light rises from Home into its own breath: nothing jumps as the motion ends', async ({
  context,
}) => {
  // Her light arrives from Home's door (usePlaceMotion), then the motion is dropped and her breath (personal.css) shows
  // as it is: on paper that breath is softer (--ambient-peak, ci-light-by-hour-contrast.md), so a rise to full strength
  // would snap down as the motion ends.
  await serve(context)
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  await page.addInitScript(() => localStorage.setItem('sophia.theme', 'light'))
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  // Her light's opacity at every frame it shows, from the first, for about two seconds: past the motion's end.
  const frames = page.evaluate(
    () =>
      new Promise<number[]>((done) => {
        const seen: number[] = []
        const tick = () => {
          const light = document.querySelector('.c3-space.you .c3-ambient')
          if (light?.getClientRects().length) seen.push(parseFloat(getComputedStyle(light).opacity))
          if (seen.length < 120) requestAnimationFrame(tick)
          else done(seen)
        }
        requestAnimationFrame(tick)
      }),
  )
  await enterFromHome(page)
  await expect(page.locator('.places[data-place="personal"]')).toBeVisible()
  const seen = await frames
  const drop = Math.max(0, ...seen.slice(1).map((o, i) => (seen[i] ?? o) - o))
  expect(drop, seen.map((o) => o.toFixed(2)).join(' ')).toBeLessThan(0.15)
})

test('browser-account · viewer-state lens restores under same subject after email change, resets for another subject', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  // Seed: Davide's viewer state has lens=explore for the project.
  const davideViewerKey = viewerKeyOf(DAVIDE.id, WORK_PROJECT)
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [
    davideViewerKey,
    JSON.stringify({ lens: 'explore', drafts: {} }),
  ] as const)
  // Navigate to the project's studio: the lens should restore from the seeded state.
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/studio?work=lost`)
  await expect(account(page)).toBeVisible()
  await expect(page.locator('#lens-explore[aria-selected="true"]')).toBeVisible()
  // Davide changes address: same subject, the lens stays.
  await anotherTab(context, session(RENAMED), 'USER_UPDATED')
  await expect.poll(() => signedInAs(page)).toBe(RENAMED.email)
  await expect(page.locator('#lens-explore[aria-selected="true"]')).toBeVisible()
  // Another subject at the same address: no seeded viewer state, so the default lens (converse) shows.
  await anotherTab(context, session(SAME_ADDRESS))
  await expect.poll(() => signedInAs(page)).toBe(SAME_ADDRESS.email)
  await expect(page.locator('#lens-converse[aria-selected="true"]')).toBeVisible()
  // Davide's stored viewer state is untouched.
  expect(await page.evaluate((k) => localStorage.getItem(k), davideViewerKey)).toContain('"explore"')
})

test('browser-account · pending Start survives USER_UPDATED: started conversation appears without reload', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/conversations?work=lost`)
  const list = page.locator('section[aria-label="All conversations"]')
  await expect(list).toBeVisible()
  // The seeded list has 3 conversations.
  await expect(list.locator('.conv-row')).toHaveCount(3)
  // Hold POST only on the start endpoint (same path as the GET list read; holding both would race).
  const startPath = `/api/v1/projects/${WORK_PROJECT}/conversations`
  await page.evaluate(([by, path]) => window.appFixture?.hold(by, path, 'POST'), [DAVIDE.id, startPath] as const)
  // Open the new conversation form, turn off Ask Sophia (no feed-publishing answer), and start one.
  await page.getByRole('button', { name: 'New conversation' }).click()
  const form = page.getByRole('form', { name: 'New conversation' })
  await form.getByRole('radio', { name: 'Message team' }).check()
  await form.getByLabel('Question').fill('Which numbers need checking?')
  await form.getByRole('button', { name: 'Start' }).click()
  await expect(form.getByRole('button', { name: 'Starting…' })).toBeVisible()
  // Verify the held POST was actually reached before changing the identity.
  await expect.poll(() => askedOf(page)).toContain(`POST ${startPath} by ${DAVIDE.id}`)
  // While the start is in flight, Davide changes email from another tab.
  await anotherTab(context, session(RENAMED), 'USER_UPDATED')
  await expect.poll(() => signedInAs(page)).toBe(RENAMED.email)
  // Barrier: the rendered list still shows the original 3 conversations (on da769 the changed-email key
  // triggers a refetch that settles here; on the fix the cached data is already in place).
  await expect(list.locator('.conv-row')).toHaveCount(3)
  // Release the held POST: the callback must write to the stable-account cache key, so the started
  // conversation appears in the list without feed event or reload.
  await page.evaluate(() => window.appFixture?.release())
  await expect(list.locator('.conv-row').filter({ hasText: 'Which numbers need checking?' })).toBeVisible()
  expect(await unexpectedOf(page)).toEqual([])
})

test('browser-account · pending Send survives USER_UPDATED: sent message appears without reload', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/conversations?work=lost`)
  const list = page.locator('section[aria-label="All conversations"]')
  await expect(list).toBeVisible()
  // Open the first conversation (reading): its newest page has 6 messages.
  const READING = '00000000-0000-4000-8000-0000000000c1'
  await list.locator('.conv-row').first().click()
  await expect(page.locator('.conv-open')).toBeVisible()
  const MESSAGE_COUNT = 6
  await expect(page.locator('.conv-msg')).toHaveCount(MESSAGE_COUNT)
  // Turn off Ask Sophia so no feed-publishing answer is scheduled.
  await page.getByRole('radio', { name: 'Message team' }).check()
  // Hold POST only on the send endpoint (GET messages uses the same path prefix; holding both would race).
  const sendPath = `/api/v1/conversations/${READING}/messages`
  await page.evaluate(([by, path]) => window.appFixture?.hold(by, path, 'POST'), [DAVIDE.id, sendPath] as const)
  // Type and send a message.
  const field = page.getByLabel('Continue this conversation')
  await field.fill('Check the March figures')
  await page.keyboard.press('Enter')
  // Verify the held POST was actually reached before changing the identity.
  await expect.poll(() => askedOf(page)).toContain(`POST ${sendPath} by ${DAVIDE.id}`)
  // While the send is in flight, Davide changes email from another tab.
  await anotherTab(context, session(RENAMED), 'USER_UPDATED')
  await expect.poll(() => signedInAs(page)).toBe(RENAMED.email)
  // Barrier: the rendered transcript still shows the original messages (on da769 the changed-email key
  // triggers a refetch that settles here; on the fix the cached data is already in place).
  await expect(page.locator('.conv-msg')).toHaveCount(MESSAGE_COUNT)
  // Release the held POST: the callback must write to the stable-account cache key, so the sent message
  // appears in the thread without feed event or reload.
  await page.evaluate(() => window.appFixture?.release())
  await expect(page.locator('.conv-msg').filter({ hasText: 'Check the March figures' })).toBeVisible()
  expect(await unexpectedOf(page)).toEqual([])
})

/** The account a request's bearer token names (its `sub`), unverified: the synthetic sessions sign nothing. */
function subjectOfRequest(authorization: string | undefined): string {
  const payload = /^Bearer [^.]+\.([^.]+)\./u.exec(authorization ?? '')?.[1]
  const claims: unknown = payload ? JSON.parse(Buffer.from(payload, 'base64url').toString()) : null
  const sub: unknown = typeof claims === 'object' && claims !== null ? Reflect.get(claims, 'sub') : null
  return typeof sub === 'string' ? sub : 'nobody'
}

test('browser-account · another account at the same address sends its own Unarchive key, never the last one’s unanswered one (Codex on #473)', async ({
  context,
}) => {
  await serve(context)
  const archivedProject = { projectId: WORK_PROJECT, title: 'Old pilot', role: 'admin', members: 2 }
  const listed = { ...archivedProject, room: null, nextSession: null, releases: [] }
  await context.route(`${APP}/api/v1/projects`, (route) => route.fulfill({ json: { projects: [], personalEpoch: 1 } }))
  await context.route(`${APP}/api/v1/projects/archived`, (route) =>
    route.fulfill({ json: { projects: [listed], personalEpoch: 1 } }),
  )
  // Each Unarchive, with the account its token names and its key. Davide's first waits until let go, then its reply
  // is lost; any other is answered.
  const sent: { by: string; key: string | undefined }[] = []
  const held = Promise.withResolvers<void>()
  await context.route(`${APP}/api/v1/projects/${WORK_PROJECT}/archive`, async (route) => {
    const headers = route.request().headers()
    const by = subjectOfRequest(headers.authorization)
    sent.push({ by, key: headers['idempotency-key'] })
    if (by === DAVIDE.id && sent.length === 1) {
      await held.promise
      return route.abort('failed')
    }
    return route.fulfill({ json: { projectId: WORK_PROJECT, archived: false, cursor: '2' } })
  })
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  const work = page.locator('[data-place-view="work"]')
  const unarchive = async () => {
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    })
    await page.keyboard.press('w')
    await work.getByRole('button', { name: 'Archived (1)' }).click()
    await work.getByRole('button', { name: 'Unarchive' }).click()
  }
  // Davide's Unarchive is on its way when another account at his address comes in.
  await unarchive()
  await expect.poll(() => sent.length).toBe(1)
  await anotherTab(context, session(SAME_ADDRESS))
  await expect.poll(() => signedInAs(page)).toBe(SAME_ADDRESS.email)
  // Its list is read while Davide's write still has no answer, which then never comes.
  await expect(work.getByRole('button', { name: 'Archived (1)' })).toBeVisible()
  const lost = page.waitForEvent('requestfailed', (r) => r.url().endsWith('/archive'))
  held.resolve()
  await lost
  // Its own Unarchive is its own write: never Davide's key, sent under its token.
  await unarchive()
  await expect.poll(() => sent.length).toBe(2)
  expect(sent.map((s) => s.by)).toEqual([DAVIDE.id, SAME_ADDRESS.id])
  expect(sent[1]?.key).toBeTruthy()
  expect(sent[1]?.key).not.toBe(sent[0]?.key)
})

test('browser-account · blocked storage does not break navigation or account transitions', async ({ context }) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  // Block getItem/setItem for Sophia per-account prefixes only; the Supabase session stays readable.
  await page.evaluate(() => {
    const real = { getItem: localStorage.getItem.bind(localStorage), setItem: localStorage.setItem.bind(localStorage) }
    localStorage.getItem = (key: string) => {
      if (key.startsWith('sophia.personal.') || key.startsWith('sophia.viewer.'))
        throw new DOMException('blocked', 'SecurityError')
      return real.getItem(key)
    }
    localStorage.setItem = (key: string, value: string) => {
      if (key.startsWith('sophia.personal.') || key.startsWith('sophia.viewer.'))
        throw new DOMException('blocked', 'SecurityError')
      real.setItem(key, value)
    }
  })
  // Navigation still works: the flag is not stored (storage is blocked), but the app does not crash.
  await page.keyboard.press('w')
  await expect(page.locator('.places[data-place="work"]')).toBeVisible()
  // Another account coming in still works.
  await anotherTab(context, session(SAME_ADDRESS))
  await expect.poll(() => signedInAs(page)).toBe(SAME_ADDRESS.email)
})

test('browser-account · at Home the palette and the index know the places’ keys (docs/plans/places-commands.md)', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/`)
  await expect(account(page)).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: 'Commands' })
  await expect(palette).toBeVisible()
  const words = (await palette.getByRole('option').allInnerTexts()).join('\n')
  for (const w of ['Home', 'Personal', 'Your projects', 'Your data', 'Lock your space', 'Your notes']) {
    expect(words).toContain(w)
  }
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+/')
  const index = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await expect(index).toBeVisible()
  await expect(index.locator('.keys-list li')).toContainText([/Home\s*H$/, /Personal\s*P$/, /Your projects\s*W$/])
  await expect(index.locator('.keys-list li')).toContainText([
    /Your data\s*D$/,
    /Lock your space\s*L$/,
    /Your notes\s*T$/,
  ])
  await page.keyboard.press('Escape')
  await account(page).click()
  await expect(page.getByRole('menuitem', { name: /Keyboard shortcuts/ })).toBeVisible()
})

test('browser-account · at Home the palette’s veil covers the page, not the bar alone (Codex on #243)', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/`)
  await expect(account(page)).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('dialog', { name: 'Commands' })).toBeVisible()
  const veil = await page.locator('.palette-veil').boundingBox()
  const size = page.viewportSize()
  expect(veil?.height).toBe(size?.height)
  expect(veil?.width).toBe(size?.width)
})

/** A project as the list reads it, known by its title. */
const listed = (projectId: string, title: string) => ({
  projectId,
  title,
  role: 'editor',
  members: 3,
  room: null,
  nextSession: null,
  releases: [],
})

/** Seven projects, past the five where Work offers finding one (find-projects.md). */
function seven() {
  const titles = [
    'Copper launch',
    'Fixture project',
    'Another project',
    'Atlas',
    'Beacon',
    'Delta pitch',
    'Ember notes',
  ]
  return titles.map((title, i) =>
    listed(title === 'Fixture project' ? WORK_PROJECT : `00000000-0000-4000-8000-0000000000c${String(i)}`, title),
  )
}

/** The seven as the project list, answered in place of serve()'s unavailable API (a later route wins). */
async function sevenProjects(context: BrowserContext) {
  const projects = seven()
  await context.route(`${APP}/api/v1/projects`, (route) => route.fulfill({ json: { projects, personalEpoch: 1 } }))
}

test('browser-account · past five projects, Work finds one by its title and orders them A–Z (find-projects.md)', async ({
  context,
}) => {
  await serve(context)
  await sevenProjects(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  await page.keyboard.press('w')
  const work = page.locator('[data-place-view="work"]')
  const titles = work.locator('.c3-proj h3')
  const field = work.getByRole('searchbox', { name: 'Find a project' })
  await expect(titles).toHaveCount(7)
  // The list keeps the row that scrolls, under the finder, and the finder keeps the column (Codex on #347).
  await page.setViewportSize({ width: 1280, height: 560 })
  // Polled: the view's entrance moves the column a few pixels until it settles.
  const laid = () =>
    work.evaluate((section) => {
      const box = (s: string) => section.querySelector(s)?.getBoundingClientRect()
      const list = section.querySelector('.c3-projects')
      const [head, find, all] = [box('.c3-head'), box('.c3-find'), section.getBoundingClientRect()]
      return {
        scrolls: !!list && list.scrollHeight > list.clientHeight,
        inside: !!list && list.getBoundingClientRect().bottom <= all.bottom + 1,
        column: !!head && !!find && Math.abs(head.left - find.left) < 1 && Math.abs(head.width - find.width) < 1,
      }
    })
  await expect.poll(laid).toEqual({ scrolls: true, inside: true, column: true })
  await field.fill('copper')
  await expect(titles).toHaveText(['Copper launch'])
  await field.fill('nothing like it')
  // Said to a screen reader too; New project stays, for the project not made yet (Codex on #347).
  await expect(work.getByRole('status')).toContainText('No project is called «nothing like it»')
  await expect(work.getByRole('button', { name: 'New project' })).toBeVisible()
  await work.locator('.c3-none').getByRole('button', { name: 'Clear' }).click()
  await expect(titles).toHaveCount(7)
  await expect(field).toBeFocused()
  await work.getByRole('radio', { name: 'A–Z' }).click()
  await expect(titles).toHaveText([
    'Another project',
    'Atlas',
    'Beacon',
    'Copper launch',
    'Delta pitch',
    'Ember notes',
    'Fixture project',
  ])
})

test('browser-account · ⌘K opens a project by its name (find-projects.md)', async ({ context }) => {
  await serve(context)
  await sevenProjects(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: 'Commands' })
  // Blank, the palette names no project.
  expect((await palette.getByRole('option').allInnerTexts()).join('\n')).not.toContain('Open Fixture project')
  await page.keyboard.type('fixture')
  await expect(palette.getByRole('option').first()).toContainText('Open Fixture project')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(WORK_PROJECT))
})

// The reliability baseline's gap #2 (reliability-retry-5xx-and-write-timeouts.md): what Render's proxy answers while a
// deploy or a cold start runs, a 502 page with no contract body, is asked again by a read. The project list goes through
// the network here (this page fakes no fetch), so the proxy's page is the browser's own reply.
test('reliability · the project list answered twice by a proxy’s 502 page loads by itself, nothing pressed', async ({
  context,
}) => {
  await serve(context)
  const projects = seven()
  let asked = 0
  await context.route(`${APP}/api/v1/projects`, (route) => {
    asked += 1
    if (asked <= 2)
      return route.fulfill({
        status: 502,
        contentType: 'text/html',
        body: '<html><head><title>502 Bad Gateway</title></head><body><h1>Bad Gateway</h1></body></html>',
      })
    return route.fulfill({ json: { projects, personalEpoch: 1 } })
  })
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  await page.keyboard.press('w')
  const work = page.locator('[data-place-view="work"]')
  // TanStack's own waits, 1 s then 2 s, and the list; well before the list's 20 s interval would read it again.
  await expect(work.locator('.c3-proj h3')).toHaveCount(7, { timeout: 8000 })
  await expect(work.getByRole('alert')).toHaveCount(0)
  expect(asked).toBe(3)
})

// Review P2 on the same branch: a gateway timeout may come after the API committed. A new project answered by a 504 page
// is an unknown outcome: the press sends it again under the same Idempotency-Key, so the server records one project.
test('reliability · a new project answered by a proxy’s 504 page is sent again with the same key: one project', async ({
  context,
}) => {
  await serve(context)
  const projects = seven()
  const keys: string[] = []
  const recorded = new Set<string>()
  await context.route(`${APP}/api/v1/projects`, (route) => {
    const request = route.request()
    if (request.method() !== 'POST') return route.fulfill({ json: { projects, personalEpoch: 1 } })
    const key = request.headers()['idempotency-key'] ?? ''
    keys.push(key)
    const first = !recorded.has(key)
    recorded.add(key) // the API commits under the key; a key seen before gets the same project back
    if (keys.length === 1)
      return route.fulfill({
        status: 504,
        contentType: 'text/html',
        body: '<html><head><title>504 Gateway Timeout</title></head><body><h1>Gateway Timeout</h1></body></html>',
      })
    return route.fulfill({ status: first ? 201 : 200, json: { projectId: WORK_PROJECT, cursor: '1' } })
  })
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  await page.keyboard.press('w')
  const work = page.locator('[data-place-view="work"]')
  await expect(work.locator('.c3-proj h3')).toHaveCount(7)
  await work.getByRole('button', { name: 'New project' }).click()
  const form = work.locator('form.c3-newproj')
  await form.getByLabel('Project name').fill('Harbour pilot')
  const start = form.locator('button[type="submit"]')
  await start.click()
  await expect.poll(() => keys.length).toBe(1)
  // The outcome is unknown: the person presses again, and the same intent goes, under its key.
  await expect(start).toBeEnabled()
  await start.click()
  await expect.poll(() => keys.length).toBe(2)
  expect(keys[1]).toBe(keys[0])
  expect(recorded.size).toBe(1)
  await expect(page).toHaveURL(new RegExp(WORK_PROJECT))
})

// The reliability baseline's gap #3 (auth-session-renewal.md): a laptop that wakes past its token's hour asks the API
// before supabase-js has refreshed, and the API answers 401. `expireToken` is that moment: every token the API has seen
// is refused from now on, and the synthetic Auth renews Davide's session when asked. The person is still signed in, so
// the read, the feed and the write go on, after one refresh, and «You’ve been signed out» is never said.

/** The conversation open as the view opens (reading, the first row): its newest page has 6 messages. */
const READING = '00000000-0000-4000-8000-0000000000c1'
/** The second row's (Short or long briefs?), read only once opened: 2 messages. */
const BRIEFS = '00000000-0000-4000-8000-0000000000c2'

/** Davide on `view` of the project (`work=lost`), his session renewed when the app asks; the Auth service's calls. */
async function renewableIn(context: BrowserContext, view: string) {
  renewing.set(context, DAVIDE)
  const calls = await serve(context)
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/${view}?work=lost`)
  return { page, calls }
}

/** How many refreshes the app asked the synthetic Auth for. */
const refreshes = (calls: readonly string[]) => calls.filter((c) => c === 'POST /synthetic-auth/auth/v1/token').length
const refusedOf = (page: Page) => page.evaluate(() => [...(window.appFixture?.refused ?? [])])
const keysOf = (page: Page) => page.evaluate(() => [...(window.appFixture?.keys ?? [])])
const signedOutNotice = (page: Page) => page.getByRole('heading', { name: 'You’ve been signed out' })
const pill = (page: Page) => page.locator('.topbar .connection')

const rows = (page: Page) => page.locator('section[aria-label="All conversations"] .conv-row')

/** The conversations' list read, and the first one open with its 6 messages: every read the view opens with is in. */
async function readingOpen(page: Page) {
  await expect(rows(page)).toHaveCount(3)
  await expect(page.locator('.conv-open')).toBeVisible()
  await expect(page.locator('.conv-msg')).toHaveCount(6)
}

/**
 * The page has asked the API nothing for a second: a project event's refresh (the snapshot, the archived list) is in,
 * so the request the check makes next is the one that meets an expired token, not a refresh that renewed it before.
 */
async function quiet(page: Page) {
  let last = -1
  await expect
    .poll(
      async () => {
        const now = (await askedOf(page)).length
        const still = now === last
        last = now
        return still
      },
      { intervals: [1000] },
    )
    .toBe(true)
}

test('session · a conversation opened after the token expired shows its messages: one refresh, asked again (gap #3)', async ({
  context,
}) => {
  const { page, calls } = await renewableIn(context, 'conversations')
  await readingOpen(page)
  await quiet(page)
  await page.evaluate(() => window.appFixture?.expireToken())
  await rows(page).nth(1).click()
  await expect(page.locator('.conv-msg').filter({ hasText: 'One page. Anything longer, nobody reads.' })).toBeVisible()
  await expect(page.locator('.conv-msg')).toHaveCount(2)
  expect(await refusedOf(page)).toContain(`GET /api/v1/projects/${WORK_PROJECT}/conversations/${BRIEFS}/messages`)
  expect(refreshes(calls)).toBe(1)
  await expect(signedOutNotice(page)).toHaveCount(0)
  expect(await unexpectedOf(page)).toEqual([])
})

/**
 * Another tab of this browser signs in as `person` and keeps the session where every tab reads it, and its word hasn't
 * reached this tab yet (no BroadcastChannel message): supabase-js here reads that session on its next look.
 */
async function storedByAnotherTab(context: BrowserContext, person: Person) {
  const other = await context.newPage()
  await other.goto(`${APP}/favicon.svg`)
  await other.evaluate(([key, kept]) => localStorage.setItem(key, JSON.stringify(kept)), [
    SESSION_KEY,
    session(person),
  ] as const)
  await other.close()
}

// Independent review, P1: the session a renewal reads is the storage every tab shares. Another tab signed in as Luis,
// not yet heard here, must never lend his token to Davide's refused read: no request goes out as Luis, and the read
// fails as it did before renewals.
test('session · another account signed in by another tab, not yet heard here: Davide’s refused read is never sent as them (review P1)', async ({
  context,
}) => {
  const { page, calls } = await renewableIn(context, 'conversations')
  await readingOpen(page)
  await quiet(page)
  await storedByAnotherTab(context, LUIS)
  await page.evaluate(() => window.appFixture?.expireToken())
  await rows(page).nth(1).click()
  const briefs = `GET /api/v1/projects/${WORK_PROJECT}/conversations/${BRIEFS}/messages`
  await expect.poll(() => refusedOf(page)).toContain(briefs)
  const cannotRead = page.getByText('This conversation can’t be read now.')
  await expect(cannotRead.or(page.locator('.conv-msg').filter({ hasText: 'One page.' }))).toBeVisible()
  expect((await askedOf(page)).filter((a) => a.endsWith(` by ${LUIS.id}`))).toEqual([])
  await expect(cannotRead).toBeVisible()
  expect(refreshes(calls)).toBe(0)
})

test('session · the feed dropped after the token expired comes back up to date, never «signed out» (gap #3)', async ({
  context,
}) => {
  const { page, calls } = await renewableIn(context, 'studio')
  await expect(pill(page)).toHaveAttribute('data-state', 'live')
  const stream = `GET /api/v1/projects/${WORK_PROJECT}/events by ${DAVIDE.id}`
  const streamAsks = async () => (await askedOf(page)).filter((a) => a === stream).length
  const before = await streamAsks()
  await page.evaluate(() => {
    window.appFixture?.expireToken()
    window.appFixture?.dropStream()
  })
  // The feed asked for its stream again, and the expired token was met: by the stream, or by the snapshot's read when
  // that asks first (a busy machine). What the project settles on is «Up to date» or the closed door.
  await expect.poll(streamAsks).toBeGreaterThan(before)
  await expect.poll(async () => (await refusedOf(page)).length).toBeGreaterThan(0)
  await expect(signedOutNotice(page).or(page.locator('.topbar .connection[data-state="live"]'))).toBeVisible()
  await expect(signedOutNotice(page)).toHaveCount(0)
  await expect(pill(page)).toHaveAttribute('data-state', 'live')
  expect(refreshes(calls)).toBe(1)
  expect(await unexpectedOf(page)).toEqual([])
})

test('session · a message sent after the token expired goes again with its key and appears: one refresh (gap #3)', async ({
  context,
}) => {
  const { page, calls } = await renewableIn(context, 'conversations')
  await readingOpen(page)
  // No Sophia's answer, which would publish to the feed.
  await page.getByRole('radio', { name: 'Message team' }).check()
  await quiet(page)
  await page.evaluate(() => window.appFixture?.expireToken())
  await page.getByLabel('Continue this conversation').fill('Check the March figures')
  await page.keyboard.press('Enter')
  await expect(page.locator('.conv-msg').filter({ hasText: 'Check the March figures' })).toBeVisible()
  const sendPath = `/api/v1/conversations/${READING}/messages`
  expect(await refusedOf(page)).toContain(`POST ${sendPath}`)
  const sent = (await keysOf(page)).filter((k) => k.startsWith(`POST ${sendPath} `))
  expect(sent).toHaveLength(2)
  expect(sent[1]).toBe(sent[0])
  expect(refreshes(calls)).toBe(1)
  expect(await unexpectedOf(page)).toEqual([])
})

test('session · an API that refuses every token: one refresh, then the door closes as today, and nothing loops (gap #3)', async ({
  context,
}) => {
  const { page, calls } = await renewableIn(context, 'studio')
  await expect(pill(page)).toHaveAttribute('data-state', 'live')
  await page.evaluate(() => {
    window.appFixture?.refuseTokens()
    window.appFixture?.dropStream()
  })
  await expect(signedOutNotice(page)).toBeVisible()
  await expect.poll(() => refreshes(calls)).toBe(1)
  // Nothing asks again: the feed's restart on the renewed token ends at the same door. Time is the only witness; the
  // stream's asks are counted, not every read (a list's own interval may ask meanwhile).
  const streamAsks = async () => (await refusedOf(page)).filter((r) => r.endsWith('/events')).length
  const settled = await streamAsks()
  // Fixed wait kept: negative check: the stream asks no more once refused; nothing marks an absence
  await page.waitForTimeout(3000)
  expect(await streamAsks()).toBe(settled)
  expect(refreshes(calls)).toBe(1)
})

// The reliability measure's M7 (docs/plans/silent-views.md): Updates' «Since you last looked» answered twice by
// a proxy's 503 page comes back by itself, as the other reads do. `work=lost` answers the app's reads in the page, so
// the measuring suite's probe (e2e/reliability/measure.ts) answers the first two «since» reads before it.
test('reliability · «Since you last looked» answered twice by a proxy’s 503 page comes back by itself, nothing pressed', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  await withProbe(page, [{ pattern: '/since$', answer: 'html503', times: 2 }])
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/updates?work=lost`)
  const since = page.locator('section[aria-labelledby="since-title"]')
  await expect.poll(() => page.evaluate(() => window.reliability?.hits.length ?? 0)).toBe(2)
  // TanStack's own waits, 1 s then 2 s, and the window; no Try again pressed.
  await expect(since.locator('.sheet-lead:not([role])')).toBeVisible({ timeout: 8000 })
  await expect(since.getByRole('alert')).toHaveCount(0)
  await expect(since).not.toContainText('This may be out of date.')
})

// --- A message sent with no reply, kept in the tab across a reload (docs/plans/reliability-held-on-reload.md). ---

const HELD_PREFIX = 'sophia.held.v1:'
/** The first conversation `work=lost` serves (reading): its newest page has six messages. */
const READING_TALK = '00000000-0000-4000-8000-0000000000c1'
const heldKeyOf = (person: Person, kind: 'talk' | 'room', project: string) =>
  `${HELD_PREFIX}${JSON.stringify([person.id, kind, project])}`
/** Davide's message to the reading conversation, sent with no reply, as the tab keeps it: its key and its words. */
const DAVIDE_TALK = heldKeyOf(DAVIDE, 'talk', WORK_PROJECT)
const DAVIDE_HELD = JSON.stringify({
  [READING_TALK]: {
    key: '6f1c7d3e-0b5a-4c2e-9d8f-00000000d0c1',
    ask: { text: 'Check the March figures', askSophia: false },
  },
})
/** Luis's message to the room, held in this tab before Davide came in. */
const LUIS_ROOM = heldKeyOf(LUIS, 'room', WORK_PROJECT)
const LUIS_HELD = JSON.stringify({ key: '6f1c7d3e-0b5a-4c2e-9d8f-00000000e0c1', text: 'Luis was here', replyTo: null })

/** What the tab keeps of held writes, and the other part's entry. */
const heldInTab = (page: Page) =>
  page.evaluate(
    ([prefix, other]) =>
      Object.fromEntries(
        Object.entries(sessionStorage).filter(([k]) => k.startsWith(prefix ?? '') || k === other),
      ) as Record<string, string>,
    [HELD_PREFIX, OTHER_PART],
  )

test('reliability · a message held with no reply is offered again as the page loads, and Sign out forgets it (baseline gap #8)', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE, {
    [DAVIDE_TALK]: DAVIDE_HELD,
    [LUIS_ROOM]: LUIS_HELD,
    [OTHER_PART]: '{}',
  })
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/conversations?work=lost`)
  const list = page.locator('section[aria-label="All conversations"]')
  await list.locator('.conv-row').first().click()
  const open = page.locator('.conv-open')
  // Finding out who is in forgot nothing of Davide's: his message is offered again, its words; Luis's went.
  await expect(open).toContainText('Not confirmed: “Check the March figures”')
  await expect.poll(() => heldInTab(page)).toEqual({ [DAVIDE_TALK]: DAVIDE_HELD, [OTHER_PART]: '{}' })
  await initiallyReady(page)
  await list.locator('.conv-row').first().click()
  await expect(open).toContainText('Not confirmed: “Check the March figures”')
  await account(page).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page.locator('input[type="email"]')).toBeVisible()
  expect(await heldInTab(page)).toEqual({ [OTHER_PART]: '{}' })
  expect(await unexpectedOf(page)).toEqual([])
})

interface FinchReceiptFixture {
  scope: { actorId: string; projectId: string; conversationId: string }
  refusal: boolean
  message: ConversationMessage
}

/** Delay only the receipt. Everything else uses the ordinary signed App fixture. */
function installFinchReceiptFixture({ scope, refusal, message }: FinchReceiptFixture) {
  const probe: NonNullable<Window['finchReceiptRace']> = { requests: 0, readsAfterRelease: 0 }
  window.finchReceiptRace = probe
  const native = window.fetch.bind(window)
  const fetches = [native]
  const project = `/api/v1/projects/${scope.projectId}`
  const receiptPath = `/api/v1/conversations/${scope.conversationId}/messages/receipt`
  const gate = Promise.withResolvers<void>()
  let released = false
  probe.release = () => {
    released = true
    gate.resolve()
  }
  const list = async (fallback: () => Promise<Response>) => {
    if (released) probe.readsAfterRelease += 1
    const base: unknown = await (await fallback()).json()
    if (!base || typeof base !== 'object' || !('capability' in base)) throw new Error('Invalid fixture list')
    const { capability } = base
    if (!capability || typeof capability !== 'object') throw new Error('Invalid fixture reply capability')
    return Response.json({
      ...base,
      capability: { ...capability, ask: 'unavailable', askReason: 'finch_work_reply_only' },
    })
  }
  const readReceipt = async () => {
    probe.requests += 1
    await gate.promise
    if (refusal)
      return Response.json(
        { code: 'invalid_state', message: 'No prior receipt', requestId: crypto.randomUUID(), retry: 'never' },
        { status: 409 },
      )
    return Response.json({ message, sophia: 'asked', reply: null } satisfies ConversationMessageSent)
  }
  const routes = new Map<string, (fallback: () => Promise<Response>) => Promise<Response> | Response>([
    [`GET ${project}/conversations`, list],
    [
      `GET ${project}/creative-flow-pilot`,
      () => Response.json(scope, { headers: { 'cache-control': 'private, no-store' } }),
    ],
    [`POST ${receiptPath}`, readReceipt],
  ])
  Object.defineProperty(window, 'fetch', {
    configurable: true,
    get() {
      const depth = fetches.length
      const below = fetches.at(-1) ?? native
      return async (input: RequestInfo | URL, init?: RequestInit) => {
        const fallback = () => below(input, init)
        if (depth !== fetches.length) return fallback()
        const path = new URL(input instanceof Request ? input.url : input, location.href).pathname
        const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
        return routes.get(`${method} ${path}`)?.(fallback) ?? fallback()
      }
    },
    set: (next: typeof window.fetch) => fetches.push(next),
  })
}

for (const signedOut of [false, true]) {
  const outcome = signedOut ? 'suppresses a late refresh after sign-out' : 'refreshes after a current receipt refusal'
  test(`Finch receipt · ${outcome}`, async ({ context }) => {
    const owner = { ...DAVIDE, id: '00000000-0000-4000-8000-0000000000a1' }
    const scope = { actorId: owner.id, projectId: WORK_PROJECT, conversationId: READING_TALK }
    const pending = 'Fictional Finch question in the held request'
    const send = { key: 'finch-receipt-race', ask: { text: pending, askSophia: true, finchReplyScope: scope } }
    await serve(context)
    const page = await signedInTab(context, owner, {
      [heldKeyOf(owner, 'talk', WORK_PROJECT)]: JSON.stringify({ [READING_TALK]: send }),
    })
    await page.addInitScript<FinchReceiptFixture>(installFinchReceiptFixture, {
      scope,
      refusal: !signedOut,
      message: {
        id: '00000000-0000-4000-8000-0000000000e0',
        seq: 100,
        author: 'member',
        actorId: owner.id,
        name: 'Fictional Finch',
        text: pending,
        at: '2026-10-01T00:00:00Z',
        withdrawn: null,
        ask: null,
        replyTo: null,
      },
    })
    await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/conversations?work=lost`)
    await rows(page).first().click()
    await page.getByRole('button', { name: 'Check sent message' }).click()
    await expect.poll(() => page.evaluate(() => window.finchReceiptRace?.requests)).toBe(1)
    if (signedOut) {
      await account(page).click()
      await page.getByRole('menuitem', { name: 'Sign out' }).click()
      await expect(page.locator('input[type="email"]')).toBeVisible()
    }
    await page.evaluate(() => window.finchReceiptRace?.release?.())
    const reads = () => page.evaluate(() => window.finchReceiptRace?.readsAfterRelease)
    if (signedOut) {
      // Give the delivered body and any chained readiness refresh time to reach the observer.
      await page.evaluate(() => new Promise<void>((done) => setTimeout(done, 300)))
      expect(await reads()).toBe(0)
      await expect(page.getByText(pending, { exact: true })).toHaveCount(0)
      await expect(composer(page)).toHaveCount(0)
    } else {
      await expect(page.getByRole('alert')).toContainText('No saved message was found. Your draft is still here.')
      await expect.poll(reads).toBeGreaterThan(0)
    }
  })
}

// --- Unsent words kept in the tab across a reload, and only for the account in (docs/plans/drafts-survive-reload.md). ---

/** What the tab keeps of unsent words, by its keys. */
const draftsInTab = (page: Page) =>
  page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('sophia.drafts.v1:')))
const composer = (page: Page) => page.getByLabel('Continue this conversation')

/** Davide in the project's conversations (`work=lost`), the first one open, his words written in it. */
async function davideWrote(context: BrowserContext, words: string) {
  await serve(context)
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/conversations?work=lost`)
  await rows(page).first().click()
  await composer(page).fill(words)
  await expect.poll(() => draftsInTab(page)).toHaveLength(1)
  return page
}

test('drafts · words written come back after a reload, and Sign out leaves none in the tab', async ({ context }) => {
  const page = await davideWrote(context, 'Check the March figures')
  await initiallyReady(page)
  await rows(page).first().click()
  await expect(composer(page)).toHaveValue('Check the March figures')
  await account(page).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page.locator('input[type="email"]')).toBeVisible()
  expect(await draftsInTab(page)).toEqual([])
  expect(await unexpectedOf(page)).toEqual([])
})

test('drafts · another account coming into the tab finds none of the last one’s words', async ({ context }) => {
  const page = await davideWrote(context, 'Check the March figures')
  await anotherTab(context, session(LUIS))
  await expect.poll(() => draftsInTab(page)).toEqual([])
  await initiallyReady(page)
  await rows(page).first().click()
  await expect(composer(page)).toBeVisible()
  await expect(composer(page)).toHaveValue('')
})

/** Davide in the project's room, in the call, the chat open. */
async function inTheRoomsChat(page: Page) {
  await page
    .getByRole('navigation', { name: 'Room controls' })
    .getByRole('button', { name: /^Join the room/ })
    .click()
  await expect(page.getByRole('button', { name: 'Leave the room' }).first()).toBeVisible()
  // After a reload the chat is open already: it is in the address (`?panel=chat`, focus-kept.md).
  const open = await page.evaluate(() => new URLSearchParams(window.location.search).get('panel') === 'chat')
  if (!open) await page.getByRole('button', { name: /^Chat/ }).first().click()
  await expect(page.locator('#converse-draft')).toBeVisible()
}

test('drafts · a sign-out that fails leaves the person in with the room chat’s words, there after a reload too', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/studio?work=lost`)
  await inTheRoomsChat(page)
  await page.locator('#converse-draft').fill('Half a thought for the room')
  await expect.poll(() => draftsInTab(page)).toHaveLength(1)
  // The browser's storage refuses to let the session go: the sign-out fails, the session stays (as above, #410).
  // Only the session's key refuses: every other removal, from either storage, goes through to its own storage.
  await page.evaluate((key) => {
    const removeItem: unknown = Reflect.get(Storage.prototype, 'removeItem')
    Storage.prototype.removeItem = function (this: Storage, name: string) {
      if (name === key) throw new Error('Storage refused')
      if (typeof removeItem === 'function') Reflect.apply(removeItem, this, [name])
    }
  }, SESSION_KEY)
  await account(page).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page.locator('.toast')).toContainText('Couldn’t sign out: this device is still signed in.')
  await expect(page.locator('#converse-draft')).toHaveValue('Half a thought for the room')
  expect(await draftsInTab(page)).toHaveLength(1)
  await initiallyReady(page)
  await inTheRoomsChat(page)
  await expect(page.locator('#converse-draft')).toHaveValue('Half a thought for the room')
})

test('legal · a sign-out in another tab forgets the views’ unsent words here too (Codex P1 on #366)', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  const key = viewerKeyOf(DAVIDE.id, WORK_PROJECT)
  await page.evaluate(
    (k) => localStorage.setItem(k, JSON.stringify({ lens: 'build', drafts: { build: 'secret plan' } })),
    key,
  )
  await anotherTab(context, null)
  await expect(page.locator('input[type="email"]')).toBeVisible()
  await expect
    .poll(() => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}') as unknown, key))
    .toEqual({ lens: 'build', drafts: {} })
})

// --- Signed out by a cause this tab did not start: the sign-in says so, once (docs/plans/signed-out-elsewhere.md). ---

const ENDED_ELSEWHERE = 'You were signed out in another tab or on another device, so this tab signed out too.'
const ENDED_REFUSED = 'Your sign-in on this device ended, so this tab signed out.'
const ENDED_AWAY = 'Your sign-in on this device ended while you were away.'
const WORDS_CLEARED = 'Unsent words here were cleared.'
/** A first visit's line under the title, which the sign-in says when nothing else happened. */
const LEDE = 'Where your team and Sophia think together.'
const emailField = (page: Page) => page.locator('#email')

test('seam · signed out in another tab: the sign-in says so politely, once, and the email field keeps the focus', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  await anotherTab(context, null)
  await expect(emailField(page)).toBeVisible()
  // A status in the lede's place, not the form's alert; no unsent words were kept here, so it says none went.
  await expect(page.getByRole('status')).toHaveText(ENDED_ELSEWHERE)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByText(LEDE)).toHaveCount(0)
  await expect(emailField(page)).toBeFocused()
  // Said once: after a reload nothing signed this tab out, and the sign-in is a first visit's again.
  await page.reload()
  await expect(emailField(page)).toBeVisible()
  await expect(page.getByText(LEDE)).toBeVisible()
  await expect(page.getByText(ENDED_ELSEWHERE)).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveCount(0)
})

test('seam · a sign-in that ended while the page was closed: said once as it loads, with the unsent words that went', async ({
  context,
}) => {
  const calls = await serve(context)
  // Davide's session, kept on this device, expired an hour ago, and the Auth service refuses its refresh.
  const page = await keptTab(context, session(DAVIDE, -3600), { [OTHER_PART]: '{}' })
  const key = viewerKeyOf(DAVIDE.id, WORK_PROJECT)
  await page.evaluate(
    (k) => localStorage.setItem(k, JSON.stringify({ lens: 'build', drafts: { build: 'secret plan' } })),
    key,
  )
  await page.goto(`${APP}/app.html`)
  await expect(emailField(page)).toBeVisible()
  await expect(page.getByRole('status')).toHaveText(`${ENDED_AWAY} ${WORDS_CLEARED}`)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(emailField(page)).toBeFocused()
  expect(calls).toContain('POST /synthetic-auth/auth/v1/token')
  // The words it says went are gone: the view keeps its lens, never its unsent words.
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}') as unknown, key)).toEqual({
    lens: 'build',
    drafts: {},
  })
  await page.reload()
  await expect(emailField(page)).toBeVisible()
  await expect(page.getByText(LEDE)).toBeVisible()
  await expect(page.getByText(ENDED_AWAY)).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveCount(0)
})

/**
 * In an open tab, the access token runs out: the session kept here as supabase-js finds it then, expired, and the tab
 * shown again, which has the client refresh at once (`visibilitychange`) instead of at its next 30 s tick.
 */
const tokenRunsOut = (page: Page, person: Person) =>
  page.evaluate(
    ([key, kept]) => {
      localStorage.setItem(key, JSON.stringify(kept))
      window.dispatchEvent(new Event('visibilitychange'))
    },
    [SESSION_KEY, session(person, -60)] as const,
  )

test('seam · an open tab’s refresh refused for another cause: its sign-in ended, and no one elsewhere is blamed', async ({
  context,
}) => {
  const calls = await serve(context)
  // A refresh token used twice: an earlier refresh's answer was lost on the way, and the client tried the old token.
  refusedWith.set(context, 'refresh_token_already_used')
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  await tokenRunsOut(page, DAVIDE)
  await expect(emailField(page)).toBeVisible()
  await expect(page.getByRole('status')).toHaveText(ENDED_REFUSED)
  await expect(page.getByText(ENDED_ELSEWHERE)).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(emailField(page)).toBeFocused()
  expect(calls).toContain('POST /synthetic-auth/auth/v1/token')
})

test('seam · every device signed out elsewhere: an open tab’s refused refresh says it was signed out elsewhere', async ({
  context,
}) => {
  // The Auth service no longer knows the refresh token: «Sign out of all devices» ran on another device.
  const calls = await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  await tokenRunsOut(page, DAVIDE)
  await expect(emailField(page)).toBeVisible()
  await expect(page.getByRole('status')).toHaveText(ENDED_ELSEWHERE)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(emailField(page)).toBeFocused()
  expect(calls).toContain('POST /synthetic-auth/auth/v1/token')
})

test('seam · this tab’s own Sign out says nothing of it: the sign-in is a first visit’s (control)', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/app.html`)
  await account(page).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(emailField(page)).toBeVisible()
  await expect(page.getByText(LEDE)).toBeVisible()
  await expect(page.getByRole('status')).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('legal · /terms and /privacy keep their address and their page, signed out or in (Codex P1 on #366)', async ({
  context,
}) => {
  await serve(context)
  const out = await context.newPage()
  await out.goto(`${APP}/terms`)
  await expect(out.getByRole('heading', { level: 1 })).toHaveText('Terms of use')
  // Fixed wait kept: negative check: a signed-out tab stays on /terms, no redirect follows
  await out.waitForTimeout(1500)
  expect(new URL(out.url()).pathname).toBe('/terms')
  await expect(out.getByRole('heading', { level: 1 })).toHaveText('Terms of use')
  const signedIn = await signedInTab(context, DAVIDE)
  await signedIn.goto(`${APP}/privacy`)
  await expect(signedIn.getByRole('heading', { level: 1 })).toHaveText('Privacy notice')
  // Fixed wait kept: negative check: a signed-in tab stays on /privacy, no redirect follows
  await signedIn.waitForTimeout(1500)
  expect(new URL(signedIn.url()).pathname).toBe('/privacy')
  await expect(signedIn.getByRole('heading', { level: 1 })).toHaveText('Privacy notice')
})

/** What the join page says back from a sign-in link opened in a browser that never asked for it. */
const OTHER_BROWSER_LINE =
  'This sign-in link opened in a different browser from the one you started in. Type the email’s code there, or open your invitation link again here.'

test('join · a sign-in link opened in another browser says where to finish, once (join-other-browser.md)', async ({
  context,
}) => {
  const calls = await serve(context)
  const page = await context.newPage()
  // The sign-in email's link, in a browser that holds no invitation token and never asked for the link.
  await page.goto(`${APP}/join?code=synthetic-code`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('You started in another browser')
  await expect(page.getByText(OTHER_BROWSER_LINE)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Go to Sophia' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'This door is closed' })).toHaveCount(0)
  await expect(page.getByText('This link is incomplete', { exact: false })).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  // Nothing was exchanged or asked: this browser holds no sign-in of its own to finish.
  expect(calls).toEqual([])
  // The code has left the address, so a reload is an ordinary visit: said once per link opened.
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe('/join')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This door is closed')
  await expect(page.getByText(OTHER_BROWSER_LINE)).toHaveCount(0)
})

test('join · with no invitation token and no sign-in’s return, the page keeps its closed door (join-other-browser.md)', async ({
  context,
}) => {
  await serve(context)
  const page = await context.newPage()
  await page.goto(`${APP}/join`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This door is closed')
  await expect(page.getByText('This link is incomplete. Ask for the whole link, or a new one.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Go to Sophia' })).toBeVisible()
  await expect(page.getByText(OTHER_BROWSER_LINE)).toHaveCount(0)
})

test('feedback · opened from Home during a call, the call’s switches stay in reach (Codex P1 on #367)', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/studio?work=lost&sentry=1`)
  await page
    .getByRole('navigation', { name: 'Room controls' })
    .getByRole('button', { name: /^Join the room/ })
    .click()
  await expect(page.getByRole('button', { name: 'Leave the room' }).first()).toBeVisible()
  await page.keyboard.press('h')
  await expect(page.locator('div.places[data-place="home"]')).toBeVisible()
  await account(page).click()
  await page.getByRole('menuitem', { name: 'Send feedback' }).click()
  const sheet = page.getByRole('dialog', { name: 'Send feedback' })
  await expect(
    sheet.getByRole('group', { name: 'Your call' }).getByRole('button', { name: 'Leave the room' }),
  ).toBeVisible()
})

test('version · a deploy heard during a call waits until the call ends, then is said once (Luis 2026-10-22)', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/studio?work=lost`)
  const dock = page.getByRole('navigation', { name: 'Room controls' })
  await dock.getByRole('button', { name: /^Join the room/ }).click()
  await expect(dock.getByRole('button', { name: 'Leave the room' })).toBeVisible()
  // A deploy, heard as the tab comes back into focus, in the call: nothing said.
  await page.route(`${APP}/version.json`, (route) => route.fulfill({ json: { version: 'fixture-deployed' } }))
  const answered = page.waitForResponse(`${APP}/version.json`)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await answered
  const notice = page.getByRole('status').filter({ hasText: 'Sophia was updated' })
  // Fixed wait kept: negative check: the notice must not show in the call; its absence has no marker
  await page.waitForTimeout(500) // past the probe's reading of the answer, which would show the notice at once
  await expect(notice).toHaveCount(0)
  // Out of the call: said, once.
  await dock.getByRole('button', { name: 'Leave the room' }).click()
  await expect(notice).toHaveText(/Sophia was updated. Reload to keep going./)
  await expect(notice).toHaveCount(1)
})

test('places · in the bar’s call, Leave is rose at rest and its plane answers the pointer (room-dock-people.md)', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/studio?work=lost`)
  await page
    .getByRole('navigation', { name: 'Room controls' })
    .getByRole('button', { name: /^Join the room/ })
    .click()
  await expect(page.getByRole('button', { name: 'Leave the room' }).first()).toBeVisible()
  await page.keyboard.press('h')
  const out = page.locator('.places .room-pill').getByRole('button', { name: 'Leave the room' })
  await expect(out).toBeVisible()
  await page.mouse.move(0, 0)
  const rest = await out.evaluate((b) => {
    const probe = document.createElement('span')
    probe.style.color = 'var(--rose)'
    document.body.append(probe)
    const rose = getComputedStyle(probe).color
    probe.remove()
    return { color: getComputedStyle(b).color, plane: getComputedStyle(b).backgroundColor, rose }
  })
  // The bar keeps its squares bare at rest: the rose ink alone says the way out.
  expect(rest.color).toBe(rest.rose)
  expect(rest.plane).toBe('rgba(0, 0, 0, 0)')
  await out.hover()
  await expect(out).not.toHaveCSS('background-color', rest.plane)
})

/** `projects=two`'s second project (fixtures/app.tsx): listed after the fixture project, and read as it is. */
const SECOND_PROJECT = '00000000-0000-4000-8000-00000000009a'

/** In the fixture project's call, then Home: the call follows in the places' bar. */
async function inCallAtHome(context: BrowserContext) {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/studio?work=lost&projects=two`)
  await page
    .getByRole('navigation', { name: 'Room controls' })
    .getByRole('button', { name: /^Join the room/ })
    .click()
  await expect(page.getByRole('button', { name: 'Leave the room' }).first()).toBeVisible()
  await page.keyboard.press('h')
  await expect(page.locator('.places .room-pill')).toBeVisible()
  return page
}

test('places · going Home during a call keeps the unsaved Brief direction on return', async ({ context }) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/studio?work=lost`)
  const dock = page.getByRole('navigation', { name: 'Room controls' })
  await dock.getByRole('button', { name: 'Join the room' }).click()
  await expect(dock.getByRole('button', { name: 'Leave the room' })).toBeVisible()
  const brief = page.locator('.panel-toggles [data-panel="brief"]')
  await brief.click()
  await page.getByRole('button', { name: /^(Add|Edit) brief$/ }).click()
  const direction = page.getByRole('textbox', { name: 'Brief', exact: true })
  const draft = 'Fictional unsaved direction'
  await direction.fill(draft)

  await page.locator('header.topbar').getByRole('button', { name: 'Home', exact: true }).click()
  const call = page.getByRole('group', { name: 'Your call', exact: true })
  await expect(call).toBeVisible()
  await expect(page.getByRole('main')).toHaveCount(1)
  await call.getByRole('button', { name: 'In Fixture project', exact: true }).click()

  await expect(dock.getByRole('button', { name: 'Leave the room' })).toBeVisible()
  if ((await brief.getAttribute('aria-pressed')) !== 'true') await brief.click()
  await expect(direction).toHaveValue(draft)
  await expect(page.getByRole('main')).toHaveCount(1)
})

test('places · Back during a call closes the room’s portaled attendance sheet', async ({ context }) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE)
  await initiallyReady(page, `${APP}?work=lost&people=9&video=screen`)
  await page.getByRole('button', { name: /^Fixture project.*Open$/ }).click()
  const dock = page.getByRole('navigation', { name: 'Room controls' })
  await expect(dock).toBeVisible()
  await dock.getByRole('button', { name: 'Join the room' }).click()
  await page.getByRole('button', { name: /more in the call/ }).click()
  const attendance = page.getByRole('dialog', { name: 'In the call', exact: true })
  await expect(attendance).toBeVisible()

  await page.goBack()
  const call = page.getByRole('group', { name: 'Your call', exact: true })
  await expect(call).toBeVisible()
  await expect(attendance).toHaveCount(0)
  await call.getByRole('button', { name: 'In Fixture project', exact: true }).click()
  await expect(dock.getByRole('button', { name: 'Leave the room' })).toBeVisible()
  await expect(attendance).toHaveCount(0)
})

/** From the places, ⌘K «Open <title>»: its project is on screen, any call going on (call-stays-across-projects.md). */
async function openFromPlaces(page: Page, title: string, projectId: string) {
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: 'Commands' })
  await expect(palette).toBeVisible()
  await page.keyboard.type(title.toLowerCase())
  await expect(palette.getByRole('option').first()).toContainText(`Open ${title}`)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`/p/${projectId}`))
  await expect(page.locator('h1.project-name:visible')).toContainText(title)
}

const openResearchNotes = (page: Page) => openFromPlaces(page, 'Research notes', SECOND_PROJECT)

const shownToast = (page: Page) => page.locator('.toast[data-shown]')

/** The call's pill in the head of the project on screen (call-stays-across-projects.md). */
const headPill = (page: Page) => page.locator('.topbar:visible .room-pill')

test('places · opening another project in a call keeps the call: that project’s head shows it, back in one press, and Leave there ends it (call-stays-across-projects.md)', async ({
  context,
}) => {
  const page = await inCallAtHome(context)
  const joins = await roomTokens(page)
  await openResearchNotes(page)
  await expect(headPill(page)).toContainText('In Fixture project')
  await expect(headPill(page).getByRole('button', { name: 'Leave the room' })).toBeVisible()
  // Nothing says the call ended (a join says nothing either: hide-while-sharing.md).
  await expect(shownToast(page), 'nothing ended, so nothing is said').toHaveCount(0)
  expect(await roomTokens(page), 'the same call: no join again').toBe(joins)
  await headPill(page).locator('button.t').click()
  await expect(page).toHaveURL(new RegExp(`/p/${WORK_PROJECT}`))
  await expect(
    page.getByRole('navigation', { name: 'Room controls' }).getByRole('button', { name: 'Leave the room' }),
  ).toBeVisible()
  expect(await roomTokens(page)).toBe(joins)
  // Leave from the other project's head ends it, and the toast says so, with nothing to press.
  await page.keyboard.press('h')
  await openResearchNotes(page)
  await headPill(page).getByRole('button', { name: 'Leave the room' }).click()
  await expect(shownToast(page)).toContainText('You left Fixture project.')
  await expect(shownToast(page).getByRole('button')).toHaveCount(0)
  await expect(headPill(page)).toHaveCount(0)
})

test('places · on a narrow screen another project keeps the call in reach: afloat on its Studio view, in a report’s head (Codex P1s on #632)', async ({
  context,
}) => {
  const page = await inCallAtHome(context)
  await page.setViewportSize({ width: 390, height: 844 })
  await openResearchNotes(page)
  // The Studio view replaces the body, which held the floating pill: the shell mounts it now.
  const afloat = page.locator('.call-afloat:visible .room-pill')
  await expect(afloat.getByRole('button', { name: 'In Fixture project', exact: true })).toBeVisible()
  await expect(headPill(page), 'not in the head as well').toHaveCount(0)
  // A report covers the pill on a phone: its head carries the call's switches and Leave, not this room's (none).
  await page.locator('.topbar:visible').getByRole('link', { name: 'Knowledge', exact: true }).click()
  await page.getByRole('button', { name: 'Fixture report', exact: true }).click()
  const row = page.locator('.report-pane .report-pane-call')
  await expect(row.getByRole('button', { name: 'Microphone' })).toBeVisible()
  await row.getByRole('button', { name: 'Leave the room' }).click()
  await expect(shownToast(page)).toContainText('You left Fixture project.')
  await expect(page.locator('.call-afloat')).toHaveCount(0)
  await expect(row.getByRole('button')).toHaveCount(0)
})

test('places · on a phone another project’s side panel keeps the call’s switches and Leave in its head (Codex P1 on #632)', async ({
  context,
}) => {
  const page = await inCallAtHome(context)
  await page.setViewportSize({ width: 390, height: 844 })
  await openResearchNotes(page)
  // On a phone the panel covers everything under the header, the floating pill with it.
  await page.locator('.stage-corner:visible').getByRole('button', { name: 'Chat', exact: true }).click()
  const row = page.locator('.side-panel:visible .side-panel-call')
  const microphone = row.getByRole('button', { name: 'Microphone' })
  await expect(microphone).toBeVisible()
  const hit = await microphone.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.side-panel-call')
  })
  expect(hit, 'nothing covers the switch').toBe(true)
  await row.getByRole('button', { name: 'Leave the room' }).click()
  await expect(shownToast(page)).toContainText('You left Fixture project.')
  await expect(page.locator('.call-afloat')).toHaveCount(0)
  await expect(row.getByRole('button')).toHaveCount(0)
})

const EXPLORE_CALL_OBSERVATIONS = 'test:explore-call-address'
const EXACT_EXPLORE_SESSION = '00000000-0000-4000-8000-0000000000a2'
const EXACT_EXPLORE_SUFFIX = '/' + EXACT_EXPLORE_SESSION + '/versions/' + v1.id
const EXPLORE_SESSION_PATH = '/api/v1/projects/' + SECOND_PROJECT + '/explore/sessions/' + EXACT_EXPLORE_SESSION
const allowedExplore = {
  id: EXACT_EXPLORE_SESSION,
  revision: 1,
  seed: fixtureSeed('Fictional exception review'),
  funding: { routeId: 'synthetic-funded-project', label: 'OpenAI API credits' },
  turns: [],
  directions: [shore, vessel],
  selectedDirectionId: vessel.id,
  versions: [v1],
  approvals: [],
} satisfies ExploreSession

async function openExploreHistoryEntry(
  page: Page,
  target: string,
  membershipRole: 'editor' | 'viewer',
  allowed: boolean,
) {
  await page.evaluate(
    ({ address, role, project, key, sessionPath, retained }) => {
      const fixtureFetch = window.fetch
      const base = '/api/v1/projects/' + project
      const seen: string[] = []
      const readExplore = (method: string, path: string) => {
        seen.push(method + ' ' + path)
        sessionStorage.setItem(key, JSON.stringify(seen))
        if (retained && method === 'GET' && path === sessionPath) return Response.json(retained)
        if (retained && path.endsWith('/feedback/preview-permits'))
          return Response.json({ code: 'unavailable' }, { status: 503 })
        return Response.json({ code: 'not_found' }, { status: 404 })
      }
      window.fetch = async (input, init) => {
        const path = new URL(input instanceof Request ? input.url : input, location.origin).pathname
        const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
        if (path === base + '/membership' && method === 'GET') {
          const reply = await fixtureFetch(input, init)
          if (!reply.ok) return reply
          const membership: unknown = await reply.json()
          if (!membership || typeof membership !== 'object') throw new Error('Missing fixture membership')
          return Response.json({ ...membership, role })
        }
        if (path.includes('/explore/')) return readExplore(method, path)
        return fixtureFetch(input, init)
      }
      // Seed the initial direct address on the signed fixture page. The return is exercised with browser Back.
      history.pushState(null, '', address)
      window.dispatchEvent(new PopStateEvent('popstate'))
    },
    {
      address: target,
      role: membershipRole,
      project: SECOND_PROJECT,
      key: EXPLORE_CALL_OBSERVATIONS,
      sessionPath: EXPLORE_SESSION_PATH,
      retained: allowed ? allowedExplore : null,
    },
  )
}

async function checkExploreRequests(page: Page, readsSession: boolean, showsVersion: boolean) {
  const reads = await page.evaluate((key) => {
    const entries: unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]')
    if (!Array.isArray(entries)) throw new Error('Invalid Explore request journal')
    return entries.map(String)
  }, EXPLORE_CALL_OBSERVATIONS)
  const sessionRead = 'GET ' + EXPLORE_SESSION_PATH
  if (readsSession) expect(reads).toContain(sessionRead)
  else expect(reads).toEqual([])
  const permit = 'POST ' + EXPLORE_SESSION_PATH + '/versions/' + v1.id + '/feedback/preview-permits'
  expect(reads.filter((entry) => entry !== sessionRead && (!showsVersion || entry !== permit))).toEqual([])
}

async function checkExploreCallControls(page: Page, workspace: Locator, width: number) {
  await page.setViewportSize({ width, height: 844 })
  expect(await page.evaluate(() => innerWidth)).toBe(width)
  const container = width >= 721 ? headPill(page) : workspace.locator('.managed-explore-call')
  const microphone = page.getByRole('button', { name: 'Microphone', exact: true })
  const leave = page.getByRole('button', { name: 'Leave the room', exact: true })
  for (const [label, control] of [
    ['Microphone', microphone],
    ['Leave the room', leave],
  ] as const) {
    await expect(container.getByRole('button', { name: label, exact: true })).toBeVisible()
    await expect(control, `width${width}: one accessible ${label}`).toHaveCount(1)
    expect(
      await control.evaluate((element) => {
        const { x, y, width: w, height } = element.getBoundingClientRect()
        return element.contains(document.elementFromPoint(x + w / 2, y + height / 2))
      }),
      `width${width}: ${label} receives a pointer`,
    ).toBe(true)
  }
  await expect(page.locator('.call-afloat')).toBeHidden()
  await microphone.focus()
  await expect(microphone).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(leave).toBeFocused()
}

for (const { caseName, suffix, role, allowed } of [
  { caseName: 'incomplete link', suffix: '', role: 'editor', allowed: false },
  { caseName: 'viewer with an exact link', suffix: EXACT_EXPLORE_SUFFIX, role: 'viewer', allowed: false },
  { caseName: 'editor with a refused exact link', suffix: EXACT_EXPLORE_SUFFIX, role: 'editor', allowed: false },
  { caseName: 'editor with an accessible exact version', suffix: EXACT_EXPLORE_SUFFIX, role: 'editor', allowed: true },
] as const) {
  for (const width of [390, 720, 721, 820, 920, 921, 1280]) {
    test(`Explore Back keeps the call within reach for ${caseName} at ${width}px @phone`, async ({ context }) => {
      await serve(context)
      const page = await signedInTab(context, DAVIDE)
      await initiallyReady(page, APP + '/work?work=lost&projects=two')
      const address = '/p/' + SECOND_PROJECT + '/studio/explore' + suffix
      const readsSession = suffix !== '' && role === 'editor' && process.env.VITE_SOPHIA_MANAGED_EXPLORE === '1'
      const showsVersion = allowed && readsSession
      await openExploreHistoryEntry(page, address, role, allowed)
      const workspace = page.getByRole('complementary', { name: 'Explore workspace' })
      const refusal = readsSession ? 'This Explore session is unavailable.' : 'This Explore version is unavailable.'
      const destination = showsVersion
        ? workspace.getByRole('region', { name: 'Prototype version 1', exact: true })
        : workspace.getByText(refusal, { exact: true })
      await expect(destination).toBeVisible()

      await page.locator('.topbar:visible').getByRole('button', { name: 'Work', exact: true }).click()
      await openFromPlaces(page, 'Fixture project', WORK_PROJECT)
      const dock = page.getByRole('navigation', { name: 'Room controls' })
      await dock.getByRole('button', { name: /^Join the room/ }).click()
      await expect(dock.getByRole('button', { name: 'Leave the room' })).toBeVisible()
      const joins = await roomTokens(page)
      expect(joins).toBe(1)

      await page.goBack()
      await expect(page.locator('.places .room-pill')).toContainText('In Fixture project')
      await page.goBack()
      await expect(page).toHaveURL((url) => url.pathname === address)
      await expect(page.locator('h1.project-name:visible')).toContainText('Research notes')
      await expect(destination).toBeVisible()
      if (!showsVersion) {
        await expect(workspace.getByRole('region', { name: /^Prototype version/ })).toHaveCount(0)
        await expect(workspace.getByRole('button', { name: /^Approve/ })).toHaveCount(0)
      }
      await expect(workspace.getByRole('button', { name: 'Open in Build', exact: true })).toHaveCount(0)

      // Exercise the return from header to phone controls on the same call before leaving.
      if (width === 390) await checkExploreCallControls(page, workspace, 1280)
      await checkExploreCallControls(page, workspace, width)
      await page.getByRole('button', { name: 'Leave the room', exact: true }).tap()
      await expect(shownToast(page)).toContainText('You left Fixture project.')
      await expect(page.getByRole('button', { name: 'Leave the room', exact: true })).toHaveCount(0)
      await expect(destination).toBeVisible()
      await checkExploreRequests(page, readsSession, showsVersion)
      expect(await roomTokens(page)).toBe(joins)
    })
  }
}

test('places · Leave pressed in the bar keeps «You left …», with nothing to press (call-ends-on-open.md)', async ({
  context,
}) => {
  const page = await inCallAtHome(context)
  await page.locator('.places .room-pill').getByRole('button', { name: 'Leave the room' }).click()
  const toast = shownToast(page)
  await expect(toast).toContainText('You left Fixture project.')
  await expect(toast.getByRole('button')).toHaveCount(0)
  // With no call left, another project's head shows none.
  await openResearchNotes(page)
  await expect(headPill(page)).toHaveCount(0)
})

test('places · ⌘K pressed as Leave in the bar ends the call keeps its typing in the palette (call-ends-on-open.md)', async ({
  context,
}) => {
  const page = await inCallAtHome(context)
  await page.locator('.places .room-pill').getByRole('button', { name: 'Leave the room' }).click()
  // The palette opens while the call is still ending: the pill's going must not take the focus from its field.
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: 'Commands' })
  await expect(palette).toBeVisible()
  await expect(page.locator('.places .room-pill')).toHaveCount(0)
  await page.keyboard.type('research notes')
  await expect(palette.getByRole('option').first()).toContainText('Open Research notes')
})

/** The room tokens the fixture project's room asked for: one for each join. */
const roomTokens = async (page: Page) =>
  (await askedOf(page)).filter((a) => a === `POST /api/v1/projects/${WORK_PROJECT}/room-token by ${DAVIDE.id}`).length

test('places · a call dropped out of sight comes back on its own: the places’ bar keeps it, and no toast says it ended (call-rejoin.md)', async ({
  context,
}) => {
  const page = await inCallAtHome(context)
  const joins = await roomTokens(page)
  await page.evaluate(() => window.appFixture?.drop())
  await expect.poll(() => roomTokens(page), { message: 'one try, with a fresh token' }).toBe(joins + 1)
  const callPill = page.locator('.places .room-pill')
  await expect(callPill.getByRole('button', { name: 'Leave the room' })).toBeVisible()
  // Fixed wait kept: negative check: the call pill stays and no toast comes
  await page.waitForTimeout(600)
  await expect(callPill).toBeVisible()
  // Nothing says the call ended (a join says nothing either: hide-while-sharing.md).
  await expect(shownToast(page)).toHaveCount(0)
  expect(await roomTokens(page)).toBe(joins + 1)
})

test('places · while a call dropped out of sight tries to come back, the bar’s Leave stops it and says you left (call-rejoin.md)', async ({
  context,
}) => {
  const page = await inCallAtHome(context)
  const joins = await roomTokens(page)
  const tokenPath = `/api/v1/projects/${WORK_PROJECT}/room-token`
  await page.evaluate(([by, path]) => window.appFixture?.hold(by, path, 'POST'), [DAVIDE.id, tokenPath] as const)
  await page.evaluate(() => window.appFixture?.drop())
  await expect.poll(() => roomTokens(page)).toBe(joins + 1)
  const callPill = page.locator('.places .room-pill')
  await callPill.getByRole('button', { name: 'Leave the room' }).click()
  const toast = shownToast(page)
  await expect(toast).toContainText('You left Fixture project.')
  await page.evaluate(() => window.appFixture?.release())
  // Fixed wait kept: negative check: a join let through would have asked for its token by now; nothing marks an absence
  await page.waitForTimeout(600) // the token let go would have joined by now
  await expect(callPill).toHaveCount(0)
  expect(await roomTokens(page)).toBe(joins + 1)
})

// A chat message's anchor through a sign-in (Codex P2 on #435): kept on leaving, given back on a refused return.
test('sign-in · a refused return to a project gives back the chat message its link named, kept for the next try', async ({
  context,
}) => {
  await serve(context)
  const path = '/p/00000000-0000-4000-8000-0000000000aa/studio'
  const message = '#message-00000000-0000-4000-8000-0000000000ab' // linkHash(that id, MESSAGE)
  const page = await context.newPage()
  await page.goto(`${APP}/favicon.svg`)
  await page.evaluate(
    ([at, hash]) => localStorage.setItem('sophia.return-anchor', JSON.stringify({ path: at, hash, at: Date.now() })),
    [path, message] as const,
  )
  await page.goto(`${APP}${path}?error=access_denied`)
  await expect(page.locator('#email')).toBeVisible()
  await expect
    .poll(() => {
      const url = new URL(page.url())
      return `${url.pathname}${url.search}${url.hash}`
    })
    .toBe(`${path}${message}`)
  expect(await page.evaluate(() => localStorage.getItem('sophia.return-anchor'))).toContain(message)
})

/**
 * The shown toast once its rise has ended: its frame, the lines its words take, the page's gutter, the width its own
 * words and press would take on one line, and how far the page scrolls sideways.
 */
async function toastFrame(page: Page) {
  const toast = shownToast(page)
  await expect.poll(() => toast.evaluate((t) => t.getAnimations().length)).toBe(0)
  return toast.evaluate((t) => {
    const box = t.getBoundingClientRect()
    const words = t.querySelector('span')
    const probe = document.createElement('div')
    probe.style.width = 'var(--gutter)'
    const alone = t.cloneNode(true)
    if (!(alone instanceof HTMLElement)) throw new Error('A toast clones as an element')
    alone.style.cssText = 'position: absolute; left: 0; width: max-content; max-width: none; visibility: hidden'
    document.body.append(probe, alone)
    const gutter = probe.getBoundingClientRect().width
    const oneLine = alone.getBoundingClientRect().width
    probe.remove()
    alone.remove()
    return {
      left: box.left,
      right: box.right,
      width: box.width,
      height: box.height,
      foot: box.bottom,
      centre: box.left + box.width / 2,
      lines: words
        ? Math.round(words.getBoundingClientRect().height / parseFloat(getComputedStyle(words).lineHeight))
        : 0,
      gutter,
      oneLine,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }
  })
}

test.describe('at 1280×800', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('toast · on a computer the toast keeps its frame: its words on one line, centred, its foot above the floor (toast-phone-width.md)', async ({
    context,
  }) => {
    // Measured on main e395d63ea at 1280×800: «You left Fixture project.» 165.7 × 40 px, centred on 640, its foot at 718
    // (the floor's 18 px and 64 above the bottom). The long line with a press is the fixture's (toast-over-sheet.spec.ts).
    const page = await inCallAtHome(context)
    const toast = shownToast(page)
    await page.locator('.places .room-pill').getByRole('button', { name: 'Leave the room' }).click()
    await expect(toast).toContainText('You left Fixture project.')
    const left = await toastFrame(page)
    expect(left.width).toBeCloseTo(left.oneLine, 0)
    expect(left.height).toBe(40)
    expect(Math.abs(left.centre - 640)).toBeLessThanOrEqual(1)
    expect(left.foot).toBeCloseTo(718, 0)
    expect(left.sideways).toBe(0)
  })
})

test('cited text · another account coming in finds a cited text closed: nothing the last one opened shows, nothing is read as them', async ({
  context,
}) => {
  await serve(context)
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  const report = '00000000-0000-4000-8000-0000000000b1'
  await initiallyReady(page, `${APP}/p/${WORK_PROJECT}/work?work=lost&cites=input&report=${report}`)
  const side = page.getByRole('complementary').filter({ has: page.getByRole('tab', { name: /Sources/ }) })
  await side.getByRole('tab', { name: /Sources/ }).click()
  await side.getByRole('button', { name: 'Show text' }).click()
  await expect(side.getByRole('region', { name: /^Text of / }).locator('pre')).toContainText('Option A: 90 credits')
  const cited = `/api/v1/artifacts/${report}/versions/`
  const readsBy = async (who: Person) =>
    (await askedOf(page)).filter((a) => a.includes(cited) && a.includes('/content') && a.endsWith(`by ${who.id}`))
  expect(await readsBy(DAVIDE)).toHaveLength(1)
  // Another account at the same address: its own cache, so the text Davide opened is gone and the press is closed.
  await anotherTab(context, session(SAME_ADDRESS))
  await expect(page.getByText('Option A: 90 credits', { exact: false })).toHaveCount(0)
  // The report is read again for them; on its Sources, the text is closed.
  await side.getByRole('tab', { name: /Sources/ }).click()
  await expect(side.getByRole('button', { name: 'Show text' }).first()).toHaveAttribute('aria-expanded', 'false')
  await expect(side.getByRole('region', { name: /^Text of / })).toHaveCount(0)
  expect(await readsBy(SAME_ADDRESS), 'nothing read as the next account until it asks').toEqual([])
  await side.getByRole('button', { name: 'Show text' }).first().click()
  await expect(side.getByRole('region', { name: /^Text of / }).locator('pre')).toContainText('Option A: 90 credits')
  expect(await readsBy(SAME_ADDRESS)).toHaveLength(1)
  expect(await unexpectedOf(page)).toEqual([])
})

// --- Your data's copy, in the app itself. A clipboard that never answers (a permission asked and left, a bridge that
// hangs) leaves no press "Copying…" for good and holds back no erasure; a write that lands once the sheet went or the
// padlock shut is taken back; the export's own failure is said as itself (B-PERSONAL-EXPORT-BOUNDED-01). ---

/** A space's export with nothing in it: what is copied is the export's head alone. */
const EMPTY_EXPORT = { exportedAt: '2026-11-06T12:00:00.000Z', turns: [], notes: [], releases: [], next: null }

/** Delete everything refused while a copy is unanswered: with the way out, as a reload empties the page's count. */
const ERASE_WAITS =
  'Nothing is deleted yet: your browser hasn’t answered the last copy. Delete again in a moment, or reload the page.'
/**
 * How long a check waits for the copy to be said: the browser's wait (copy.ts's WRITE_WAIT_MS, 4 s) and some, as the
 * checks run side by side. A check that sits through the wait more than once has its own time (`waitsTwice`).
 */
const SAID_WITHIN = { timeout: 12_000 }
const waitsTwice = () => test.setTimeout(90_000)

declare global {
  interface Window {
    /** The check's clipboard (silentClipboard): each text it was handed, and `answer` settling every write held. */
    clip?: { writes: string[]; answer: () => void }
  }
}

/**
 * The browser's clipboard as the check makes it, before the app loads: each write noted (`window.clip.writes`, the text
 * once handed over), none answered until `window.clip.answer()`. `promise`: ClipboardItem is offered, so the text is
 * handed as a promise (`clipboard.write`), as Safari and Chromium are; else only `writeText`.
 */
async function silentClipboard(page: Page, promise: boolean) {
  await page.addInitScript((offered) => {
    const writes: string[] = []
    const held: (() => void)[] = []
    const unanswered = () => new Promise<void>((resolve) => held.push(resolve))
    window.clip = {
      writes,
      answer: () => {
        for (const one of held.splice(0)) one()
      },
    }
    if (!offered) Reflect.deleteProperty(window, 'ClipboardItem')
    navigator.clipboard.writeText = (text) => {
      writes.push(text)
      return unanswered()
    }
    navigator.clipboard.write = (items) => {
      void items[0]
        ?.getType('text/plain')
        .then((blob) => blob.text())
        .then(
          (text) => writes.push(text),
          () => undefined,
        )
      return unanswered()
    }
  }, promise)
}

const clipWrites = (page: Page) => page.evaluate(() => window.clip?.writes ?? [])

/** Davide's Your data, open in the app, its export answered by `exported` (an empty space unless told). */
async function yourData(context: BrowserContext, exported = (route: Route) => route.fulfill({ json: EMPTY_EXPORT })) {
  await serve(context)
  await context.route(`${APP}/api/v1/personal/export**`, exported)
  const page = await signedInTab(context, DAVIDE, { [OTHER_PART]: '{}' })
  return page
}

/** Your data opened from the account menu: the app loaded first unless it already is (`loaded`). */
async function openYourData(page: Page, loaded = false) {
  if (!loaded) await initiallyReady(page, `${APP}/app.html`)
  await account(page).click()
  await page.getByRole('menuitem', { name: 'Your data' }).click()
  const sheet = page.getByRole('dialog', { name: 'Your data' })
  await expect(sheet.locator('#c-data-copy')).toHaveText('Copy everything as text')
  return sheet
}

test('your data · the privacy explanation returns to the pending Unlock sheet', async ({ context }) => {
  const page = await yourData(context)
  const data = await openYourData(page)
  const other = await context.newPage()
  await other.goto(`${APP}/favicon.svg`)
  await other.evaluate((key) => localStorage.setItem(key, 'you'), `sophia.personal.lock.v1.${DAVIDE.id}`)
  await data.getByRole('button', { name: 'Unlock to copy or delete' }).click()
  const unlock = page.getByRole('dialog', { name: 'Unlock your personal space' })
  await expect(unlock.getByText('You locked it.')).toBeVisible()
  await unlock.getByRole('button', { name: 'How privacy works' }).click()
  const privacy = page.getByRole('dialog', { name: 'How privacy works' })
  await expect(privacy).toBeVisible()
  await expect(unlock).toHaveCount(0)
  await privacy.getByRole('button', { name: 'Close' }).click()
  await expect(privacy).toHaveCount(0)
  await expect(unlock.getByText('You locked it.')).toBeVisible()
  await expect(data).toHaveCount(0)
})

for (const promise of [true, false]) {
  const way = promise ? 'handed as a promise' : 'written once fetched'

  test(`your data · a copy the browser never answers is said unconfirmed, and starts no second write (${way})`, async ({
    context,
  }) => {
    const page = await yourData(context)
    await silentClipboard(page, promise)
    const sheet = await openYourData(page)
    const copy = sheet.locator('#c-data-copy')
    await copy.click()
    await expect(copy).toHaveText('Copying…')
    await expect.poll(() => clipWrites(page).then((w) => w.length)).toBe(1)
    // The browser never answers: once its wait is over the press says so and is back, never "Copying…" for good.
    await expect(copy).toHaveText('Copy everything as text', SAID_WITHIN)
    const toast = page.locator('.toast')
    await expect(toast).toHaveText('Your browser hasn’t confirmed the copy. It may still reach your clipboard.')
    // While that write is unanswered a press starts no other: it says why, and nothing more is handed over.
    await copy.click()
    await expect(toast).toHaveText('Your browser is still on the last copy. Try again once it answers.')
    expect(await clipWrites(page)).toHaveLength(1)
  })

  test(`your data · an erasure waits for the browser's answer to a copy, never for its wait alone, says the way out and when it answers (${way})`, async ({
    context,
  }) => {
    waitsTwice()
    const page = await yourData(context)
    const erasures: string[] = []
    // The erasure's answer never comes: what matters is whether it is asked.
    await context.route(`${APP}/api/v1/personal/erasure`, (route) => {
      erasures.push(route.request().method())
    })
    await silentClipboard(page, promise)
    const sheet = await openYourData(page)
    await sheet.locator('#c-data-copy').click()
    await expect.poll(() => clipWrites(page).then((w) => w.length)).toBe(1)
    await sheet.locator('#c-del').fill('DELETE')
    const del = sheet.locator('#c-del ~ button')
    await del.click()
    await expect(del).toHaveText('Deleting…')
    // The browser's wait passes and the write is still unanswered: it may yet land, so nothing is erased. Said, with
    // the way out (a reload empties the page's count), and the press is back: no "Deleting…" for good, and no erasure
    // asked behind it.
    const toast = page.locator('.toast')
    await expect(toast).toHaveText(ERASE_WAITS, SAID_WITHIN)
    await expect(del).toHaveText('Delete everything')
    // Pressed again: it waits as long again, and still erases nothing.
    await del.click()
    await expect(del).toHaveText('Deleting…')
    await expect(del).toHaveText('Delete everything', SAID_WITHIN)
    await expect(toast).toHaveText(/Nothing is deleted yet/)
    expect(erasures).toEqual([])
    // It lands, the sheet still open: said answered (the line the refusals waited for, over "Copied"), once, and only
    // now is the erasure asked.
    await page.evaluate(() => window.clip?.answer())
    await expect(toast).toHaveText('Your browser answered the copy. You can delete now.')
    await del.click()
    await expect.poll(() => erasures).toEqual(['POST'])
  })

  test(`your data · a copy that lands after the browser's wait, its sheet still open and no erasure refused, is said copied (${way})`, async ({
    context,
  }) => {
    const page = await yourData(context)
    await silentClipboard(page, promise)
    const sheet = await openYourData(page)
    await sheet.locator('#c-data-copy').click()
    const toast = page.locator('.toast')
    await expect(toast).toHaveText(/hasn’t confirmed the copy/, SAID_WITHIN)
    await page.evaluate(() => window.clip?.answer())
    await expect(toast).toHaveText('Copied to your clipboard')
  })

  test(`your data · a copy that lands after its sheet closed is taken back off the clipboard, and says nothing (${way})`, async ({
    context,
  }) => {
    const page = await yourData(context)
    await silentClipboard(page, promise)
    const sheet = await openYourData(page)
    await sheet.locator('#c-data-copy').click()
    await expect(page.locator('.toast')).toHaveText(/hasn’t confirmed the copy/, SAID_WITHIN)
    await sheet.getByRole('button', { name: 'Close' }).click()
    await expect(sheet).toHaveCount(0)
    await page.evaluate(() => window.clip?.answer())
    await expect.poll(() => clipWrites(page)).toEqual([expect.stringContaining('personal space with Sophia'), ''])
    await expect(page.locator('.toast')).not.toHaveText('Copied to your clipboard')
  })

  test(`your data · a copy that lands after another tab shut the padlock is taken back off the clipboard (${way})`, async ({
    context,
  }) => {
    const page = await yourData(context)
    await silentClipboard(page, promise)
    const sheet = await openYourData(page)
    await sheet.locator('#c-data-copy').click()
    await expect.poll(() => clipWrites(page).then((w) => w.length)).toBe(1)
    const other = await context.newPage()
    await other.goto(`${APP}/favicon.svg`)
    await other.evaluate((key) => localStorage.setItem(key, 'you'), `sophia.personal.lock.v1.${DAVIDE.id}`)
    await expect(sheet.getByRole('button', { name: 'Unlock to copy or delete' })).toBeVisible()
    await page.evaluate(() => window.clip?.answer())
    await expect.poll(() => clipWrites(page)).toEqual([expect.stringContaining('personal space with Sophia'), ''])
    await expect(page.locator('.toast')).not.toHaveText('Copied to your clipboard')
  })

  test(`your data · a copy the browser writes and one it refuses are said so (${way})`, async ({ context }) => {
    const page = await yourData(context)
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    if (!promise) await page.addInitScript(() => Reflect.deleteProperty(window, 'ClipboardItem'))
    const sheet = await openYourData(page)
    const copy = sheet.locator('#c-data-copy')
    await copy.click()
    const toast = page.locator('.toast')
    await expect(toast).toHaveText('Copied to your clipboard')
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('personal space with Sophia')
    await expect(copy).toHaveText('Copy everything as text')
    // Refused (no permission, no focus): said as the clipboard's.
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new DOMException('Refused', 'NotAllowedError'))
      navigator.clipboard.write = () => Promise.reject(new DOMException('Refused', 'NotAllowedError'))
    })
    await copy.click()
    await expect(toast).toHaveText('Couldn’t copy here. Your browser blocked the clipboard.')
    await expect(copy).toHaveText('Copy everything as text')
  })
}

test('your data · an export that fails while the browser never answers says the failure at once, as itself', async ({
  context,
}) => {
  // A refusal the export's read can't repeat (a 409 with no body it reads): said as the export's own failure.
  const page = await yourData(context, (route) => route.fulfill({ status: 409, body: '' }))
  await silentClipboard(page, true)
  const sheet = await openYourData(page)
  const copy = sheet.locator('#c-data-copy')
  const pressed = Date.now()
  await copy.click()
  await expect(page.locator('.toast')).toHaveText('That didn’t go through. Try again.', SAID_WITHIN)
  expect(Date.now() - pressed, 'said as the export failed, not after the browser’s wait').toBeLessThan(3500)
  await expect(copy).toHaveText('Copy everything as text')
  expect(await clipWrites(page)).toEqual([])
})

/** The erasure's requests, noted and never answered: what matters is whether one is asked. */
async function erasuresAsked(context: BrowserContext) {
  const erasures: string[] = []
  await context.route(`${APP}/api/v1/personal/erasure`, (route) => {
    erasures.push(route.request().method())
  })
  return erasures
}

/** Delete everything, typed and pressed in `sheet`. */
async function deleteEverything(sheet: Locator) {
  await sheet.locator('#c-del').fill('DELETE')
  await sheet.locator('#c-del ~ button').click()
}

test('your data · the answer to a refused erasure is said only while its sheet is open: closed, it is forgotten', async ({
  context,
}) => {
  const page = await yourData(context)
  const erasures = await erasuresAsked(context)
  await silentClipboard(page, true)
  let sheet = await openYourData(page)
  await sheet.locator('#c-data-copy').click()
  await expect.poll(() => clipWrites(page).then((w) => w.length)).toBe(1)
  await deleteEverything(sheet)
  const toast = page.locator('.toast')
  await expect(toast).toHaveText(ERASE_WAITS, SAID_WITHIN)
  await sheet.getByRole('button', { name: 'Close' }).click()
  await expect(sheet).toHaveCount(0)
  // Written once its sheet went: taken back, and that emptying answered too.
  await page.evaluate(() => window.clip?.answer())
  await expect.poll(() => clipWrites(page)).toEqual([expect.stringContaining('personal space with Sophia'), ''])
  await page.evaluate(() => window.clip?.answer())
  // Opened again and pressed: erased at once, so every write was answered before the press, and nothing said so.
  sheet = await openYourData(page, true)
  await deleteEverything(sheet)
  await expect.poll(() => erasures).toEqual(['POST'])
  await expect(toast).not.toHaveText('Your browser answered the copy. You can delete now.')
})

for (const promise of [true, false]) {
  const way = promise ? 'handed as a promise' : 'written once fetched'

  test(`your data · a copy closed and reopened within the browser's wait still holds back an erasure until the browser answers it and its emptying (${way})`, async ({
    context,
  }) => {
    waitsTwice()
    const page = await yourData(context)
    const erasures = await erasuresAsked(context)
    await silentClipboard(page, promise)
    let sheet = await openYourData(page)
    await sheet.locator('#c-data-copy').click()
    await expect.poll(() => clipWrites(page).then((w) => w.length)).toBe(1)
    // Well within the browser's wait: closed, opened again, and Delete everything pressed in the new sheet.
    await sheet.getByRole('button', { name: 'Close' }).click()
    await expect(sheet).toHaveCount(0)
    sheet = await openYourData(page, true)
    await deleteEverything(sheet)
    const toast = page.locator('.toast')
    await expect(toast).toHaveText(ERASE_WAITS, SAID_WITHIN)
    expect(erasures).toEqual([])
    // The browser writes the closed sheet's copy: it is asked to empty, and that emptying is unanswered too.
    await page.evaluate(() => window.clip?.answer())
    await expect.poll(() => clipWrites(page)).toEqual([expect.stringContaining('personal space with Sophia'), ''])
    const del = sheet.locator('#c-del ~ button')
    await del.click()
    await expect(del).toHaveText('Deleting…')
    await expect(del).toHaveText('Delete everything', SAID_WITHIN)
    await expect(toast).toHaveText(ERASE_WAITS)
    expect(erasures).toEqual([])
    // Both answered: only now is the erasure asked.
    await page.evaluate(() => window.clip?.answer())
    await sheet.locator('#c-del ~ button').click()
    await expect.poll(() => erasures, SAID_WITHIN).toEqual(['POST'])
  })

  test(`your data · an emptying the browser hasn't answered starts no later copy it could wipe (${way})`, async ({
    context,
  }) => {
    waitsTwice()
    const page = await yourData(context)
    await silentClipboard(page, promise)
    let sheet = await openYourData(page)
    await sheet.locator('#c-data-copy').click()
    await expect.poll(() => clipWrites(page).then((w) => w.length)).toBe(1)
    await sheet.getByRole('button', { name: 'Close' }).click()
    await page.evaluate(() => window.clip?.answer()) // written once its sheet went: asked to empty, unanswered
    await expect.poll(() => clipWrites(page)).toEqual([expect.stringContaining('personal space with Sophia'), ''])
    sheet = await openYourData(page, true)
    const copy = sheet.locator('#c-data-copy')
    const toast = page.locator('.toast')
    await copy.click()
    await expect(toast).toHaveText('Your browser is still on the last copy. Try again once it answers.')
    expect(await clipWrites(page)).toHaveLength(2)
    // The emptying answered: the next copy goes, and nothing empties the clipboard after it.
    await page.evaluate(() => window.clip?.answer())
    await copy.click()
    await expect.poll(() => clipWrites(page).then((w) => w.length)).toBe(3)
    await page.evaluate(() => window.clip?.answer())
    await expect(toast).toHaveText('Copied to your clipboard')
    expect((await clipWrites(page)).at(-1)).toContain('personal space with Sophia')
  })
}

/** Davide's space with one exchange, her reply last: what a reply's Copy copies. */
const SPACE = {
  companion: 'live',
  revision: 2,
  turns: [
    {
      id: '00000000-0000-4000-8000-00000000f001',
      seq: 1,
      author: 'person',
      text: 'Which label is on the note?',
      createdAt: '2026-11-06T17:56:00.000Z',
      replyTo: null,
      reply: 'answered',
      suggestion: null,
    },
    {
      id: '00000000-0000-4000-8000-00000000f002',
      seq: 2,
      author: 'sophia',
      text: 'QA28.',
      createdAt: '2026-11-06T17:56:05.000Z',
      replyTo: '00000000-0000-4000-8000-00000000f001',
      reply: null,
      suggestion: null,
    },
  ],
  earlier: false,
  notes: [],
  releases: [],
  epoch: 0,
  days: 1,
}

test('your data · a reply’s copy the browser hasn’t answered holds back an erasure as Your data’s does', async ({
  context,
}) => {
  waitsTwice()
  const page = await yourData(context)
  await context.route(
    (url) => url.pathname === '/api/v1/personal',
    (route) => route.fulfill({ json: SPACE }),
  )
  const erasures = await erasuresAsked(context)
  await silentClipboard(page, true)
  await initiallyReady(page, `${APP}/app.html`)
  await page.getByRole('button', { name: 'Personal', exact: true }).click()
  const hers = page.locator('.msg.sophia:not(.typing)').last()
  await expect(hers).toContainText('QA28.')
  await hers.hover()
  await hers.getByRole('button', { name: 'Copy' }).click()
  await expect.poll(() => clipWrites(page)).toEqual(['QA28.'])
  await expect(hers.getByRole('button', { name: 'Not confirmed yet' })).toBeVisible(SAID_WITHIN)
  // Another Copy while hers is unanswered writes nothing, and says so.
  const again = hers.getByRole('button', { name: 'Copy' })
  await again.click()
  await expect(hers.getByRole('button', { name: 'Not yet: still copying' })).toBeVisible()
  expect(await clipWrites(page)).toEqual(['QA28.'])
  const sheet = await openYourData(page, true)
  await deleteEverything(sheet)
  await expect(sheet.locator('#c-del ~ button')).toHaveText('Delete everything', SAID_WITHIN)
  await expect(page.locator('.toast')).toHaveText(ERASE_WAITS)
  expect(erasures).toEqual([])
  // Answered (and, were her turn out of sight behind the sheet, its emptying too): only now is the erasure asked.
  await page.evaluate(() => window.clip?.answer())
  // Fixed wait kept: an emptying write may or may not follow the answer (her turn may be in sight), so there is nothing to poll for
  await page.waitForTimeout(300)
  await page.evaluate(() => window.clip?.answer())
  await sheet.locator('#c-del ~ button').click()
  await expect.poll(() => erasures, SAID_WITHIN).toEqual(['POST'])
})

// Home's first run, through the app's own wiring (home-first-run.md): Places' first run, SignedIn's opening with an
// Invite asked, and the project's shell opening its Invite sheet (`first=1`: nothing yet, a name already chosen).
async function firstProject(context: BrowserContext, choice: string) {
  await serve(context)
  const page = await signedInTab(context, LUIS, {})
  await initiallyReady(page, `${APP}/app.html?work=lost&first=1`)
  const how = page.getByRole('region', { name: 'Will you work on your own or with a team?' })
  await how.getByRole('button', { name: new RegExp(choice) }).click()
  const step = page.getByRole('region', { name: 'Name your first project' })
  await step.getByRole('textbox', { name: 'Project name' }).fill('Onboarding pilot')
  await step.getByRole('button', { name: 'Start the project' }).click()
  await expect(page).toHaveURL(new RegExp(`/p/${WORK_PROJECT}`))
  // The project's own head: Invite is offered there, so the shell is on screen.
  await expect(page.getByRole('button', { name: 'Invite', exact: true })).toBeVisible()
  return page
}

test('home first run · «With a team» opens the new project with its Invite sheet', async ({ context }) => {
  const page = await firstProject(context, 'With a team')
  await expect(page.getByRole('dialog', { name: 'Invite' })).toBeVisible()
})

test('home first run · «On my own» opens the new project without it', async ({ context }) => {
  const page = await firstProject(context, 'On my own')
  await expect(page.getByRole('dialog', { name: 'Invite' })).toHaveCount(0)
})

test('revision recovery · real App keeps only the signed-in account’s targets and Sign out clears them', async ({
  context,
}) => {
  await serve(context)
  const prefix = 'sophia.drafts.v1:'
  const target = '00000000-0000-4000-8000-0000000000b1'
  const version = '00000000-0000-4000-8000-0000000000d1'
  const anotherVersion = '00000000-0000-4000-8000-0000000000d2'
  const revisionKey = (person: Person, versionId: string) =>
    prefix + JSON.stringify([person.id, 'report-revision', WORK_PROJECT, person.id, target, versionId])
  const draft = JSON.stringify({
    savedAt: Date.now(),
    revision: {
      state: 'draft',
      instruction: 'Keep these fictional words in the same scope',
      selection: { kind: 'markdown', headings: [] },
    },
  })
  const unknown = JSON.stringify({
    savedAt: Date.now(),
    revision: {
      state: 'unknown',
      key: '00000000-0000-4000-8000-0000000000a1',
      body: { versionId: anotherVersion, instruction: 'An unanswered fictional edit', sections: ['s1'] },
    },
  })
  const page = await signedInTab(context, DAVIDE, {
    [revisionKey(DAVIDE, version)]: draft,
    [revisionKey(DAVIDE, anotherVersion)]: unknown,
    [revisionKey(LUIS, version)]: draft,
    [OTHER_PART]: '{}',
  })
  await initiallyReady(page, `${APP}/app.html`)
  await expect(account(page)).toBeVisible()
  await expect
    .poll(() => draftsInTab(page))
    .toEqual([revisionKey(DAVIDE, version), revisionKey(DAVIDE, anotherVersion)])
  await account(page).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page.locator('input[type="email"]')).toBeVisible()
  expect(await draftsInTab(page)).toEqual([])
  expect(await page.evaluate((other) => sessionStorage.getItem(other), OTHER_PART)).toBe('{}')
})
