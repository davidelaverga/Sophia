import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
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
const compose = (page: Page) => page.getByRole('textbox', { name: 'Continue this conversation' })
const destination = (page: Page) => page.getByRole('dialog', { name: 'Ask in Work' })
const question = (page: Page) => page.getByRole('dialog', { name: 'Ask about this passage' })
const sent = (request: Request) => request.method() === 'POST' && new URL(request.url()).pathname === endpoint
const documentTab = (page: Page) => page.getByRole('tabpanel', { name: 'Document' })
const askInWork = (page: Page) =>
  page.getByRole('toolbar', { name: 'The selected passage' }).getByRole('button', { name: 'Ask in Work' })
const sourceLinks = (page: Page, version: string) =>
  page.getByRole('link', { name: 'Knowledge passage' }).and(page.locator(`a[href*="version=${version}"]`))

const controlPath = process.env.SOPHIA_KNOWLEDGE_WORK_CONTROL
const sessionPath = process.env.SOPHIA_KNOWLEDGE_WORK_SESSION
const secondVersion = process.env.SOPHIA_KNOWLEDGE_WORK_V2
const runControl = promisify(execFile)
async function fixtureControl(...args: string[]) {
  if (!controlPath || !sessionPath) throw new Error('The local fixture control and private session are required')
  await runControl(process.execPath, [controlPath, sessionPath, ...args])
}

test.beforeEach(async ({ context, page, baseURL }) => {
  await context.route(
    (url) => url.protocol.startsWith('http') && url.origin !== baseURL,
    (route) => route.abort(),
  )
  await page.addInitScript((identity) => sessionStorage.setItem('sophia.dev.identity', identity), seed.identity)
})

async function selectAndAsk(page: Page, passage: string, text: string) {
  await documentTab(page).getByText(passage, { exact: true }).selectText()
  await askInWork(page).click()
  await expect(destination(page).getByText(passage.replace(/[.!?]$/u, ''), { exact: true })).toBeVisible()
  await destination(page).getByLabel('Existing Work conversation').selectOption(seed.conversationId)
  await destination(page).getByRole('button', { name: 'Continue to Work' }).click()
  await expect(question(page)).toContainText(seed.title)
  await expect(page).toHaveURL(new RegExp(`#conversation-${seed.conversationId}$`))
  await question(page).getByLabel('Your question').fill(text)
}

async function openQuestion(page: Page, draft: string, text: string) {
  await page.goto(thread)
  await compose(page).fill(draft)
  await page.goto(report)
  await selectAndAsk(page, seed.passage, text)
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
  await expect
    .poll(() => sheet.getByLabel('Source excerpt').textContent())
    .toBe(
      [
        '// Studio submits an authenticated report request to the API.',
        '// The API validates the project and queues a render job for the immutable report version.',
        '// A render worker produces the PDF and records the rendition for that version.',
        '// Studio shows the recorded rendition for that same version.',
      ].join('\n'),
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
  const bookmark = await knowledge.getAttribute('href')
  expect(bookmark).toBeTruthy()
  await knowledge.click()
  const exact = page.locator('.md [data-linked]')
  await expect(exact).toBeFocused()
  await expect(exact).toContainText(seed.passage)
  await page.reload()
  await expect(exact).toBeFocused()
  await expect(exact).toBeInViewport()
  await expect(exact).toContainText(seed.passage)
  await expect(page).toHaveURL(bookmark ?? '')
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
  const composer = page.getByRole('form', { name: 'Conversation composer' })
  const retry = composer.getByRole('button', { name: 'Send original request again', exact: true })
  await expect(retry).toHaveAccessibleDescription(
    /Ask Sophia about the original Knowledge passage.*Visible to project members.*Retry uses the original question and passage/,
  )
  await expect(compose(page)).toHaveAccessibleDescription('Your conversation draft stays separate.')
  await expect(composer.getByRole('radiogroup', { name: 'Message recipient' })).toHaveCount(0)
  await expect(composer.getByText('Message team', { exact: true })).toHaveCount(0)
  const list = (url: URL) => url.pathname === `/api/v1/projects/${seed.projectId}/conversations`
  await page.route(list, (route) => route.fulfill({ status: 503, json: { code: 'unavailable' } }))
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect(composer.getByText('Conversation access couldn’t be confirmed.')).toBeVisible()
  await expect(retry).toBeDisabled()
  await retry.press('Enter')
  expect(recorded).toHaveLength(1)

  await page.unroute(list)
  await composer.getByRole('button', { name: 'Check conversation access' }).press('Enter')
  await expect(retry).toBeFocused()
  await expect(retry).toBeEnabled()
  const recovered = page.waitForResponse((response) => sent(response.request()))
  await retry.click()
  expect((await recovered).status()).toBe(202)
  expect(recorded).toHaveLength(2)
  expect(recorded[0]?.key).toBeTruthy()
  expect(recorded[1]).toEqual(recorded[0])
  await expect(page.getByText(text, { exact: true })).toHaveCount(1)
  await expect(compose(page)).toHaveValue('Draft survives receipt recovery')
})

test('served Work · a heading is ineligible and a report switch clears the earlier selection', async ({ page }) => {
  test.skip(!controlPath || !sessionPath || !secondVersion, 'Requires the isolated API fixture publish control')
  if (!secondVersion) throw new Error('Missing second version')
  const secondPassage = seed.passage.replace('two days', 'five days')
  await page.goto(report)
  await documentTab(page).getByRole('heading', { name: 'Turnaround', exact: true }).selectText()
  await expect(
    page.getByText('Select text within one paragraph, list item, table cell, or code block to ask in Work.'),
  ).toBeVisible()
  await expect(askInWork(page)).toHaveCount(0)
  await documentTab(page).getByText(seed.passage, { exact: true }).selectText()
  await expect(askInWork(page)).toBeVisible()
  await fixtureControl('publish-v2')
  const show = page.getByRole('button', { name: 'Show it', exact: true })
  await expect(show).toBeVisible({ timeout: 25000 })
  await expect(page).toHaveURL(new RegExp(`version=${seed.versionId}`))
  await expect(askInWork(page)).toBeVisible()
  // Keep the text selection until the version switches, independently of native mouse selection collapse.
  await show.evaluate((button) => button.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await expect(page).toHaveURL(new RegExp(`version=${secondVersion}`))
  await expect(documentTab(page).getByText(secondPassage, { exact: true })).toBeVisible()
  await expect(askInWork(page)).toHaveCount(0)
  await selectAndAsk(page, secondPassage, 'How long does the newly selected version take?')
  const accepted = page.waitForResponse((response) => sent(response.request()))
  await question(page).getByRole('button', { name: 'Send question' }).click()
  const response = await accepted
  expect(response.status()).toBe(202)
  expect(response.request().postDataJSON()).toMatchObject({ knowledgePassage: { artifactVersionId: secondVersion } })
  await expect(sourceLinks(page, secondVersion)).toBeVisible()
  await page.reload()
  await expect(sourceLinks(page, secondVersion)).toBeVisible()
  await expect(sourceLinks(page, seed.versionId).first()).toBeVisible()
})

test('served Work · a fresh excerpt denial hides cached source material before rereads finish', async ({ page }) => {
  test.skip(!controlPath || !sessionPath, 'Requires the isolated API fixture repository control')
  await page.goto(thread)
  const answer = page.locator('.conv-msg.sophia').filter({ hasText: 'five days' })
  const opened = answer.getByRole('button', { name: /GitHub fixture/ })
  const row = page.locator('.conv-row').filter({ hasText: seed.title })
  await expect(opened).toBeVisible()
  await expect(row).toContainText('five days')
  await openGitHubSource(page, opened)
  const listPath = `/api/v1/projects/${seed.projectId}/conversations`
  const historyPath = `${listPath}/${seed.conversationId}/messages`
  const rereads = new Set<string>()
  const gate = Promise.withResolvers<void>()
  await page.route(
    (url) => url.pathname === historyPath || url.pathname === listPath,
    async (route) => {
      rereads.add(new URL(route.request().url()).pathname)
      await gate.promise
      await route.continue()
    },
  )
  await fixtureControl('repo', 'deny')
  try {
    const refused = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/source-excerpt'))
    await opened.click()
    const refusal = await refused
    expect(refusal.status()).toBe(422)
    expect(await refusal.json()).toMatchObject({ code: 'not_found' })
    const sheet = page.getByRole('dialog', { name: 'GitHub fixture source' })
    await expect(sheet.getByRole('alert')).toHaveText('This saved source can no longer be read.')
    await expect(sheet.getByLabel('Source excerpt')).toHaveCount(0)
    await expect(page.getByRole('list', { name: 'Sources for this answer' })).toHaveCount(0)
    await expect(answer).toHaveCount(0)
    await expect(row).not.toContainText('five days')
    await expect.poll(() => [...rereads].toSorted()).toEqual([historyPath, listPath].toSorted())
    const refreshed = page.waitForResponse((response) => new URL(response.url()).pathname === historyPath)
    gate.resolve()
    const history = await refreshed
    expect(history.status()).toBe(200)
    expect(await history.text()).not.toContain('five days')
    await sheet.getByRole('button', { name: 'Close' }).click()
    await expect(page.getByRole('heading', { name: seed.title })).toBeFocused()
    await page.reload()
    await expect(page.getByText('Discuss how the selected report was rendered.', { exact: true })).toBeVisible()
    await expect(page.getByRole('list', { name: 'Sources for this answer' })).toHaveCount(0)
    await expect(answer).toHaveCount(0)
  } finally {
    gate.resolve()
    await fixtureControl('repo', 'allow')
  }
})
