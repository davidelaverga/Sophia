// What Sophia is asked to do on Home (docs/plans/talk-on-home.md): a task is marked as done by its own ring, and can be undone for as long as nobody was told;
// and a project is opened by its own line, where she goes with one, heard by nobody else, and says so before. Simulated.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { home, listed, ON, signedIn } from './support.ts'
import { MORNING } from './self-support.ts'

test.use(MORNING)

test.setTimeout(90_000)
const TASK = 'Send Ana the two contracts'
async function open(context: BrowserContext, more: string, size = { width: 1280, height: 800 }) {
  const page = await signedIn(context, ON)
  await page.setViewportSize(size)
  await page.goto(`${ON}/?work=lost&demo=1&people=6&clean=1&scene=1&fx=map,map=many,map=at-11,knows,${more}`)
  await expect(home(page).locator('.hb-lead h2')).toBeVisible({ timeout: 20_000 })
  await expect(row(page)).toBeVisible({ timeout: 20_000 })
  return page
}
const talk = (page: Page) => page.getByRole('region', { name: 'Talking with Sophia' })
const says = (page: Page) => talk(page).getByRole('status')
const row = (page: Page) => home(page).getByRole('listitem').filter({ hasText: TASK })
const ring = (page: Page) => row(page).getByRole('button', { name: `Mark “${TASK}” as done` })
const undo = (page: Page) => row(page).getByRole('button', { name: 'Undo' })
const front = (page: Page, piece: string) => home(page).locator(`[data-front="${piece}"]`)
const field = (page: Page) => page.getByRole('textbox', { name: 'Message Sophia' })
async function asks(page: Page, words: string) {
  if (await field(page).isVisible()) await field(page).fill(words)
  else await page.keyboard.type(words)
  await page.keyboard.press('Enter')
}
/** What the service was told of it. */
const told = async (page: Page) =>
  (await listed(page)).requests.filter(({ method, url }) => method === 'POST' && url.endsWith('/done')).length
const MARK = 'Mark the two contracts as done'

test('a task is marked by its own ring, undone as one asks, and nobody was told', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await asks(page, MARK)
  await expect(front(page, 'today')).toBeVisible({ timeout: 15_000 })
  await expect(row(page)).toHaveAttribute('data-spoken', '', { timeout: 15_000 })
  await expect(ring(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(undo(page)).toBeVisible()
  await expect(page.getByText('You can still undo it', { exact: false })).toBeVisible()
  await asks(page, 'Undo that, please')
  await expect(ring(page)).toHaveAttribute('aria-pressed', 'false', { timeout: 15_000 })
  await expect(says(page)).toContainText('is here', { timeout: 15_000 })
  expect(await told(page)).toBe(0)
})

test('something else comes first, or the talk is over: it can still be undone, and is told only once', async ({
  context,
}) => {
  const page = await open(context, 'self=tonight')
  await asks(page, MARK)
  await expect(undo(page)).toBeVisible({ timeout: 15_000 })
  await asks(page, 'Read me my notes')
  await expect(front(page, 'notes')).toBeVisible({ timeout: 15_000 })
  await expect(undo(page)).toBeVisible()
  expect(await told(page)).toBe(0)
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(home(page).locator('[data-front]')).toHaveCount(0)
  await expect.poll(() => told(page), { timeout: 20_000 }).toBe(1)
  await expect(row(page)).toContainText('Everyone in the project sees it.')
})

test('once everyone was told she says that it can’t be undone, and it isn’t', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await asks(page, MARK)
  await expect(row(page)).toContainText('Everyone in the project sees it.', { timeout: 30_000 })
  await asks(page, 'Undo that')
  await expect(page.getByText('too late to undo it', { exact: false })).toBeVisible({ timeout: 15_000 })
  await expect(ring(page)).toHaveAttribute('aria-pressed', 'true')
})

for (const [how, words] of [
  ['refuse', 'couldn’t save it'],
  ['blind', 'couldn’t confirm it was saved'],
] as const)
  test(`she had said it was marked, and it wasn’t got (${how}): she says so`, async ({ context }) => {
    const page = await open(context, `self=tonight,done=${how}`)
    await asks(page, MARK)
    await expect(says(page)).toContainText(words, { timeout: 30_000 })
    await expect(row(page).getByRole('button', { name: 'Try again' })).toBeVisible()
  })

test('one that nobody can mark here isn’t marked: she asks whether to open it where it is', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await asks(page, 'Mark five customers as done')
  await expect(page.getByText('can’t mark that one from here', { exact: false })).toBeVisible({ timeout: 15_000 })
  // What she asks is there for as long as she waits for it.
  await expect(says(page)).toContainText('waits for your answer', { timeout: 15_000 })
  await expect(page.getByText('Shall I open it where it is?', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Not now' }).click()
  await expect(says(page)).toContainText('is here')
  await expect(home(page)).toBeVisible()
  await asks(page, 'Mark five customers as done')
  await page.getByRole('button', { name: 'Open it', exact: true }).click({ timeout: 20_000 })
  await expect(talk(page)).toHaveCount(0, { timeout: 15_000 })
  await expect(home(page)).toHaveCount(0)
})

test('a project is opened by its own line', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await asks(page, 'Open the spring launch')
  await expect(front(page, 'projects').locator('[data-spoken]')).toContainText('Spring launch', { timeout: 15_000 })
  await expect(home(page)).toHaveCount(0, { timeout: 20_000 })
  await expect(talk(page)).toHaveCount(0)
})

test('none was named: she asks which, where they are, and one is said there', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await asks(page, 'Open a project')
  await expect(says(page)).toContainText('waits for your answer', { timeout: 15_000 })
  await expect(talk(page).getByText('Which one?')).toBeVisible()
  await expect(front(page, 'projects')).toBeVisible()
  // They are there already, and aren't shown twice.
  await expect(talk(page).getByRole('button', { name: 'Spring launch' })).toHaveCount(0)
  await asks(page, 'Spring launch')
  await expect(front(page, 'projects').locator('[data-spoken]')).toContainText('Spring launch', { timeout: 15_000 })
  await expect(home(page)).toHaveCount(0, { timeout: 20_000 })
})

test('answered before she has finished asking which, it is an answer too', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await asks(page, 'Open a project')
  await expect(front(page, 'projects')).toBeVisible({ timeout: 15_000 })
  await field(page).fill('Spring launch')
  await page.waitForFunction(() => document.querySelector('.ht-says')?.textContent.includes('is answering'))
  await page.keyboard.press('Enter')
  await expect(front(page, 'projects').locator('[data-spoken]')).toContainText('Spring launch', { timeout: 15_000 })
  await expect(home(page)).toHaveCount(0, { timeout: 20_000 })
})

for (const size of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
])
  test(`aloud: marked, undone, and a project opened, where she goes along, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, 'self=do', size)
    await page.getByRole('button', { name: 'Talk or write to Sophia' }).click()
    await page.getByRole('button', { name: 'Talk', exact: true }).click()
    await expect(ring(page)).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 })
    await expect(ring(page)).toHaveAttribute('aria-pressed', 'false', { timeout: 20_000 })
    // It is said before it happens.
    await expect(talk(page).getByText('only you will hear me', { exact: false })).toBeVisible({ timeout: 25_000 })
    await expect(home(page)).toBeVisible()
    // And from then on nothing on Home says that she listens, for as long as it is there.
    const said = await page.evaluate(async () => {
      const all = new Set<string>()
      for (let is = document.querySelector('.ht-says'); is; is = document.querySelector('.ht-says')) {
        all.add(is.textContent)
        await new Promise((done) => requestAnimationFrame(done))
      }
      return [...all].join(' ')
    })
    expect(said).not.toContain('is listening')
    await expect(home(page)).toHaveCount(0, { timeout: 20_000 })
    const along = page.getByRole('complementary', { name: 'Sophia, to you' })
    await expect(along).toContainText('This is only for you.', { timeout: 15_000 })
    await expect(along.getByRole('button', { name: 'Hang up' })).toBeVisible()
  })
