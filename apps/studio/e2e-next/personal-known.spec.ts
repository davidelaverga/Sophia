// One always knows how it goes with what one says to Sophia (docs/plans/personal-face-to-face.md, «What can happen»): each way it can fail,
// provoked, and what is said, what is kept and what can be done. The server is simulated (fixtures/next-self.ts).
import { expect, test, type Page } from '@playwright/test'
import { FX, her, now, open, press, send, SIZES, still } from './self-support.ts'
import { ON, signedIn } from './support.ts'

const SAID = 'I should call Davide before the launch'
const field = (page: Page) => page.getByRole('textbox', { name: 'Message Sophia' })
/** One of the simulated server's buttons. */
const server = async (page: Page, name: string) => {
  const box = page.locator('.tale')
  if (!(await box.evaluate((el) => el.hasAttribute('open')))) await box.locator('summary').click()
  await box.getByRole('button', { name, exact: true }).click()
  await box.locator('summary').click()
}
/** How large she is seen: out of reach she is far. */
const large = (page: Page) =>
  page.locator('.self-orb').evaluate((el) => Math.round(new DOMMatrix(getComputedStyle(el).transform).a * 96))
const isFar = (page: Page) => expect.poll(() => large(page), { timeout: 8000 }).toBeLessThan(56)
const isNear = (page: Page) => expect.poll(() => large(page), { timeout: 8000 }).toBeGreaterThan(60)
/** How far over the field what one said is: by her, half the way, or nowhere but in the field. */
const over = async (page: Page) => {
  const [said, bar] = [await now(page).last().boundingBox(), await page.locator('.message-bar').boundingBox()]
  return said && bar ? bar.y - said.y : 0
}
/** What it says when asked why. */
const why = async (page: Page) => {
  await press(page, 'Why?')
  return page.locator('.self-why')
}
/** What is after one's words: that they are on their way, or that she has them. */
const got = (page: Page, is: 'going' | 'there') => expect(page.locator('.self-got')).toHaveAttribute('data-is', is)
const answered = (page: Page) => expect(now(page).last()).toContainText('Tell me more about', { timeout: 15_000 })

for (const size of SIZES)
  test(`refused, it says so with what to do, and nothing is on anything, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, 'self,self=refuses', size)
    await send(page, SAID)
    await expect(her(page)).toContainText('Sophia didn’t get your message')
    await expect(field(page)).toHaveValue(SAID)
    // What was said before isn't what failed.
    await expect(now(page)).toHaveCount(0)
    await still(page)
    // Said once: nowhere else on the page too.
    await expect(page.locator('.c3-over:visible')).toHaveCount(0)
    await expect(page.locator('.toast')).not.toContainText('go through')
    // The simulation's own buttons aren't on a small window.
    if (size.width < 900) return
    await server(page, 'Refuse what I send')
    // One button for it, and not two.
    await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeHidden()
    await expect(await why(page)).toContainText('Your words are in the box below')
    await still(page)
    await press(page, 'Send it again')
    await answered(page)
    await expect(her(page)).toHaveText(/Sophia\s*is here/)
  })

test('one whose answer was lost got there: it is seen to, once, and the field is free', async ({ context }) => {
  const page = await open(context, 'self,self=breaks')
  await send(page, SAID)
  await expect(field(page)).toHaveValue('')
  await answered(page)
  await press(page, 'Everything we’ve said')
  await expect(page.getByText(SAID, { exact: true })).toHaveCount(1)
})

test('one that never got there is sent again as the same one; changed, that it could be there twice is said', async ({
  context,
}) => {
  const page = await open(context, 'self,self=loses')
  await send(page, SAID)
  await expect(her(page)).toContainText('She’ll only get it once')
  await field(page).fill(`${SAID}, today`)
  await expect(her(page)).toContainText('She may get both')
  await field(page).fill('')
  await expect(her(page)).toHaveText(/Sophia\s*is here/)
})

test('a send that is stuck can be left, and its words come back', async ({ context }) => {
  test.setTimeout(45_000)
  const page = await open(context, 'self,self=hangs')
  await send(page, SAID)
  // It is half the way up: neither with her nor in the field.
  await expect.poll(() => over(page)).toBeGreaterThan(120)
  await page.waitForTimeout(600)
  expect(await over(page)).toBeLessThan(260)
  await got(page, 'going')
  await expect(her(page)).toContainText('hasn’t got your message yet', { timeout: 14_000 })
  await press(page, 'Stop sending')
  await expect(her(page)).toContainText('may not have got your message')
  await expect(field(page)).toHaveValue(SAID)
})

test('a session that is over takes one’s words along to the sign-in', async ({ context }) => {
  const page = await open(context, 'self,self=ends')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await send(page, SAID)
  await expect(her(page)).toContainText('Not sent: you’ve been signed out')
  const loads = page.waitForEvent('load')
  await press(page, 'Copy my words and sign in')
  await loads
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(SAID)
  // Once in, the field says where they go, and only that time.
  await expect(field(page)).toHaveAttribute('placeholder', 'Paste your words here', { timeout: 20_000 })
  await page.reload()
  await expect(field(page)).toHaveAttribute('placeholder', 'Write to Sophia…', { timeout: 20_000 })
})

test('with the server down as she answers, it is not she who is slow; and it goes on by itself', async ({
  context,
}) => {
  test.setTimeout(60_000)
  const page = await open(context, 'self,self=slow')
  await send(page, SAID)
  await expect(her(page)).toContainText('is thinking')
  await server(page, 'Server down')
  await expect(her(page)).toContainText('Connection lost, but Sophia has your message', { timeout: 10_000 })
  // Her light comes and goes, as wherever nobody answers, and what one said is with her.
  await expect(page.locator('.self-orb')).toHaveAttribute('data-feels', 'faint')
  await got(page, 'there')
  expect(await over(page)).toBeGreaterThan(260)
  await server(page, 'Server down')
  await answered(page)
  await isNear(page)
})

test('the talk itself that can’t be opened says so, and is there once the server is', async ({ context }) => {
  test.setTimeout(60_000)
  const page = await signedIn(context, ON)
  await page.goto(`${ON}/personal${FX},self,self=down`)
  await expect(her(page)).toContainText('Opening your conversation', { timeout: 20_000 })
  await expect(her(page)).toContainText('Nothing is lost', { timeout: 20_000 })
  await server(page, 'Server down')
  await expect(now(page).last()).toContainText('What makes you hesitate?', { timeout: 20_000 })
})

test('a long answer says one can leave, and to be told is asked for there', async ({ context }) => {
  test.setTimeout(60_000)
  await context.grantPermissions(['notifications'])
  const page = await open(context, 'self,self=late')
  await page.evaluate(() =>
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'default' }),
  )
  await send(page, SAID)
  await expect(her(page)).toContainText('Her answer will stay here', { timeout: 26_000 })
  const bell = page.getByRole('button', { name: 'Notify me when she answers' })
  await expect(bell).toHaveAttribute('aria-pressed', 'false')
})

test('from Home one knows she thinks, that she answered, and what was left unsent', async ({ context }) => {
  test.setTimeout(60_000)
  const page = await open(context, 'self,self=slow')
  const home = page.locator('#root .bar-places').getByRole('button', { name: /^Home/ })
  const space = page.locator('.hb-space')
  await send(page, SAID)
  await expect(her(page)).toContainText('is thinking')
  await home.click()
  await expect(space).toContainText('Sophia is thinking')
  await expect(space).toContainText('Sophia answered you', { timeout: 15_000 })
  await expect(page).toHaveTitle('Sophia answered · Personal')
  await space.click()
  await expect(her(page)).toContainText('answered while you were away')
  await expect(page).not.toHaveTitle(/answered/)
  await field(page).fill('And another thing')
  await home.click()
  await expect(space).toContainText('You left this unsent')
  await expect(space).toContainText('And another thing')
  await space.click()
  await expect(her(page)).toHaveText(/Sophia\s*is here/)
  await expect(field(page)).toHaveValue('And another thing')
})

test('offline, what is written goes by itself once back, only if one asked for it, and once', async ({ context }) => {
  const page = await open(context, 'self')
  await context.setOffline(true)
  await expect(her(page)).toHaveText(/You’re offline\s*$/)
  await isFar(page)
  await field(page).fill(SAID)
  await press(page, 'Send it when I’m back')
  await expect(her(page)).toContainText('Your message goes when you’re back')
  // Changed, it is another message, and nobody asked for that one.
  await field(page).fill(`${SAID}, today`)
  await expect(page.getByRole('button', { name: 'Send it when I’m back' })).toBeVisible()
  await field(page).fill(SAID)
  await press(page, 'Send it when I’m back')
  await still(page)
  await context.setOffline(false)
  await answered(page)
  await expect(field(page)).toHaveValue('')
  await press(page, 'Everything we’ve said')
  await expect(page.getByText(SAID, { exact: true })).toHaveCount(1)
})

test('with less motion each is told apart by how it stands, and nothing of it moves', async ({ context }) => {
  const page = await open(context, 'self,self=slow')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await isNear(page)
  await send(page, SAID)
  await expect(her(page)).toContainText('is thinking')
  await server(page, 'Server down')
  await expect(her(page)).toContainText('Connection lost, but Sophia has your message', { timeout: 10_000 })
  await expect(page.locator('.self-orb')).toHaveAttribute('data-feels', 'faint')
  const was = await over(page)
  await page.waitForTimeout(300)
  expect(await over(page)).toBe(was)
})
