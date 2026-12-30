// Wherever one is, where one can go is in the same place, and what there is here is at its left (docs/plans/navigation.md). Simulated: every account and
// word is made up.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { ON, PROJECT, signedIn } from './support.ts'

const at = (path: string) => `${ON}${path}?work=lost&demo=1&clean=1&scene=1&fx=map,map=many,map=here,self,self=table`
const IN = `/p/${PROJECT}`

async function opened(context: BrowserContext, path: string): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.goto(at(path))
  await expect(app(page).locator('.bar-places')).toBeAttached({ timeout: 15_000 })
  if (path.startsWith('/p/') || path.startsWith('/work/'))
    await expect(app(page).locator('.map-as')).toBeVisible({ timeout: 15_000 })
  return page
}
/** What is there: a page that goes is seen for a moment more, out of it, and is nobody's to press. */
const app = (page: Page) => page.locator('#root')
const pathOf = (page: Page) => new URL(page.url()).pathname
const places = (page: Page) => app(page).getByRole('navigation', { name: 'Places' })
const place = (page: Page, name: string) => places(page).getByText(name, { exact: true })
const pick = (page: Page) => app(page).locator('.bar-pick > button')
const sections = (page: Page) => app(page).getByRole('navigation', { name: 'All projects' })

test('her mark, the three places and the account are where they were on every page', async ({ context }) => {
  const page = await opened(context, '/')
  const where = async () => {
    const boxes = await Promise.all(
      ['.topbar .mark .umbral, .vp-brand .umbral', '.bar-places', '.account-btn'].map((s) =>
        app(page).locator(s).filter({ visible: true }).first().boundingBox({ timeout: 10_000 }),
      ),
    )
    return boxes.map((b) => Math.round(b?.x ?? -1))
  }
  // The page may still be coming: none of the three is missing before it is looked at.
  await expect.poll(where).not.toContain(-1)
  const home = await where()
  for (const path of ['/personal', '/work', '/work/tasks', `${IN}/work`, `${IN}/studio`]) {
    await page.goto(at(path))
    await expect(places(page)).toBeVisible()
    // A room that is drawn without a graphics card takes its time to come.
    await expect.poll(where, { message: path, timeout: 20_000 }).toEqual(home)
  }
})

test('from inside a project one goes to one’s own space, and home', async ({ context }) => {
  const page = await opened(context, `${IN}/goals`)
  await place(page, 'Personal').click()
  await expect.poll(() => pathOf(page)).toBe('/personal')
  // One’s own space has no team’s sections.
  await expect(page.locator('.view-nav')).toHaveCount(0)
  await place(page, 'Home').click()
  await expect.poll(() => pathOf(page)).toBe('/')
})

test('all of the projects have their tasks, their knowledge and their updates together', async ({ context }) => {
  const page = await opened(context, '/work')
  await sections(page).getByRole('link', { name: 'Knowledge' }).click()
  await expect.poll(() => pathOf(page)).toBe('/work/knowledge')
  const book = app(page).locator('.piece', { hasText: 'What five customers took from it' })
  await expect(book).toContainText('Spring launch')
  await expect(app(page).locator('.piece', { hasText: 'What changes by country' })).toContainText('Onboarding pilot')
  // Pressed, it is on the shelves of its own; and one comes back to where it was.
  await book.click()
  await expect.poll(() => pathOf(page)).toMatch(/^\/p\/.+\/knowledge$/u)
  await expect(pick(page)).toHaveText('Spring launch')
  await page.goBack()
  await expect.poll(() => pathOf(page)).toBe('/work/knowledge')
  // To the list of them, by where one is.
  await place(page, 'Projects').click()
  await expect.poll(() => pathOf(page)).toBe('/work')
})

test('from one project to another at the same section, and to all of them, without going out', async ({ context }) => {
  const page = await opened(context, `${IN}/work`)
  await pick(page).click()
  await page.getByRole('menuitemradio', { name: 'Spring launch' }).click()
  await expect.poll(() => pathOf(page)).toMatch(/d1\/work$/u)
  await pick(page).click()
  await page.getByRole('menuitemradio', { name: 'All projects' }).click()
  await expect.poll(() => pathOf(page)).toBe('/work/tasks')
  // Whoever has the keyboard is still at it.
  await expect(pick(page)).toBeFocused()
})

test('what waits on one in all of them is what the bar says', async ({ context }) => {
  const page = await opened(context, '/work/tasks')
  const link = sections(page).getByRole('link', {
    name: /^Tasks, \d+ things? waits? on you|^Tasks, \d+ waiting on you/u,
  })
  await expect(link).toBeVisible()
  const said = Number(/\d+/u.exec((await link.getAttribute('aria-label')) ?? '')?.[0])
  await expect(page.locator('.land-name', { hasText: 'Waits on you' })).toContainText(String(said))
})

test('Escape puts away the group that is open, and leaves one where one is', async ({ context }) => {
  const page = await opened(context, '/work/tasks')
  await page
    .locator('.map .lands button', { hasText: /^\+\d+$/u })
    .first()
    .click()
  await expect.poll(() => new URL(page.url()).hash).not.toBe('')
  await page.keyboard.press('Escape')
  await expect.poll(() => new URL(page.url()).hash).toBe('')
  expect(pathOf(page)).toBe('/work/tasks')
})

for (const [where, path] of [
  ['Home', '/'],
  ['a project', `${IN}/goals`],
] as const)
  test(`the search has everything from ${where}`, async ({ context }) => {
    const page = await opened(context, path)
    const field = page.getByRole('combobox', { name: 'Command' })
    // A key pressed as the page is only just there is heard by nobody yet.
    const isOpen = () =>
      field.waitFor({ timeout: 900 }).then(
        () => true,
        () => false,
      )
    await expect
      .poll(async () => {
        await page.keyboard.press('Control+k')
        return isOpen()
      })
      .toBe(true)
    await field.fill('who wrote about')
    const row = page.getByRole('option', { name: /Who wrote about shared rooms/u })
    // All of the projects are read as one looks: it says so meanwhile.
    await expect(row).toContainText('Spring launch', { timeout: 15_000 })
    await field.fill('knowledge all')
    await expect(page.getByRole('option')).toHaveText([/Knowledge in all projects/u])
    await field.fill('personal')
    await expect(page.getByRole('option').first()).toContainText('Personal')
    await field.fill('who wrote about')
    await row.click()
    await expect.poll(() => pathOf(page)).toMatch(/d1\/knowledge$/u)
  })

test('on a phone the bar is one row on Home and in one’s own space, and in the projects the other places are in its menu', async ({
  context,
}) => {
  const page = await opened(context, '/')
  await page.setViewportSize({ width: 390, height: 844 })
  for (const path of ['/', '/personal']) {
    await page.goto(at(path))
    await expect(places(page)).toBeVisible()
    const [bar, account] = [await places(page).boundingBox(), await page.locator('.account-btn').boundingBox()]
    expect(
      Math.abs((bar?.y ?? 0) + (bar?.height ?? 0) / 2 - ((account?.y ?? 0) + (account?.height ?? 0) / 2)),
    ).toBeLessThan(3)
  }
  await page.goto(at(`${IN}/work`))
  await pick(page).click()
  await page.getByRole('menuitem', { name: 'Personal' }).click()
  await expect.poll(() => pathOf(page)).toBe('/personal')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThan(1)
})
