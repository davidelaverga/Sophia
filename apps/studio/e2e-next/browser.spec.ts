// The browser of the app (docs/plans/she-goes-out.md): kept in the bar of every page, used alone or with Sophia on the same pages. She opens them and reads them where one
// sees it, whoever touches a page has it, and what books is never pressed by her. All of this web is made up (fixtures/web/).
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { FX, open, press, send, SIZES } from './self-support.ts'
import { ON, signedIn } from './support.ts'

test.setTimeout(120_000)
const LONG = { timeout: 60_000 }
const LOOKS = 'Find me somewhere quiet to stay near Inés'
const browser = (page: Page) => page.locator('.br[data-is="open"]')
const address = (page: Page) => browser(page).locator('.br-chip[data-on] input')
const pane = (page: Page, name: string) => browser(page).locator(`.br-pane[data-on][aria-label="${name}"]`)
const seen = (page: Page) => browser(page).locator('.br-pane[data-on]')
const chip = (page: Page, id: string) => browser(page).locator(`.br-chip[data-page="${id}"]:not([data-gone])`)
const does = (page: Page) => browser(page).locator('.br-at')
const says = (page: Page) => browser(page).locator('.br-says')
const learned = (page: Page) => browser(page).locator('.br-learned')
const compared = (page: Page) => expect(says(page)).toContainText('I’d take the Mill House', LONG)

/** Home, with somebody who drives the browser. */
async function home(context: BrowserContext, size: (typeof SIZES)[number] = SIZES[0]): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.setViewportSize(size)
  await page.goto(`${ON}/home${FX},knows,figures,self,self=table`)
  await expect(page.locator('.br-kept')).toBeVisible({ timeout: 30_000 })
  return page
}
async function goes(page: Page, to: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Where to?' }).fill(to)
  await page.keyboard.press('Enter')
}
const whatFor = (page: Page) =>
  browser(page)
    .getByRole('button', { name: 'What can be done with this page' })
    .click({ position: { x: 16, y: 16 } })
/** Written to her beside the page. */
async function asks(page: Page, words: string): Promise<void> {
  await browser(page).getByRole('textbox', { name: 'Write to Sophia' }).fill(words)
  await page.keyboard.press('Enter')
}

test.describe('with Sophia', () => {
  test('she looks where one sees it: three pages are opened, each says what she learned, and they stand side by side', async ({
    context,
  }) => {
    const page = await open(context, 'self=table')
    const had = await page.locator('.self-thing').count()
    await send(page, LOOKS)
    await expect(address(page)).toHaveValue('staynear.example', LONG)
    await compared(page)
    await expect(seen(page)).toHaveCount(3)
    await expect(browser(page).locator('.br-tile', { hasText: 'Hotel Vega' })).toContainText('Trains until one')
    // It is lit on the page where she read it.
    await expect(pane(page, 'The Mill House').locator('mark[data-lit]')).toHaveText(
      'All you hear at night is the river.',
    )
    // Nothing was made of it: there is what there was.
    await expect(page.locator('.self-thing')).toHaveCount(had)
  })

  test('what books is the person’s to press: she fills it in, and waits', async ({ context }) => {
    const page = await open(context, 'self=table')
    await send(page, LOOKS)
    await compared(page)
    await browser(page).getByRole('button', { name: 'Book the Mill House' }).click()
    await expect(does(page)).toContainText('The last press is yours', LONG)
    const mill = pane(page, 'The Mill House')
    await expect(mill.locator('[name="from"]')).toHaveValue('Friday 15')
    await expect(mill.getByText('Your number is')).toHaveCount(0)
    await mill.getByRole('button', { name: 'Book it' }).click()
    await expect(mill.getByText('Your number is MH-2817')).toBeVisible()
    await expect(learned(page)).toContainText('Booked')
  })
})

test.describe('with Sophia, whoever has the page', () => {
  test('whoever touches the page has it, and she goes on once it is given back', async ({ context }) => {
    const page = await open(context, 'self=table')
    await send(page, LOOKS)
    await expect(does(page)).toContainText('is opening the ones that are near', LONG)
    await pane(page, 'StayNear').hover()
    await page.mouse.wheel(0, 120)
    await expect(does(page)).toContainText('You have the page')
    await browser(page).getByRole('button', { name: 'Go on' }).click()
    await compared(page)
  })

  test('more is asked for as she is at it: the page that has none of it is closed', async ({ context }) => {
    const page = await open(context, 'self=table')
    await send(page, LOOKS)
    await expect(chip(page, 'vega')).toHaveCount(1, LONG)
    await asks(page, 'And with breakfast')
    await compared(page)
    await expect(says(page)).toContainText('breakfast is in the price')
    await expect(seen(page)).toHaveCount(2)
    await expect(chip(page, 'alta')).toHaveCount(0)
  })

  test('a page may want a person: she says so, and goes on once one was there', async ({ context }) => {
    const page = await open(context, 'self=table')
    await page.evaluate(() => {
      ;[...document.querySelectorAll<HTMLElement>('.tale button')]
        .find((one) => one.textContent === 'A page wants a person')
        ?.click()
    })
    await send(page, LOOKS)
    await expect(does(page)).toContainText('This page wants a person', LONG)
    await pane(page, 'Hotel Vega').getByRole('button', { name: 'I’m a person' }).click()
    await compared(page)
  })

  test('it is put away while she is at it, and the bar says what she does on every page', async ({ context }) => {
    const page = await open(context, 'self=table')
    await send(page, LOOKS)
    await expect(chip(page, 'vega')).toHaveCount(1, LONG)
    await press(page, 'Close the browser')
    await expect(browser(page)).toHaveCount(0)
    await expect(page.locator('.br-kept')).toContainText('Sophia is')
    await page.getByRole('button', { name: 'Home', exact: true }).click()
    await expect(page.locator('.br-kept')).toContainText('Sophia is')
    await page.locator('.br-kept').click()
    await compared(page)
  })
})

for (const size of [SIZES[0], SIZES[3]])
  test(`by hand, from Home, at ${String(size.width)}`, async ({ context }) => {
    const page = await home(context, size)
    await press(page, 'Open the browser')
    // The pages one was at are there, and what is written leaves those that are meant.
    await expect(browser(page).locator('.br-past')).toHaveCount(4)
    await page.getByRole('textbox', { name: 'Where to?' }).fill('casa')
    await expect(browser(page).locator('.br-past:not([data-out])')).toHaveCount(1)
    await expect(browser(page).getByRole('button', { name: 'Let Sophia look' })).toBeVisible()
    await goes(page, 'staynear')
    await expect(address(page)).toHaveValue('staynear.example')
    // It grew from its picture to all there is, and nothing of it is out of the window.
    const wide = async () => Math.round((await pane(page, 'StayNear').boundingBox())?.width ?? 0)
    await expect.poll(wide).toBe(size.width - (size.width < 760 ? 12 : 24))
    await pane(page, 'StayNear').getByRole('link', { name: 'Casa Alta' }).last().click()
    await expect(pane(page, 'Casa Alta')).toBeVisible()
    await press(page, 'The page before')
    await expect(address(page)).toHaveValue('staynear.example')
    await address(page).fill('nowhere.example')
    await address(page).press('Enter')
    await expect(pane(page, 'No page')).toContainText('There is no page here')
    await press(page, 'Close the browser')
    await expect(browser(page)).toHaveCount(0)
    // What is put away is nobody's to go to, and it is where it was left.
    await expect(page.locator('.br-sheet')).toBeHidden()
    await page.locator('.br-kept').click()
    await expect(address(page)).toHaveValue('nowhere.example')
  })

test.describe('what any browser does', () => {
  test('something is found on the page, it is made larger, kept, and comes down as a PDF', async ({ context }) => {
    const page = await home(context)
    await press(page, 'Open the browser')
    await goes(page, 'staynear')
    await expect(address(page)).toHaveValue('staynear.example')
    await page.keyboard.press('Control+f')
    await page.getByRole('textbox', { name: 'Find on this page' }).fill('foot')
    await expect(browser(page).locator('.br-count')).toHaveText('1 of 7')
    await page.keyboard.press('Enter')
    await expect(browser(page).locator('.br-count')).toHaveText('2 of 7')
    await page.keyboard.press('Escape')
    await expect(browser(page).locator('.br-find')).toHaveCount(0)
    await page.keyboard.press('Control+=')
    await whatFor(page)
    await expect(browser(page).locator('.br-page')).toContainText('110 %')
    await browser(page).getByRole('button', { name: 'Keep', exact: true }).click()
    await expect(browser(page).getByRole('button', { name: 'Kept', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await browser(page).getByRole('button', { name: 'Save as PDF' }).click()
    await press(page, 'What came down')
    const file = browser(page).getByRole('button', { name: /^StayNear\.pdf/u })
    await expect(file).toContainText('0.4 MB')
    await file.click()
    await expect(address(page)).toHaveValue('StayNear.pdf')
    // What was kept comes first where one begins.
    await press(page, 'New page')
    await expect(browser(page).locator('.br-past').first()).toContainText('StayNear')
  })

  test('a page that asks for something waits for an answer, and one that isn’t there opens by itself', async ({
    context,
  }) => {
    const page = await home(context)
    await press(page, 'Open the browser')
    await goes(page, 'staynear')
    await pane(page, 'StayNear').getByRole('button', { name: 'Valdoro, near Mill Street' }).click()
    await expect(browser(page).getByRole('alertdialog')).toContainText(
      'staynear.example would like to know where you are',
    )
    await press(page, 'Not now')
    await expect(browser(page).getByRole('alertdialog')).toHaveCount(0)
    await expect(pane(page, 'StayNear').getByText('Near you')).toHaveCount(0)
    await context.setOffline(true)
    await press(page, 'Load it again')
    await expect(pane(page, 'StayNear').getByRole('alert')).toContainText('You’re offline')
    await context.setOffline(false)
    await expect(pane(page, 'StayNear').getByRole('alert')).toHaveCount(0)
  })
})

test('with many pages those that aren’t used sleep, one says which stay and why, and what was closed comes back', async ({
  context,
}) => {
  const page = await home(context)
  await press(page, 'Open the browser')
  await goes(page, 'staynear')
  for (const to of ['the-mill', 'casa-alta', 'grand', 'pine', 'river-rooms', 'the-old-dairy', 'eight', 'two-people']) {
    await press(page, 'New page')
    await goes(page, to)
    await expect(address(page)).not.toHaveValue('')
  }
  // With more than six awake, the ones that were seen the longest ago are asleep by themselves.
  await press(page, 'All pages')
  await expect(browser(page).locator('.br-sum')).toContainText('9 pages open, 3 asleep.')
  await expect(browser(page).locator('.br-all h2')).toHaveText(['Where to stay', 'The new flat'])
  // Something is written in one: it stays awake, and isn't closed.
  await browser(page).getByRole('button', { name: 'Casa Alta', exact: true }).last().click()
  await pane(page, 'Casa Alta').locator('[name="name"]').fill('Mara')
  await press(page, 'All pages')
  await browser(page).getByRole('button', { name: 'Two People and a Van', exact: true }).last().click()
  await press(page, 'With Sophia')
  await asks(page, 'Put the others to sleep')
  await expect(says(page)).toHaveText(/^Seven pages asleep\. I left Casa Alta awake: you’ve written in it\.\s*$/u)
  await asks(page, 'Take me back to the paints')
  await expect(says(page)).toContainText('It was asleep. Here it is.')
  await expect(pane(page, 'Eight Paints')).toBeVisible()
  await expect(pane(page, 'Eight Paints')).not.toHaveAttribute('data-asleep')
  await asks(page, 'Close everything except the van')
  await expect(says(page)).toContainText('Closed six pages. I left Casa Alta open')
  await expect(browser(page).locator('.br-chip:not([data-gone])')).toHaveCount(3)
  await browser(page).getByRole('button', { name: 'Bring them back' }).click()
  await expect(browser(page).locator('.br-chip:not([data-gone])')).toHaveCount(9)
})
