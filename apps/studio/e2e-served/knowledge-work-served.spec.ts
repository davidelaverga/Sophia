import { expect, test, type Locator, type Page, type Request } from '@playwright/test'

function need(name: string): string {
  const value = process.env[`SOPHIA_KNOWLEDGE_WORK_${name}`]
  if (!value) throw new Error(`Missing SOPHIA_KNOWLEDGE_WORK_${name}`)
  return value
}

const seed = {
  identity: need('IDENTITY'),
  projectId: need('PROJECT'),
  conversationId: need('CONVERSATION'),
  title: need('TITLE'),
  artifactId: need('ARTIFACT'),
  versionId: need('V1'),
  passage: need('PASSAGE'),
}
const project = `/p/${seed.projectId}`
const thread = `${project}/conversations#conversation-${seed.conversationId}`
const report = `${project}/knowledge?report=${seed.artifactId}&version=${seed.versionId}`
const endpoint = `/api/v1/conversations/${seed.conversationId}/inputs/addressed`
const compose = (page: Page) => page.getByRole('textbox', { name: 'Continue this question with the team' })
const destination = (page: Page) => page.getByRole('dialog', { name: 'Ask in Work' })
const question = (page: Page) => page.getByRole('dialog', { name: 'Ask about this passage' })
const sent = (request: Request) => request.method() === 'POST' && new URL(request.url()).pathname === endpoint

test.beforeEach(async ({ context, page, baseURL }) => {
  await context.route(
    (url) => url.protocol.startsWith('http') && url.origin !== baseURL,
    (route) => route.abort(),
  )
  await page.addInitScript((identity) => sessionStorage.setItem('sophia.dev.identity', identity), seed.identity)
})

async function openQuestion(page: Page, draft: string, text: string) {
  await page.goto(thread)
  await compose(page).fill(draft)
  await page.goto(report)
  await page.getByText(seed.passage, { exact: true }).selectText()
  await page.getByRole('toolbar', { name: 'The selected passage' }).getByRole('button', { name: 'Ask in Work' }).click()
  await expect(destination(page).getByText(seed.passage.replace(/[.!?]$/u, ''), { exact: true })).toBeVisible()
  await destination(page).getByLabel('Existing Work conversation').selectOption(seed.conversationId)
  await destination(page).getByRole('button', { name: 'Continue to Work' }).click()
  await expect(question(page)).toContainText(seed.title)
  await expect(page).toHaveURL(new RegExp(`#conversation-${seed.conversationId}$`))
  await question(page).getByLabel('Your question').fill(text)
}

async function sourcesInWork(page: Page, words: string) {
  const answer = page.locator('.conv-msg.sophia').filter({ hasText: words })
  const knowledge = answer.getByRole('link', { name: 'Knowledge passage' })
  const code = answer.getByRole('button', { name: /GitHub fixture/ })
  await expect(knowledge).toHaveAttribute('href', new RegExp(`version=${seed.versionId}&passage=\\d+\\.\\d+\\.\\d+`))
  await expect(code).toBeVisible()
  return { knowledge, code }
}

async function openGitHubSource(page: Page, code: Locator) {
  const source = page.waitForResponse(
    (response) => response.request().method() === 'GET' && new URL(response.url()).pathname.endsWith('/source-excerpt'),
  )
  await code.click()
  expect((await source).status()).toBe(200)
  const sheet = page.getByRole('dialog', { name: 'GitHub fixture source' })
  await expect(sheet).toContainText('9d41c423bb1f8edf72386fe00182790e1ea3a157')
  await expect(sheet).toContainText('src/report-flow.ts · lines 2–5')
  await expect(sheet).toContainText(
    'https://github.com/sophia-fixtures/render-flow/blob/9d41c423bb1f8edf72386fe00182790e1ea3a157/src/report-flow.ts#L2-L5',
  )
  await expect(sheet.getByLabel('Source excerpt')).toContainText(
    'Studio submits an authenticated report request to the API.',
  )
  await expect(sheet.getByRole('link')).toHaveCount(0)
  await sheet.getByRole('button', { name: 'Close' }).click()
  await expect(code).toBeFocused()
}

test('served Work · the named conversation saves the answer and both sources across reload', async ({ page }) => {
  const draft = 'A separate unsent Work draft'
  const text = `How does a Studio request become a rendered report, and which commit contains the change? ${Date.now()}`
  const writes: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST') writes.push(new URL(request.url()).pathname)
  })
  await openQuestion(page, draft, text)
  expect(writes).toEqual([])
  const accepted = page.waitForResponse((response) => sent(response.request()))
  await question(page).getByRole('button', { name: 'Send question' }).click()
  expect((await accepted).status()).toBe(202)
  await sourcesInWork(page, 'two days')
  await page.reload()
  const { knowledge, code } = await sourcesInWork(page, 'two days')
  await expect(page.getByText(text, { exact: true })).toHaveCount(1)
  await expect(compose(page)).toHaveValue(draft)
  expect(writes).toEqual([endpoint])
  await openGitHubSource(page, code)
  await openGitHubSource(page, code)
  await knowledge.click()
  await expect(page.locator('.md [data-linked]')).toBeFocused()
  await expect(page.locator('.md [data-linked]')).toContainText(seed.passage)
})

test('served Work · a lost receipt can be recovered after reload with the same addressed request', async ({ page }) => {
  const text = `Which commit contains the report pipeline? ${Date.now()}`
  const recorded: { key: string | null; body: string | null }[] = []
  page.on('request', (request) => {
    if (sent(request)) recorded.push({ key: request.headers()['idempotency-key'] ?? null, body: request.postData() })
  })
  await openQuestion(page, 'Draft survives receipt recovery', text)
  let first = true
  await page.route('**/inputs/addressed', async (route) => {
    if (!first) return route.continue()
    first = false
    const accepted = await route.fetch()
    expect(accepted.status()).toBe(202)
    await accepted.dispose()
    await route.abort()
  })
  await question(page).getByRole('button', { name: 'Send question' }).click()
  await expect(question(page).getByText(/Send isn’t confirmed/)).toBeVisible()
  await page.reload()
  const recovered = page.waitForResponse((response) => sent(response.request()))
  await page.getByRole('button', { name: /^Send$/ }).click()
  expect((await recovered).status()).toBe(202)
  expect(recorded).toHaveLength(2)
  expect(recorded[0]?.key).toBeTruthy()
  expect(recorded[1]).toEqual(recorded[0])
  await expect(page.getByText(text, { exact: true })).toHaveCount(1)
  await expect(compose(page)).toHaveValue('Draft survives receipt recovery')
})
