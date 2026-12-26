// The first meeting, asked for with a press on a time (next/home/Begin.tsx), where nobody hears whether it was called, and where it is
// refused: what is asked for is always the time that is pressed. Simulated.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { home, listed, ON, signedIn } from './support.ts'

const UNSURE = 'We couldn’t confirm the meeting was scheduled. Try again: it won’t make a duplicate.'

const times = (page: Page) =>
  home(page)
    .getByRole('group', { name: 'When is your first meeting?' })
    .getByRole('button', { name: /, \d\d:\d\d$/u })
const asked = async (page: Page) =>
  (await listed(page)).requests.filter(({ method, url }) => method === 'POST' && url.endsWith('/sessions'))

/** Someone who made their project and is on their own in it, at when to meet. */
async function toMeet(context: BrowserContext, how: string): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.goto(`${ON}/?work=lost&clean=1&scene=1&fx=map,figures,new,${how}`)
  await page.getByRole('textbox', { name: 'What are you working on?' }).fill('Spring launch', { timeout: 20_000 })
  await page.getByRole('button', { name: 'Create this project' }).click()
  await page.getByRole('button', { name: 'I’m on my own for now' }).click()
  await expect(times(page)).toHaveCount(3)
  return page
}

test('with no reply, the time that was pressed is the one there is to press again', async ({ context }) => {
  const page = await toMeet(context, 'new=unheard')
  const [first, other] = [times(page).nth(0), times(page).nth(2)]
  await first.click()
  await expect(home(page).getByText(UNSURE)).toBeVisible()
  // A press on another would ask for the first again.
  await other.click({ force: true })
  expect(await asked(page)).toHaveLength(1)
  await expect(first).toHaveAttribute('data-primary', 'true')
  await expect(first).not.toHaveAttribute('aria-disabled')
  for (const n of [1, 2]) {
    await expect(times(page).nth(n)).toHaveAttribute('aria-disabled', 'true')
    await expect(times(page).nth(n)).not.toHaveAttribute('data-primary')
    await expect(times(page).nth(n)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  }
  await first.click()
  await expect(home(page).getByText('First meeting').first()).toBeVisible()
  const [one, again, ...more] = await asked(page)
  expect(more).toEqual([])
  expect(again).toEqual(one)
  expect(one.key).toBeTruthy()
})

test('it is still there to press once its hour is too near for the others', async ({ context }) => {
  // A Wednesday, some moments before ten is no longer offered.
  await context.clock.install({ time: new Date(2026, 11, 23, 9, 14) })
  const page = await toMeet(context, 'new=unheard')
  await times(page).nth(0).click()
  await expect(home(page).getByText(UNSURE)).toBeVisible()
  await context.clock.fastForward('03:00')
  await expect(times(page)).toHaveText(['Today, 10:00', 'Today, 16:00', 'Tomorrow, 10:00'])
  await times(page).nth(0).click()
  await expect.poll(async () => (await asked(page)).length).toBe(2)
  const [one, again] = await asked(page)
  expect(again).toEqual(one)
})

test('a refused time leaves them all to press, and another is another asking', async ({ context }) => {
  const page = await toMeet(context, 'new=refused')
  await times(page).nth(0).click()
  await expect(home(page).getByText('That time is taken')).toBeVisible()
  for (const n of [0, 1, 2]) {
    await expect(times(page).nth(n)).not.toHaveAttribute('aria-disabled')
    await expect(times(page).nth(n)).not.toHaveAttribute('data-primary')
  }
  await times(page).nth(2).click()
  await expect.poll(async () => (await asked(page)).length).toBe(2)
  const [one, another] = await asked(page)
  expect(another.key).not.toBe(one.key)
  expect(another.body).not.toBe(one.body)
})
