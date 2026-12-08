// M1-07: closing a report returns a keyboard reader to the Knowledge list, including after its exact version reloads.
import { expect, test, type Page } from '@playwright/test'
import { DEMO_TITLE } from '../fixtures/demo.ts'
import { REPORT, versionId } from '../fixtures/report-data.ts'

const knowledge = '/room.html?demo=1&place=knowledge'
const older = `${knowledge}&report=${REPORT}&version=${versionId(1)}`
const card = (page: Page) => page.getByRole('button', { name: DEMO_TITLE, exact: true })
const pane = (page: Page) => page.getByRole('complementary', { name: DEMO_TITLE })
const close = (page: Page) => pane(page).getByRole('button', { name: 'Close', exact: true })
const search = (page: Page) => page.getByRole('searchbox', { name: 'Search reports' })

async function openByKeyboard(page: Page) {
  await card(page).focus()
  await page.keyboard.press('Enter')
  await expect(pane(page).getByRole('heading', { name: DEMO_TITLE })).toBeFocused()
}

async function readOlderVersion(page: Page) {
  await pane(page)
    .getByRole('tab', { name: /^History/ })
    .focus()
  await page.keyboard.press('Enter')
  await pane(page)
    .locator('.report-version')
    .filter({ hasText: 'v1' })
    .getByRole('button', { name: 'Show this version' })
    .focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`version=${versionId(1)}`))
}

async function expectCardFocus(page: Page) {
  await expect(pane(page)).toHaveCount(0)
  await expect(card(page)).toBeFocused()
  await expect(card(page)).toBeInViewport()
  expect(await card(page).evaluate((title) => title.matches(':focus-visible'))).toBe(true)
  await page.keyboard.press('Tab')
  await expect(card(page).locator('..').getByRole('button', { name: 'History and changes' })).toBeFocused()
}

for (const viewport of ['desktop', '@phone']) {
  test(`Knowledge ${viewport} · in-place and reloaded older reports return keyboard focus to the matching card`, async ({
    page,
  }) => {
    await page.goto(knowledge)
    await openByKeyboard(page)
    await page.keyboard.press('Escape')
    await expectCardFocus(page)

    await openByKeyboard(page)
    await readOlderVersion(page)
    await page.reload()
    await expect(pane(page).locator('.report-meta')).toContainText('HTML · v1')
    await expect(card(page)).toBeAttached()
    await close(page).focus()
    await page.keyboard.press('Escape')
    await expectCardFocus(page)
  })
}

test('Knowledge · Close on a direct link hands focus to Search when the report is filtered out', async ({ page }) => {
  await page.goto(older)
  await expect(pane(page).locator('.report-meta')).toContainText('Markdown · v1')
  await search(page).fill('nothing matches this fixture')
  await expect(page.getByText('No reports match these filters.')).toBeVisible()
  await close(page).focus()
  await page.keyboard.press('Enter')
  await expect(pane(page)).toHaveCount(0)
  await expect(search(page)).toBeFocused()
})

test('Knowledge · page navigation keeps its focus when a directly linked report closes on Tasks', async ({ page }) => {
  await page.goto(older)
  await expect(pane(page)).toBeVisible()
  const tasks = page.getByRole('navigation', { name: 'Project views' }).getByRole('link', { name: 'Tasks' })
  await tasks.focus()
  await page.keyboard.press('Enter')
  await expect(tasks).toHaveAttribute('aria-current', 'page')
  await expect(search(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(pane(page)).toHaveCount(0)
  await expect(tasks).toBeFocused()
})

test('Knowledge · Escape from an enlarged deep link steps down before Close returns to the card', async ({ page }) => {
  await page.goto(`${older}&view=full`)
  await expect(pane(page)).toHaveAttribute('data-size', 'full')
  await close(page).focus()
  await page.keyboard.press('Escape')
  await expect(pane(page)).toHaveAttribute('data-size', 'side')
  await expect(pane(page).locator('.report-meta')).toContainText('Markdown · v1')
  await close(page).click()
  await expect(pane(page)).toHaveCount(0)
  await expect(card(page)).toBeFocused()
})

test('Knowledge · a refused report returns to Search and exposes no card title', async ({ page }) => {
  await page.goto(older)
  await expect(card(page)).toBeVisible()
  await expect(pane(page).locator('.report-meta')).toContainText('Markdown · v1')
  await page.evaluate(() => {
    window.fixture?.failVersions('not_found')
    window.dispatchEvent(new Event('visibilitychange'))
  })
  const withheld = page.getByRole('complementary', { name: 'Report', exact: true })
  await expect(withheld.getByText('This report isn’t available to you.')).toBeVisible()
  await expect(card(page)).toHaveCount(0)
  await withheld.getByRole('button', { name: 'Close', exact: true }).focus()
  await page.keyboard.press('Escape')
  await expect(withheld).toHaveCount(0)
  await expect(search(page)).toBeFocused()
  await expect(card(page)).toHaveCount(0)
})

test('Knowledge · closing from further down the shelf focuses its visible tab without scrolling', async ({ page }) => {
  await page.goto(older)
  await expect(pane(page).locator('.report-meta')).toContainText('Markdown · v1')
  await expect(card(page)).toBeInViewport()
  const scroll = () => page.evaluate(() => window.scrollY)
  await page.evaluate(() => window.scrollTo(0, 600))
  await expect.poll(scroll).toBeGreaterThan(0)
  await expect(card(page)).not.toBeInViewport()
  await expect(search(page)).not.toBeInViewport()
  const before = await scroll()
  await close(page).focus()
  await page.keyboard.press('Escape')
  await expect(pane(page)).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Knowledge', exact: true })).toBeFocused()
  expect(await scroll()).toBe(before)
})

test('Knowledge · a matching artifact ID from another project gives way to Search', async ({ page }) => {
  await page.goto(`${older}&reports=elsewhere&report-id-collision=1`)
  await expect(pane(page).locator('.report-meta')).toContainText('Markdown · v1')
  const projects = page.getByRole('group', { name: 'Project', exact: true })
  await projects.getByRole('button', { name: 'All projects', exact: true }).click()
  await projects.getByRole('button', { name: /Another project/ }).click()
  await expect(page.getByRole('button', { name: 'Rollout notes from another team' })).toBeVisible()
  await expect(card(page)).toHaveCount(0)
  await close(page).focus()
  await page.keyboard.press('Escape')
  await expect(pane(page)).toHaveCount(0)
  await expect(search(page)).toBeFocused()
})
