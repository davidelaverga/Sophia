// A browser in the person's own space, which Sophia uses as they do (docs/plans/she-goes-out.md): she opens pages and reads them where one sees it, the pages stand
// side by side, whoever touches the page has it, and what books is never pressed by her. All of this web is made up (fixtures/web/).
import { expect, test, type Page } from '@playwright/test'
import { her, now, open, press, send, SIZES } from './self-support.ts'

test.setTimeout(120_000)
const LONG = { timeout: 60_000 }
const LOOKS = 'Find me somewhere quiet to stay near Inés'
const browser = (page: Page) => page.locator('.self-browser[data-open]')
const address = (page: Page) => browser(page).getByRole('textbox', { name: 'Address' })
const pane = (page: Page, name: string) => browser(page).locator(`.self-pane[data-on][aria-label="${name}"]`)
const tab = (page: Page, name: string) => browser(page).getByRole('button', { name: new RegExp(`^${name}`, 'u') })
const beside = (page: Page) => browser(page).locator('.self-pane[data-on]')
const compared = (page: Page) => expect(now(page).last()).toContainText('I’d take the Mill House', LONG)

test('she looks where one sees it: three pages are opened, each says what she learned, and they stand side by side', async ({
  context,
}) => {
  const page = await open(context, 'self=table')
  const had = await page.locator('.self-thing').count()
  await send(page, LOOKS)
  await expect(address(page)).toHaveValue('staynear.example', LONG)
  await expect(pane(page, 'StayNear').getByText('Only what’s needed')).toBeVisible()
  await compared(page)
  await expect(beside(page)).toHaveCount(3)
  await expect(tab(page, 'Hotel Vega')).toContainText('Trains until one')
  // It is lit on the page where she read it.
  await expect(pane(page, 'The Mill House').locator('mark[data-lit]')).toHaveText('All you hear at night is the river.')
  // Nothing was made of it: there is the browser, and what there was.
  await expect(page.locator('.self-thing')).toHaveCount(had + 1)
})

test('what books is the person’s to press: she fills it in, and waits', async ({ context }) => {
  const page = await open(context, 'self=table')
  await send(page, LOOKS)
  await compared(page)
  await press(page, 'Book the Mill House')
  await expect(her(page)).toContainText('The last press is yours', LONG)
  const mill = pane(page, 'The Mill House')
  await expect(mill.locator('[name="from"]')).toHaveValue('Friday 15')
  await expect(mill.getByText('Your number is')).toHaveCount(0)
  await mill.getByRole('button', { name: 'Book it' }).click()
  await expect(mill.getByText('Your number is MH-2817')).toBeVisible()
  await expect(tab(page, 'The Mill House')).toContainText('Booked')
})

test('whoever touches the page has it, and she goes on once it is given back', async ({ context }) => {
  const page = await open(context, 'self=table')
  await send(page, LOOKS)
  await expect(her(page)).toContainText('is opening the ones that are near', LONG)
  await pane(page, 'StayNear').hover()
  await page.mouse.wheel(0, 120)
  await expect(her(page)).toContainText('You have the page')
  await press(page, 'Go on')
  await compared(page)
})

test('more is asked for as she is at it: the page that has none of it is closed', async ({ context }) => {
  const page = await open(context, 'self=table')
  await send(page, LOOKS)
  await expect(tab(page, 'Hotel Vega')).toBeVisible(LONG)
  await send(page, 'And with breakfast')
  await compared(page)
  await expect(now(page).last()).toContainText('breakfast is in the price')
  await expect(beside(page)).toHaveCount(2)
  await expect(tab(page, 'Casa Alta')).toHaveCount(0)
})

test('a page may want a person: she says so, and goes on once one was there', async ({ context }) => {
  const page = await open(context, 'self=table')
  await page.evaluate(() => {
    ;[...document.querySelectorAll<HTMLElement>('.tale button')]
      .find((one) => one.textContent === 'A page wants a person')
      ?.click()
  })
  await send(page, LOOKS)
  await expect(her(page)).toContainText('This page wants a person', LONG)
  await pane(page, 'Hotel Vega').getByRole('button', { name: 'I’m a person' }).click()
  await compared(page)
})

for (const size of [SIZES[0], SIZES[3]])
  test(`it is the person’s to use too, at ${String(size.width)}`, async ({ context }) => {
    const page = await open(context, 'self=table', size)
    await press(page, 'Open the browser')
    await expect(address(page)).toHaveValue('staynear.example')
    // It has the room there is, and nothing of it is out of the window.
    const at = await browser(page).boundingBox()
    expect(at?.x ?? -1).toBeGreaterThanOrEqual(0)
    expect((at?.x ?? 0) + (at?.width ?? 0)).toBeLessThanOrEqual(size.width)
    await pane(page, 'StayNear').getByRole('link', { name: 'Casa Alta' }).last().click()
    await expect(pane(page, 'Casa Alta')).toBeVisible()
    await press(page, 'The page before')
    await expect(address(page)).toHaveValue('staynear.example')
    await address(page).fill('the-mill-house.example')
    await address(page).press('Enter')
    await expect(pane(page, 'The Mill House').getByRole('heading', { level: 1 })).toBeVisible()
    await address(page).fill('nowhere.example')
    await address(page).press('Enter')
    await expect(pane(page, 'No page')).toContainText('There is no page here')
    await press(page, 'Close the browser')
    await expect(browser(page)).toHaveCount(0)
    // It is where it was left.
    await press(page, 'Open the browser')
    await expect(address(page)).toHaveValue('nowhere.example')
  })
