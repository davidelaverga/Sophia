import { expect, test, type Page } from '@playwright/test'
import { PROJECT } from '../fixtures/data.ts'
import { PILOT_MEMBER, PILOT_REPORT, PILOT_TITLE, PILOT_VERSIONS } from '../fixtures/melih-pilot-data.ts'

const knowledgePath = `/p/${PROJECT}/knowledge`
const appOrigin = (baseURL: string | undefined) =>
  baseURL && baseURL !== 'http://127.0.0.1:5199' ? baseURL : 'http://127.0.0.1:5198'
const MODE = 'pilot=melih-syn-01'
const [v1, v2] = PILOT_VERSIONS

const pane = (page: Page) => page.getByRole('complementary', { name: PILOT_TITLE })
const paragraph = (page: Page, passage: string) => pane(page).getByText(passage, { exact: true })
const linked = (page: Page) => pane(page).locator('.md [data-linked]')
const selection = (page: Page) => page.getByRole('toolbar', { name: 'The selected passage' })
const showLatest = (page: Page) => pane(page).getByRole('button', { name: 'Show it', exact: true })
const versionIn = (page: Page) => new URL(page.url()).searchParams.get('version')

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

function syntheticSession() {
  const expiry = Math.floor(Date.now() / 1000) + 3600
  const user = {
    id: PILOT_MEMBER.id,
    email: PILOT_MEMBER.email,
    aud: 'authenticated',
    role: 'authenticated',
    is_anonymous: false,
    app_metadata: { provider: 'email' },
    user_metadata: {},
    created_at: '2026-12-04T10:00:00.000Z',
  }
  return {
    access_token: `${part({ alg: 'none' })}.${part({
      sub: user.id,
      email: user.email,
      aud: user.aud,
      role: user.role,
      is_anonymous: user.is_anonymous,
      exp: expiry,
    })}.synthetic`,
    refresh_token: 'synthetic-refresh',
    expires_at: expiry,
    expires_in: 3600,
    token_type: 'bearer',
    user,
  }
}

test.beforeEach(async ({ baseURL, context, page }) => {
  const app = appOrigin(baseURL)
  await context.route(
    (url) => url.protocol.startsWith('http') && url.origin !== app,
    (route) => route.abort(),
  )
  await context.route(`${app}/synthetic-auth/**`, (route) => route.fulfill({ status: 404 }))
  // The application API must be answered in-page. Fail any request that escapes the fixture.
  await context.route(`${app}/api/**`, (route) => route.abort())
  const session = syntheticSession()
  await page.goto(`${app}/favicon.svg`)
  await page.evaluate((kept) => localStorage.setItem('sb-127-auth-token', JSON.stringify(kept)), session)
})

test.afterEach(async ({ page }) => {
  const receipt = await page.evaluate(() => {
    const fixture = window.appFixture
    if (!fixture) throw new Error('the signed-in fixture did not start')
    return { asked: [...fixture.asked], unexpected: [...fixture.unexpected] }
  })
  expect(receipt.asked).toContain(`GET /api/v1/projects/${PROJECT}/membership by ${PILOT_MEMBER.id}`)
  expect(receipt.asked.filter((request) => !request.startsWith('GET '))).toEqual([])
  expect(receipt.unexpected).toEqual([])
})

test('synthetic Knowledge · v1 stays selected through publication and its link reopens v1', async ({
  page,
  baseURL,
}) => {
  await publishWhileV1Selected(page, appOrigin(baseURL))
  const link = await passageLink(page, v1.id)
  await showV2(page)
  await reopenAndReload(page, link, v1)
})

test('synthetic Knowledge · an explicitly selected v2 link reopens and reloads v2', async ({ page, baseURL }) => {
  // Four Studio document loads share the journey budget. Passage and focus assertions keep their default deadline.
  test.setTimeout(60_000)
  await publishWhileV1Selected(page, appOrigin(baseURL))
  const v1Address = page.url()
  await showV2(page)
  await paragraph(page, v2.passage).selectText()
  const link = await passageLink(page, v2.id)

  // Open the v2 citation from v1, as when returning to the earlier version's link first.
  await page.goto(v1Address)
  // Vite's signed-in Studio loads asynchronously after the document. Start checking the passage once Knowledge mounts.
  await page.getByRole('navigation', { name: 'Project views' }).getByRole('link', { name: 'Knowledge' }).waitFor()
  await expect(paragraph(page, v1.passage)).toBeVisible()
  expect(versionIn(page)).toBe(v1.id)
  await reopenAndReload(page, link, v2)
})

test('synthetic Knowledge · a link to unpublished v2 cannot substitute v1', async ({ page, baseURL }) => {
  const app = appOrigin(baseURL)
  await page.goto(`${app}${knowledgePath}?${MODE}&report=${PILOT_REPORT}&version=${v2.id}`)
  // As above: the answer's deadline begins once the signed-in Studio is there, not with its loading.
  await page.getByRole('navigation', { name: 'Project views' }).getByRole('link', { name: 'Knowledge' }).waitFor()
  const unavailable = page.getByRole('complementary', { name: 'Report', exact: true })
  await expect(unavailable.getByRole('alert')).toContainText('This version isn’t available.')
  await expect(unavailable.getByText(v1.passage, { exact: true })).toHaveCount(0)
  await expect(unavailable.getByText(v2.passage, { exact: true })).toHaveCount(0)
  expect(versionIn(page)).toBe(v2.id)
})

async function publishWhileV1Selected(page: Page, app: string) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: app })
  await page.goto(`${app}${knowledgePath}?${MODE}`)
  await expect(page.getByRole('note')).toContainText('Simulated')
  await page.getByRole('button', { name: PILOT_TITLE, exact: true }).click()
  await expect(paragraph(page, v1.passage)).toBeVisible()
  expect(versionIn(page)).toBe(v1.id)
  await paragraph(page, v1.passage).selectText()
  await expect(selection(page)).toBeVisible()

  await expect(showLatest(page)).toHaveCount(0)
  await page.evaluate(() => {
    const publish = window.melihPilotFixture?.publishV2
    if (!publish) throw new Error('the pilot publication control is missing')
    publish()
  })
  await expect(showLatest(page)).toBeVisible()
  expect(versionIn(page)).toBe(v1.id)
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(v1.passage)
  await expect(paragraph(page, v2.passage)).toHaveCount(0)
}

async function showV2(page: Page) {
  await showLatest(page).click()
  await expect(paragraph(page, v2.passage)).toBeVisible()
  expect(versionIn(page)).toBe(v2.id)
  await expect(paragraph(page, v1.passage)).toHaveCount(0)
}

async function reopenAndReload(page: Page, link: URL, version: (typeof PILOT_VERSIONS)[number]) {
  await page.goto(link.href)
  await expect(linked(page)).toHaveText(version.passage)
  await expect(linked(page)).toBeFocused()
  await expect(page).not.toHaveURL(/passage=/)
  await page.reload()
  await expect(paragraph(page, version.passage)).toBeVisible()
  expect(versionIn(page)).toBe(version.id)
}

async function passageLink(page: Page, version: string): Promise<URL> {
  await selection(page).getByRole('button', { name: 'Link' }).click()
  await expect(pane(page).getByText('Link copied.')).toBeVisible()
  const link = new URL(await page.evaluate(() => navigator.clipboard.readText()))
  expect(link.origin).toBe(new URL(page.url()).origin)
  expect(link.pathname).toBe(knowledgePath)
  expect(link.searchParams.get('report')).toBe(PILOT_REPORT)
  expect(link.searchParams.get('version')).toBe(version)
  expect(link.searchParams.get('passage')).toMatch(/^\d+\.\d+\.\d+$/u)
  return link
}
