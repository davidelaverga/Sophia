// The pilot's look for today's room (VP-07, the Violet field), in the signed-in app on its fixture page. Simulated.
import { expect, test, type Page } from '@playwright/test'
import { OFF, ON, PROJECT, home, signedIn } from './support.ts'

const root = (page: Page) => page.locator('html')
const join = (page: Page) => page.getByRole('button', { name: 'Join the room' }).first()
const keeps = (page: Page, theme: string) => page.evaluate((t) => localStorage.setItem('sophia.theme', t), theme)
const INK = 'rgb(29, 27, 34)'
const FIELD = 'rgb(243, 240, 249)'

test.describe('the room in the pilot’s light', () => {
  test('a person who keeps the dark room sees the field in a project, and their dark Studio is back on leaving', async ({
    context,
  }) => {
    const page = await signedIn(context, ON)
    await keeps(page, 'dark')
    await page.goto(`${ON}/p/${PROJECT}/studio?work=lost&fx=`)
    await expect(join(page)).toBeVisible()
    await expect(root(page)).toHaveAttribute('data-next-room', '')
    await expect(root(page)).toHaveAttribute('data-theme', 'light')
    await expect(page.locator('body')).toHaveCSS('background-color', FIELD)
    // The primary press is ink, as on Home; the bar it sits in is a pill.
    await expect(join(page)).toHaveCSS('background-color', INK)
    await expect(page.locator('.dock')).toHaveCSS('border-radius', '999px')
    // The choice they keep is not written over.
    expect(await page.evaluate(() => localStorage.getItem('sophia.theme'))).toBe('dark')

    await page.getByRole('button', { name: 'Home', exact: true }).click()
    await expect(home(page)).toBeVisible()
    await expect(root(page)).not.toHaveAttribute('data-next-room')
    await expect(root(page)).not.toHaveAttribute('data-theme')
  })

  test('an appearance chosen while in the room is kept, and the room stays in the field', async ({ context }) => {
    const page = await signedIn(context, ON)
    await keeps(page, 'light')
    await page.goto(`${ON}/p/${PROJECT}/studio?work=lost&fx=`)
    await expect(root(page)).toHaveAttribute('data-next-room', '')
    // What another tab's choice does to this one (app/theme.ts): the kept appearance is put on the root again.
    await page.evaluate(() => {
      localStorage.setItem('sophia.theme', 'dark')
      window.dispatchEvent(new StorageEvent('storage', { key: 'sophia.theme' }))
    })
    await expect(root(page)).toHaveAttribute('data-theme', 'light')
    await expect(join(page)).toHaveCSS('background-color', INK)
    await page.getByRole('button', { name: 'Home', exact: true }).click()
    await expect(home(page)).toBeVisible()
    await expect(root(page)).not.toHaveAttribute('data-theme')
  })

  test('with the pilot off, the room is today’s: no mark, the kept appearance, the violet press', async ({
    context,
  }) => {
    for (const [app, prefer] of [
      [OFF, true],
      [ON, false],
    ] as const) {
      const page = await signedIn(context, app, undefined, prefer)
      await keeps(page, 'light')
      await page.goto(`${app}/p/${PROJECT}/studio?work=lost&fx=`)
      await expect(join(page)).toBeVisible()
      await expect(root(page)).not.toHaveAttribute('data-next-room')
      await expect(join(page)).toHaveCSS('background-color', 'rgb(85, 70, 184)')
      await page.close()
    }
  })
})

test('another view of the project keeps its bar: only the room lets the field through it', async ({ context }) => {
  const page = await signedIn(context, ON)
  await page.goto(`${ON}/p/${PROJECT}/studio?work=lost&fx=`)
  await expect(join(page)).toBeVisible()
  const bar = page.locator('header.topbar')
  await expect(bar).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await join(page).hover()
  await expect(join(page)).not.toHaveCSS('background-color', INK)
  await page.getByRole('link', { name: 'Tasks', exact: true }).click()
  await expect(page.locator('.shell')).not.toHaveAttribute('data-view', 'studio')
  await expect(bar).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(root(page)).toHaveAttribute('data-next-room', '')
})
