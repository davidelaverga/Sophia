// The person's own space, face to face (docs/plans/personal-face-to-face.md), with what is served today: now, everything that was said, and
// what she is doing or couldn't do. She is simulated (fixtures/next-self.ts).
import { expect, test } from '@playwright/test'
import { FX, her, now, open, press, send, SIZES, still } from './self-support.ts'
import { ON, signedIn } from './support.ts'

const SAID = 'I should call Davide before the launch, and I keep putting it off'

for (const size of SIZES)
  test(`nothing is on anything else at ${String(size.width)}×${String(size.height)}, whatever she says`, async ({
    context,
  }) => {
    test.setTimeout(60_000)
    const page = await open(context, 'self,self=notes', size)
    await still(page)
    await send(page, SAID)
    await expect(page.getByRole('button', { name: 'Keep', exact: true })).toBeVisible({ timeout: 12_000 })
    await still(page)
    const first = await open(context, 'self,self=new', size)
    await expect(first.getByRole('button', { name: 'Just talk' })).toBeVisible()
    await still(first)
  })

test('now is what was said last and what it answers, and by her name one reads what she does', async ({ context }) => {
  const page = await open(context, 'self')
  await expect(her(page)).toHaveText('Sophia is here')
  // Without a voice there is no way to talk to press.
  await expect(page.getByRole('button', { name: 'Talk', exact: true })).toHaveCount(0)
  await expect(now(page)).toHaveCount(2)
  await send(page, SAID)
  await expect(her(page)).toContainText('is thinking')
  await expect(now(page)).toHaveText([new RegExp(SAID)])
  await expect(now(page)).toHaveCount(2, { timeout: 12_000 })
  await expect(her(page)).toHaveText('Sophia is here')
})

test('a wait is said, and a failure says so once, with the way on', async ({ context }) => {
  const page = await open(context, 'self,self=fails,self=slow')
  await send(page, SAID)
  await expect(her(page)).toContainText('is thinking', { timeout: 8_000 })
  await expect(page.locator('.c3-failed')).toContainText('Sophia couldn’t answer this one.', { timeout: 14_000 })
  await expect(her(page)).toBeHidden()
  await still(page)
  await press(page, 'Ask again')
  await expect(her(page)).toContainText('is thinking')
  await expect(now(page)).toHaveCount(2, { timeout: 14_000 })
})

test('everything that was said is a press or a turn of the wheel away, and so is now', async ({ context }) => {
  const page = await open(context, 'self')
  await press(page, 'Everything we’ve said')
  const first = page.getByText('I have ten minutes before the pilot call')
  await expect(first).toBeVisible()
  await expect(her(page)).toBeVisible()
  await still(page)
  await press(page, 'Back to now')
  await expect(first).toBeHidden()
  await page.mouse.move(700, 400)
  await page.mouse.wheel(0, -120)
  await expect(first).toBeVisible()
  await page.mouse.wheel(0, 900)
  await page.mouse.wheel(0, 200)
  await expect(first).toBeHidden()
})

test('with no connection it says so by her name, what is written waits, and back it goes on', async ({ context }) => {
  const page = await open(context, 'self')
  await page.getByRole('textbox', { name: 'Message Sophia' }).fill(SAID)
  await context.setOffline(true)
  await expect(her(page)).toHaveText('You’re offline Send it when I’m back')
  // Said once, and not over the field too.
  await expect(page.locator('.c3-over')).not.toContainText('offline')
  await context.setOffline(false)
  await expect(her(page)).toHaveText('Sophia is here')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(now(page)).toHaveCount(2, { timeout: 12_000 })
})

test('Find looks in all of it, and closed it is now again', async ({ context }) => {
  const page = await open(context, 'self')
  const first = page.getByText('I have ten minutes before the pilot call')
  await page.keyboard.press('Control+f')
  await expect(first).toBeVisible()
  // Nothing to press that would do nothing.
  await expect(page.locator('.self-turn')).toBeHidden()
  await page.keyboard.type('until noon')
  await expect(page.locator('.self mark')).toHaveCount(1)
  await expect(page.locator('.self mark')).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(first).toBeHidden()
})

test('the notes are a paper behind the field, and one that is kept is there', async ({ context }) => {
  const page = await open(context, 'self,self=notes')
  await send(page, SAID)
  await press(page, 'Keep')
  await page.locator('.self-tab[data-of="notes"]').click()
  await expect(page.locator('#c-notes')).toContainText('Say it to them before Friday')
  await still(page)
  await page.locator('#c-notes').getByRole('button', { name: /close/i }).click()
  await expect(page.locator('#c-notes')).toHaveCount(0)
  await expect(page.locator('.self-tab[data-of="notes"]')).toBeVisible()
})

test('emptied, nothing that was said or made is left', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await expect(page.locator('.self-tab[data-of="flat"]')).toBeVisible()
  await page.getByRole('button', { name: 'Account', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Your data' }).click()
  await press(page, 'Delete all personal data')
  await page.locator('#c-del').fill('delete')
  await press(page, 'Delete everything')
  await expect(page.locator('.self-tab[data-of="flat"]')).toHaveCount(0)
})

for (const less of [false, true])
  test(`from Home it is one take, and there is one of her${less ? ', with less motion too' : ''}`, async ({
    context,
  }) => {
    const page = await signedIn(context, ON)
    if (less) await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(`${ON}/${FX},self`)
    await page.locator('.hb-space').click({ timeout: 20_000 })
    const lights = () => page.locator('.hb-her .light:visible, .self-orb:visible').count()
    await expect(page.locator('.self-orb')).toBeVisible()
    expect(await lights()).toBe(1)
    await expect(page.locator('.self-leaves')).toHaveCount(0)
    await still(page)
    await page.locator('#root .bar-places').getByRole('button', { name: /^Home/ }).click()
    await expect(page.locator('.hb-her')).toBeVisible()
    expect(await lights()).toBe(1)
    await expect(page.locator('.hb-space')).toContainText('I keep changing my mind')
  })
