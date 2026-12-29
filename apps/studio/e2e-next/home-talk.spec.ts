// Talking with Sophia from Home (docs/plans/talk-on-home.md): it is at the foot of the page, the day stays where it can be pressed, and it goes on from one
// place to the other. What she speaks of is in home-asked.spec.ts. And what she makes while one is on Home is seen to be ready. Simulated.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { home, ON, signedIn } from './support.ts'
import { MORNING, SIZES } from './self-support.ts'

test.use(MORNING)

test.setTimeout(90_000)
const at = (more: string, hour = 11) =>
  `${ON}/?work=lost&demo=1&people=6&clean=1&scene=1&fx=map,map=many,map=at-${String(hour)},${more}`
async function open(context: BrowserContext, more = 'self=tonight', size = { width: 1280, height: 800 }) {
  const page = await signedIn(context, ON)
  await page.setViewportSize(size)
  await page.goto(at(more))
  await expect(home(page).locator('.hb-lead h2')).toBeVisible({ timeout: 20_000 })
  return page
}
const talk = (page: Page) => page.getByRole('region', { name: 'Talking with Sophia' })
const says = (page: Page) => talk(page).getByRole('status')
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click({ timeout: 30_000 })
const field = (page: Page) => page.getByRole('textbox', { name: 'Message Sophia' })
/** She is called to: she comes with where one writes, or talks. */
const calls = (page: Page) => page.getByRole('button', { name: /^(?:Talk or w|W)rite to Sophia$/ }).click()
async function talks(page: Page) {
  await calls(page)
  await press(page, 'Talk')
}
async function send(page: Page, words: string) {
  if (!(await field(page).isVisible())) await calls(page)
  await field(page).fill(words)
  await page.keyboard.press('Enter')
}
const tale = (page: Page, name: string) =>
  page.evaluate((is) => {
    ;[...document.querySelectorAll<HTMLElement>('.tale button')].find((one) => one.textContent === is)?.click()
  }, name)
/** Her, wherever she is drawn. */
const hers = (page: Page) =>
  page.evaluate(
    () =>
      [...document.querySelectorAll('.ht-her canvas, .hb-her, canvas.self-orb')].filter((el) =>
        el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
      ).length,
  )
/** Nothing of the talk is out of the window. */
const amiss = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.ht-says, .ht-said, .ht-acts button, .ht-row button')]
      .filter((el) => {
        const { left, right, bottom } = el.getBoundingClientRect()
        return left < 0 || right > innerWidth || bottom > innerHeight
      })
      .map((el) => el.className || el.textContent),
  )

for (const size of SIZES)
  test(`she is talked with from Home, over none of it, at ${String(size.width)}`, async ({ context }) => {
    const page = await open(context, 'self=tonight', size)
    const first = await home(page).locator('.hb-lead h2').textContent()
    await talks(page)
    await expect(says(page)).toContainText('is listening')
    expect(await hers(page)).toBe(1)
    // What came first does still, and with it less that waits.
    await expect(home(page).locator('.hb-lead h2')).toHaveText(first ?? '')
    await expect(home(page).locator('.hb-line')).toHaveCount(2)
    await expect(says(page)).toContainText('is speaking', { timeout: 20_000 })
    // In the hand one line at a time: what one said gives way to what she answers.
    const yours = talk(page).getByText('I want to write to my sister', { exact: false })
    await expect(yours).toBeVisible({ visible: size.width > 600 })
    await expect(talk(page).locator('.ht-said[data-who="sophia"]')).toBeVisible()
    expect(await amiss(page)).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await press(page, 'Hang up')
    await expect(talk(page)).toHaveCount(0, { timeout: 8000 })
    await expect(home(page).locator('.hb-lead h2')).toHaveText(first ?? '')
    await expect(home(page).locator('.hb-space')).toContainText('I want to write to my sister')
    expect(await hers(page)).toBe(1)
  })

test('nothing waits on Home to be written in: she comes with it as she is pressed, and it goes with her', async ({
  context,
}) => {
  const page = await open(context)
  await expect(field(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Talk', exact: true })).toHaveCount(0)
  // Until it is known, how she is called to is said by her.
  await expect(home(page).getByText('Press me, or just type')).toBeVisible()
  await calls(page)
  await expect(says(page)).toContainText('is here')
  await expect(field(page)).toBeFocused()
  // She doesn't listen until she is asked to.
  await expect(page.getByRole('button', { name: 'Hang up' })).toHaveCount(0)
  // With nothing said, a press anywhere else is all it takes; and by then it is known.
  await page.mouse.click(1150, 640)
  await expect(talk(page)).toHaveCount(0)
  await expect(field(page)).toHaveCount(0)
  await expect(home(page).getByText('Press me, or just type')).toHaveCount(0)
})

test('one only begins to write: she comes, and not a letter of it is lost', async ({ context }) => {
  const page = await open(context)
  await page.keyboard.type('Paint the sea', { delay: 15 })
  await expect(field(page)).toHaveValue('Paint the sea')
  await expect(field(page)).toBeFocused()
  // Put away with something written, it is kept, and said.
  await press(page, 'Close')
  await expect(field(page)).toHaveCount(0)
  await expect(home(page).locator('.hb-space')).toContainText('Paint the sea')
  await calls(page)
  await expect(field(page)).toHaveValue('Paint the sea')
})

test('Esc goes in on her as she speaks, and else puts the talk away; and she hears no more', async ({ context }) => {
  const page = await open(context)
  await talks(page)
  await expect(says(page)).toContainText('is listening')
  await page.locator('.ht').focus()
  await page.keyboard.press('Escape')
  await expect(talk(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Hang up' })).toHaveCount(0)
})

test('the talk goes on where one goes: to one’s own space, and back Home', async ({ context }) => {
  const page = await open(context)
  await talks(page)
  await expect(says(page)).toContainText('is speaking', { timeout: 20_000 })
  await home(page).locator('.hb-space').click()
  await expect(page.locator('.self-foot')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Hang up' })).toBeVisible()
  await expect(page.locator('.self-said[data-now]').getByText('Nothing big', { exact: false })).toBeVisible({
    timeout: 20_000,
  })
  await page.locator('#root .bar-places').getByRole('button', { name: /^Home/ }).click()
  await expect(talk(page)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Hang up' })).toBeVisible()
  await expect(talk(page).getByText('too late to call', { exact: false })).toBeVisible({ timeout: 20_000 })
})

test('gone to a project, she hears no more', async ({ context }) => {
  const page = await open(context)
  await talks(page)
  await expect(says(page)).toContainText('is listening')
  await page.getByRole('button', { name: 'Projects', exact: true }).click()
  await expect(talk(page)).toHaveCount(0)
  await page.goBack()
  await expect(home(page).locator('.hb-lead')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Hang up' })).toHaveCount(0)
})

test('what is written to her is answered there; and not got, its words are back in the field, with one way on', async ({
  context,
}) => {
  const page = await open(context, 'self')
  await send(page, 'What should I do first today?')
  await expect(says(page)).toContainText('is thinking')
  await expect(talk(page).getByText('Tell me more', { exact: false })).toBeVisible({ timeout: 15_000 })
  await tale(page, 'Refuse what I send')
  await send(page, 'And after that?')
  await expect(says(page)).toContainText('didn’t get your message')
  await expect(talk(page).locator('.ht-said')).toHaveCount(0)
  await expect(field(page)).toHaveValue('And after that?')
  await tale(page, 'Refuse what I send')
  await press(page, 'Send it again')
  await expect(talk(page).locator('.ht-said[data-who="sophia"]')).toBeVisible({ timeout: 15_000 })
  await context.setOffline(true)
  await expect(says(page)).toContainText('You’re offline')
  await context.setOffline(false)
  await expect(says(page)).toContainText('is here')
  // It was read there: closed, it isn't told as news.
  await press(page, 'Close')
  await expect(home(page).locator('.hb-space')).toContainText('Your conversation with Sophia')
})

test('asked from Home for a picture, she paints it there, and it is in its place once the talk is closed', async ({
  context,
}) => {
  const page = await open(context)
  await send(page, 'Paint the sea')
  await expect(says(page)).toContainText('is painting', { timeout: 15_000 })
  // It is made as the first piece of the board, and what waits is under it.
  await expect(home(page).locator('[data-front="space"] .ht-made canvas')).toBeVisible()
  await expect(home(page).locator('.hb-lead')).toHaveCount(0)
  await expect(home(page).locator('.ht-made')).toHaveAttribute('inert')
  await expect(talk(page).getByText('You can move the sun', { exact: false })).toBeVisible({ timeout: 40_000 })
  // Done, it stays there, and it is used there.
  await expect(home(page).locator('.ht-made:not([inert]) canvas')).toBeVisible()
  await press(page, 'Close')
  await expect(home(page).locator('.hb-space .hb-made canvas')).toBeVisible()
  // And it is a thing of theirs, in their own space.
  await home(page).locator('.hb-space').click()
  await expect(page.locator('.self-thing[data-id="sea"]')).toBeVisible({ timeout: 15_000 })
})

for (const size of SIZES)
  test(`left to finish it, she is seen on Home to be at it, and that it is ready, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, 'self=tonight', size)
    await page.goto(at('self=tonight').replace(`${ON}/`, `${ON}/personal`))
    await expect(page.locator('.self-said[data-now]').last()).toBeVisible({ timeout: 20_000 })
    await tale(page, 'Break it halfway')
    await tale(page, 'Break it again')
    await field(page).fill('Paint the sea')
    await page.keyboard.press('Enter')
    await press(page, 'Go on from there')
    await press(page, 'Finish it later')
    await page.locator('#root .bar-places').getByRole('button', { name: /^Home/ }).click()
    const piece = home(page).locator('.hb-space')
    await expect(piece).toHaveAttribute('data-made', 'making')
    // As low as that it is behind the field, or further down.
    const top = (await piece.boundingBox())?.y ?? Infinity
    const seen = top < size.height * 0.86
    const where = () =>
      page.evaluate(() => {
        const [her, one] = ['.hb-her', '.hb-space'].map((name) => document.querySelector(name)?.getBoundingClientRect())
        return her && one ? Math.hypot(her.x - one.x, her.y - one.y) : Infinity
      })
    // She is at what she does, where that is seen.
    if (seen) await expect.poll(where).toBeLessThan(60)
    await expect(piece).toHaveAttribute('data-made', 'ready', { timeout: 20_000 })
    await expect(piece.locator('.hb-made canvas')).toBeAttached()
    if (seen) await expect(piece.locator('.hb-made canvas')).toBeInViewport()
    else await expect(page.locator('.ht-peek')).toContainText('It’s ready')
    // And then she goes back to what comes first.
    await expect.poll(where, { timeout: 9000 }).toBeGreaterThan(120)
    expect(await hers(page)).toBe(1)
  })

test('left as she paints, it is whole on Home once it is ready, and she asks nothing of whoever isn’t with her', async ({
  context,
}) => {
  const page = await open(context)
  await page.goto(at('self=tonight').replace(`${ON}/`, `${ON}/personal`))
  await expect(page.locator('.self-said[data-now]').last()).toBeVisible({ timeout: 20_000 })
  await field(page).fill('Paint the sea')
  await page.keyboard.press('Enter')
  await expect(page.locator('.self-her:not([inert])')).toContainText('is painting', { timeout: 15_000 })
  await page.locator('#root .bar-places').getByRole('button', { name: /^Home/ }).click()
  const made = home(page).locator('.hb-space .hb-made canvas')
  await expect(made).toBeVisible({ timeout: 20_000 })
  // Down to its foot: what isn't painted yet is as white as its paper.
  const foot = await made.evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')?.getImageData(canvas.width / 2, canvas.height * 0.97, 1, 1) ?? { data: [] }
    return [...data]
  })
  expect(foot[3]).toBe(255)
  expect(Math.min(...foot.slice(0, 3))).toBeLessThan(225)
  await page.waitForTimeout(8000)
  await calls(page)
  await expect(says(page)).toContainText('is here')
})
