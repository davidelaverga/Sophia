// A section of the canvas with nothing on it: not all there is is drawn, and what isn't has the section's own page. Simulated.
import { expect, test } from '@playwright/test'
import { ON, PROJECT, signedIn } from './support.ts'

const WORK = `${ON}/p/${PROJECT}/work?work=lost&clean=1&scene=1&fx=map,map=failed`

// The API makes a goal for a research nobody asked for from one, and leaves out of the list the goals that are its own.
for (const [goal, fx] of [
  ['its goal', ''],
  ['no goal listed', ',map=empty'],
] as const)
  test(`Tasks with only a research that failed, and ${goal}: it is a press away`, async ({ context }) => {
    const page = await signedIn(context, ON)
    await page.goto(WORK + fx)
    await expect(page.getByText('No tasks yet.')).toBeVisible({ timeout: 20_000 })
    await page.getByRole('button', { name: 'Full view', exact: true }).click({ timeout: 5_000 })
    const failed = page.getByRole('button', { name: /Research report/u })
    await expect(failed).toContainText('Failed')
    await expect(failed).toContainText('Sophia could not finish it.')
    // Its page is a sheet over the canvas (studio/FullView.tsx), which is there again as that goes.
    await page.getByRole('button', { name: 'Close the full view' }).click()
    await expect(failed).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Full view', exact: true })).toBeFocused()
  })

test('while its tasks are on their way nobody says there are none, nor offers what is there instead', async ({
  context,
}) => {
  const page = await signedIn(context, ON)
  await page.goto(`${WORK},map=slow`)
  await expect(page.getByText('Reading tasks…')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('button', { name: 'Full view' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Full view' })).toBeVisible({ timeout: 10_000 })
})

test('with its tasks on the canvas, its page is offered from the list, as it was', async ({ context }) => {
  const page = await signedIn(context, ON)
  await page.goto(WORK.replace(',map=failed', ''))
  await expect(page.locator('.land-name').first()).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('button', { name: 'Full view' })).toHaveCount(0)
  await page.getByRole('button', { name: 'As a list' }).click()
  await expect(page.getByRole('button', { name: 'Full view' })).toBeVisible()
})
