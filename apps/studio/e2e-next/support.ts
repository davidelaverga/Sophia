// Shared by the pilot's browser checks (VP-06): a synthetic signed-in session for the app's fixture page, and what the
// fixture (fixtures/next-app.tsx) lists. Every account and word here is made up.
import { expect, type BrowserContext, type Page } from '@playwright/test'

export const ON = 'http://127.0.0.1:5194'
export const OFF = 'http://127.0.0.1:5195'
/** Key the synthetic Auth session is kept under (the page's own address, as the attention checks use). */
const SESSION_KEY = 'sb-127-auth-token'
export const MARA = { id: '00000000-0000-4000-8000-00000000a0a1', email: 'mara@sophia.test' }
export const PROJECT = '00000000-0000-4000-8000-0000000000aa'

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

/** A synthetic session, unsigned: only the synthetic Auth service ever sees it, and it signs nothing. */
function session(person: { id: string; email: string }) {
  const exp = Math.floor(Date.now() / 1000) + 24 * 3600
  const claims = { sub: person.id, email: person.email, role: 'authenticated', aud: 'authenticated', exp }
  return {
    access_token: `${part({ alg: 'none', typ: 'JWT' })}.${part({ ...claims, is_anonymous: false })}.synthetic`,
    refresh_token: `synthetic-refresh-${person.id}`,
    token_type: 'bearer',
    expires_in: 24 * 3600,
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

/** Nothing may leave the app's own servers, and the synthetic Auth service has nothing to say. */
export async function sealed(context: BrowserContext): Promise<string[]> {
  const left: string[] = []
  context.on('request', (request) => {
    const { protocol, origin } = new URL(request.url())
    if (origin !== ON && origin !== OFF && protocol !== 'data:' && protocol !== 'blob:') left.push(request.url())
  })
  await context.route(
    (url) => url.origin !== ON && url.origin !== OFF,
    (route) => route.abort(),
  )
  for (const app of [ON, OFF]) {
    await context.route(`${app}/synthetic-auth/**`, (route) =>
      route.fulfill({ status: 404, json: { code: 404, msg: 'Synthetic Auth: nothing here' } }),
    )
  }
  return left
}

/** A tab of `app` whose Supabase session is `person`'s, before the app first loads. */
export async function signedIn(context: BrowserContext, app: string, person = MARA, prefer = true): Promise<Page> {
  const page = await context.newPage()
  await page.goto(`${app}/favicon.svg`)
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
    SESSION_KEY,
    JSON.stringify(session(person)),
  ] as const)
  // The person's choice, kept in this browser (app/next.ts): no settings control exists yet.
  if (prefer) await page.evaluate(() => localStorage.setItem('sophia.next', 'on'))
  return page
}

/** Opens the app's Home with the fixture asked for `fx` (see fixtures/next-app.tsx). */
export async function openHome(page: Page, app = ON, fx = '', extra = ''): Promise<void> {
  await page.goto(`${app}/?work=lost&fx=${fx}${extra}`)
}

/** What the fixture lists now (fixtures/next-app.tsx). */
export interface Listed {
  mode: string
  sent: { key: string | null; epoch: string | null; body: string; path: string }[]
  delivered: string[]
  reads: string[]
  seen: string[]
  /** Every request the app made (the fixture API answers in the page, so the browser's network does not show them). */
  requests: { method: string; url: string; body: string; key: string | null }[]
}

const emptyList = (): Listed => ({ mode: 'ok', sent: [], delivered: [], reads: [], seen: [], requests: [] })

export async function listed(page: Page): Promise<Listed> {
  const raw: string = await page.evaluate(() => JSON.stringify(Reflect.get(window, 'nextFixture') ?? null))
  const value: unknown = JSON.parse(raw)
  if (typeof value !== 'object' || value === null) return emptyList()
  return { ...emptyList(), ...value }
}

/** The pilot's Home on screen. */
export const home = (page: Page) => page.getByRole('main', { name: 'Home' }).and(page.locator('[data-next]'))

export { expect }
