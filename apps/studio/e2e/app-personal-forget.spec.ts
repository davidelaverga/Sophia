import { expect, test, type BrowserContext, type Page, type Request, type Route } from '@playwright/test'

// Forget through the actual Studio app (fixtures/app.tsx), signed in by a synthetic Auth service, over a small space
// kept here in place of the API: a lost answer, no connection, and a second tab. The words chosen for forgetting must
// be nowhere on the page once they are gone, and the page must never say they stayed when they did not
// (docs/plans/personal-forget-words.md). Nothing reaches an Auth service or an API.
const APP = 'http://127.0.0.1:5198'
const SESSION_KEY = 'sb-127-auth-token'
const ANA = { id: '00000000-0000-4000-8000-00000000a001', email: 'ana@sophia.test' }
const NOTE = 'Zebra crossing lessons on Mondays'
const SECRET = /zebra/i

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
/** A synthetic session, unsigned: only the synthetic Auth service ever sees it, and it signs nothing. */
function session() {
  const exp = Math.floor(Date.now() / 1000) + 24 * 3600
  const user = { id: ANA.id, email: ANA.email, aud: 'authenticated', role: 'authenticated', is_anonymous: false }
  return {
    access_token: `${part({ alg: 'none', typ: 'JWT' })}.${part({ ...user, sub: ANA.id, exp })}.synthetic`,
    refresh_token: 'synthetic-refresh',
    token_type: 'bearer',
    expires_in: 24 * 3600,
    expires_at: exp,
    user: { ...user, app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-10-01T00:00:00Z' },
  }
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const T0 = Date.now()
const LISTED = 6

function turnOf(seq: number, text: string) {
  const person = seq % 2 === 1
  return {
    id: id(1000 + seq),
    seq,
    author: person ? 'person' : 'sophia',
    text,
    createdAt: new Date(T0 - (60 - seq) * 60_000).toISOString(),
    replyTo: person ? null : id(1000 + seq - 1),
    reply: person ? 'answered' : null,
    suggestion: null,
  }
}

type Answer = 'ok' | 'gone-502' | 'lost' | 'changed'

/** The space as the API would keep it: 20 turns, the newest 6 listed, the note's words among those read back. */
class Space {
  turns = Array.from({ length: 20 }, (_, i) =>
    turnOf(
      i + 1,
      i === 4 || i === 5 ? `The zebra crossing lessons, line ${String(i + 1)}` : `Plain line ${String(i + 1)}`,
    ),
  )
  notes = [NOTE, 'Water the plants'].map((text, i) => ({
    id: id(501 + i),
    text,
    keptBy: 'person',
    fromTurnId: null,
    createdAt: new Date(T0 - 600_000 * (i + 1)).toISOString(),
  }))
  revision = 1
  answer: Answer = 'ok'
  offline = false
  /** Held answers to Forget, let go by the test. */
  hold: Promise<void> | null = null
  readonly asked: string[] = []

  private readonly goes = () => this.turns.filter((t) => SECRET.test(t.text))

  private commit() {
    const gone = new Set(this.goes())
    this.turns = this.turns.filter((t) => !gone.has(t))
    this.notes = this.notes.filter((n) => n.text !== NOTE)
    this.revision += 1
  }

  private read() {
    const { revision, notes } = this
    const turns = this.turns.slice(-LISTED)
    return { companion: 'rehearsal', revision, epoch: 1, days: 1, earlier: true, turns, notes, releases: [] }
  }

  private earlier(before: number) {
    const older = this.turns.filter((t) => t.seq < before)
    return { turns: older.slice(-10), earlier: older.length > 10 }
  }

  private preview() {
    const messages = this.goes().map(({ id: turn, author, text, createdAt }) => {
      return { id: turn, kind: 'message', author, text, createdAt }
    })
    return { noteId: id(501), reach: 'a'.repeat(64), writing: false, unseen: 0, messages }
  }

  private async forget(route: Route) {
    await this.hold
    const refused = (status: number, code: string) =>
      route.fulfill({ status, json: { code, message: code, retry: 'never', requestId: id(999) } })
    if (this.answer === 'changed') return refused(409, 'stale_revision')
    if (this.answer === 'lost') return route.abort('internetdisconnected')
    const kept = this.notes.some((n) => n.text === NOTE)
    if (!kept) return refused(404, 'not_found')
    this.commit()
    if (this.answer === 'gone-502')
      return route.fulfill({ status: 502, contentType: 'text/html', body: '<html></html>' })
    const none = { turnId: null, seq: null, suggestionId: null, noteId: null, releaseId: null, projectId: null }
    const erased = { turns: 2, notes: 1, suggestions: 0 }
    return route.fulfill({ status: 202, json: { operation: 'forget_words', revision: this.revision, ...none, erased } })
  }

  private get(request: Request): object | null {
    const url = new URL(request.url())
    if (url.pathname.endsWith('/personal')) return this.read()
    if (url.pathname.endsWith('/turns/earlier')) return this.earlier(Number(url.searchParams.get('before')))
    if (url.pathname.endsWith('/forget-words')) return this.preview()
    if (url.pathname.endsWith('/projects')) return { projects: [], personalEpoch: 1 }
    return null
  }

  async serve(route: Route) {
    const request = route.request()
    this.asked.push(`${request.method()} ${new URL(request.url()).pathname}`)
    if (this.offline) return route.abort('internetdisconnected')
    if (request.method() === 'POST') return this.forget(route)
    const json = this.get(request)
    if (json) return route.fulfill({ json })
    return route.fulfill({
      status: 503,
      json: { code: 'unavailable', message: 'Synthetic', retry: 'never', requestId: id(999) },
    })
  }
}

async function served(context: BrowserContext): Promise<Space> {
  const space = new Space()
  await context.route(`${APP}/synthetic-auth/**`, (route) => route.fulfill({ status: 404, json: {} }))
  await context.route(`${APP}/api/**`, (route) => space.serve(route))
  return space
}

/** The app open on Personal. */
async function signedIn(page: Page) {
  await page.goto(`${APP}/favicon.svg`)
  await page.evaluate((at) => localStorage.setItem(at.key, at.value), {
    key: SESSION_KEY,
    value: JSON.stringify(session()),
  })
  await page.goto(`${APP}/app.html`)
  await page.getByRole('button', { name: 'Personal', exact: true }).click()
}

/** The app open on Personal, the older messages read back, the notes open. */
async function opened(context: BrowserContext): Promise<Page> {
  const page = await context.newPage()
  await signedIn(page)
  await expect(page.getByText('Plain line 20', { exact: true })).toBeVisible()
  await page.locator('.c3-day').first().click()
  await page.getByRole('menuitem', { name: 'Show earlier days' }).click()
  await expect(page.getByText('The zebra crossing lessons, line 5')).toHaveCount(1)
  await page.locator('.c3-notes-toggle').click()
  await expect(noteOf(page)).toBeVisible()
  return page
}

const noteOf = (page: Page) => page.locator('#c-notes .c2-t', { hasText: NOTE })
const words = (page: Page) => page.evaluate(() => document.body.innerText)
const ask = async (page: Page) => {
  await noteOf(page).getByRole('button', { name: 'Forget' }).click()
  await expect(noteOf(page).getByRole('listitem')).toHaveCount(2)
}
const confirm = (page: Page) => noteOf(page).getByRole('button', { name: 'Forget it' }).click()

test('however many messages go, both answers stay in sight', async ({ context }) => {
  const space = await served(context)
  space.turns = Array.from({ length: 60 }, (_, i) => turnOf(i + 1, `Zebra crossing lessons, line ${String(i + 1)}`))
  const page = await context.newPage()
  await signedIn(page)
  await page.locator('.c3-notes-toggle').click()
  await noteOf(page).getByRole('button', { name: 'Forget' }).click()
  await expect(noteOf(page).getByRole('listitem')).toHaveCount(60)
  await expect(noteOf(page).getByRole('button', { name: 'Keep it' })).toBeInViewport({ ratio: 1 })
  await expect(noteOf(page).getByRole('button', { name: 'Forget it' })).toBeInViewport({ ratio: 1 })
})

test('forgotten: the words leave the notes and what was read back, and the older messages stay', async ({
  context,
}) => {
  const space = await served(context)
  const page = await opened(context)
  await ask(page)
  await confirm(page)
  await expect(noteOf(page)).toHaveCount(0)
  await expect.poll(() => words(page)).not.toMatch(SECRET)
  await expect(page.getByText('Plain line 7', { exact: true })).toHaveCount(1)
  expect(space.asked.filter((a) => a.startsWith('POST'))).toHaveLength(1)
})

test('forgotten, but the answer was lost on the way: the page reads what stands and says it is gone', async ({
  context,
}) => {
  const space = await served(context)
  const page = await opened(context)
  space.answer = 'gone-502'
  await ask(page)
  await confirm(page)
  await expect(noteOf(page)).toHaveCount(0)
  await expect.poll(() => words(page)).not.toMatch(SECRET)
  await expect(page.getByText(/didn’t go through|nothing was forgotten|may or may not/i)).toHaveCount(0)
})

test('no connection: it says nobody can tell yet, and the conversation stays on the page', async ({ context }) => {
  const space = await served(context)
  const page = await opened(context)
  await ask(page)
  space.offline = true
  await confirm(page)
  // Every read is tried a few times first (account-cache.ts).
  await expect(page.getByText(/may or may not be forgotten/)).toHaveCount(1, { timeout: 15_000 })
  await expect(page.getByText('Plain line 20', { exact: true })).toBeVisible()
  await expect(noteOf(page)).toBeVisible()
})

test('what goes changed since it was shown: nothing goes, and it says so', async ({ context }) => {
  const space = await served(context)
  const page = await opened(context)
  await ask(page)
  space.answer = 'changed'
  await confirm(page)
  await expect(page.getByText(/What goes with it changed/)).toHaveCount(1)
  await expect(noteOf(page)).toBeVisible()
})

test('while it goes it says so, and what is being typed keeps its words and its focus', async ({ context }) => {
  const space = await served(context)
  const page = await opened(context)
  const held = Promise.withResolvers<void>()
  space.hold = held.promise
  await ask(page)
  await confirm(page)
  await expect(noteOf(page)).toContainText('Forgetting…')
  const field = page.getByRole('textbox', { name: 'Write a note' })
  await field.click()
  await page.keyboard.type('Buy ')
  // The note leaves first, then the space is read again, and only then is the Forget over.
  const readAgain = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith('/api/v1/personal'))
  held.resolve()
  await expect(noteOf(page)).toHaveCount(0)
  await (await readAgain).finished()
  // Fixed wait kept: negative check: the Forget that ends must not move the focus; nothing marks an absence
  await page.waitForTimeout(300)
  await expect(field).toBeFocused()
  await page.keyboard.type('bread')
  await expect(field).toHaveValue('Buy bread')
})

test('a second tab lets the words go too, once it reads again', async ({ context }) => {
  await served(context)
  const [first, second] = [await opened(context), await opened(context)]
  await first.bringToFront()
  await ask(first)
  await confirm(first)
  await expect(noteOf(first)).toHaveCount(0)
  await second.bringToFront()
  // Coming back to a tab reads the space again (the query library hears `visibilitychange`).
  await second.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect(noteOf(second)).toHaveCount(0)
  await expect.poll(() => words(second)).not.toMatch(SECRET)
  await expect(second.getByText('Plain line 7', { exact: true })).toHaveCount(1)
})
