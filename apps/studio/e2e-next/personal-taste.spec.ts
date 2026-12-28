// How the person likes what Sophia makes for them (docs/plans/personal-face-to-face.md, «Their taste»): she shows two and they choose; what comes next is so
// from its first moment; any one thing can be another way; and what is known of it is seen, changed and forgotten. Simulated (fixtures/self-taste.ts).
import { expect, test, type Page } from '@playwright/test'
import { her, now, open, press, reads, send, SIZES, still } from './self-support.ts'

test.setTimeout(100_000)
async function written(page: Page) {
  for (const [i, words] of [
    'I want to write to my sister. We haven’t really talked since August.',
    'Nothing big. I cancelled on her twice, and then it felt too late to call.',
    'The way she laughs at her own jokes before she finishes them.',
  ].entries()) {
    await send(page, words)
    await expect(now(page).last()).toHaveText([/What happened/, /What do you miss/, /Shall I write it/][i] ?? /./, {
      timeout: 12_000,
    })
    await expect(her(page)).not.toContainText('is answering', { timeout: 12_000 })
  }
  await press(page, 'Yes, write it')
  await expect(page.getByRole('button', { name: 'Either is fine', exact: true })).toBeVisible({ timeout: 40_000 })
}
const letter = (page: Page) => page.locator('.self-letter:not(.self-sample)')
const taste = (page: Page) => page.locator('.self-tab[data-of="taste"]')
const margin = (page: Page) => page.locator('.self-margin:not([inert], [inert] *)')
/** The weekend, whole, with nothing asked. */
async function planned(page: Page) {
  await press(page, 'Keep it')
  await press(page, 'Yes, plan it')
  await press(page, 'Leave it unchecked')
  await press(page, 'No, thanks')
  await press(page, 'Don’t remember it')
  await expect(her(page)).toContainText('is here', { timeout: 12_000 })
}

for (const size of [SIZES[0], SIZES[1], SIZES[3]])
  test(`two ways to have one letter are asked about with nothing on anything, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, 'self=taste', size)
    await written(page)
    await expect(now(page).last()).toHaveText(/Which should I use for you from now on\?/)
    await expect(page.locator('.self-sample')).toHaveCount(2)
    // None of them is the one to press first.
    await page.mouse.move(2, 2)
    await expect(page.locator('.self-choices button:is([data-first], [data-up])')).toHaveCount(0)
    await still(page)
  })

test('the one that is pressed is the one there is, and what she makes next is so from its first moment', async ({
  context,
}) => {
  const page = await open(context, 'self=taste')
  await written(page)
  await expect(taste(page)).toHaveCount(0)
  await page.locator('.self-sample').nth(1).click()
  await expect(letter(page)).toHaveAttribute('data-paper', 'peach')
  await expect(page.locator('.self-sample')).toHaveCount(0)
  await expect(taste(page)).toBeVisible()
  await expect(margin(page)).toContainText('As you like it')
  await press(page, 'Keep it')
  await press(page, 'Yes, plan it')
  await expect(her(page)).toContainText('is planning Friday', { timeout: 15_000 })
  await expect(page.locator('.self-weekend')).toHaveAttribute('data-paper', 'peach')
  await expect(page.locator('.self-weekend')).toHaveAttribute('data-letters', 'book')
})

test('either is an answer too: nothing of it is kept, and the letter is as it was', async ({ context }) => {
  const page = await open(context, 'self=taste')
  await written(page)
  await press(page, 'Either is fine')
  await expect(letter(page)).toHaveAttribute('data-paper', 'white')
  await expect(page.locator('.self-sample')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Keep it', exact: true })).toBeVisible({ timeout: 15_000 })
  await expect(taste(page)).toHaveCount(0)
})

test('one thing can be another way by itself, or always; and what is known is seen, from where, and forgotten', async ({
  context,
}) => {
  const page = await open(context, 'self=taste')
  await written(page)
  await press(page, 'The peach one')
  await planned(page)
  const look = page.locator('.self-look')
  await look.getByRole('button', { name: 'Change how it looks' }).click()
  await look.getByRole('button', { name: 'Mint' }).click()
  await expect(now(page).last()).toContainText('Just for this one, or for new things too?', { timeout: 12_000 })
  await press(page, 'Just this one')
  await expect(margin(page)).toContainText('Just this one is different')
  await expect(taste(page)).toHaveAttribute('data-paper', 'peach')
  // Another, and this time it is for all of it; what was made already stays as it is.
  await look.getByRole('button', { name: 'Sky' }).click()
  await press(page, 'New things too')
  await expect(taste(page)).toHaveAttribute('data-paper', 'sky')
  await expect(margin(page)).toContainText('As you like it')
  await expect(page.locator('.self-tab[data-of="letter"]')).toHaveAttribute('data-paper', 'peach')
  await expect(her(page)).toContainText('is here', { timeout: 12_000 })
  await taste(page).click()
  const sheet = page.locator('.self-taste')
  await expect(sheet).toContainText('Sky. You chose it for the weekend.')
  await expect(sheet).toContainText('Like a book. You chose it for the letter.')
  await still(page)
  await sheet.getByRole('button', { name: 'Forget' }).first().click()
  await expect(sheet).toContainText('Nothing kept')
  await expect(now(page).last()).toContainText('Forgotten.')
  await press(page, 'Put it back')
  await expect(sheet).toContainText('Sky. You chose it for the weekend.')
  await sheet.getByRole('button', { name: 'Forget' }).first().click()
  await expect(sheet).toContainText('Nothing kept')
  await sheet.getByRole('button', { name: 'Forget' }).click()
  await press(page, 'Close')
  await expect(taste(page)).toHaveCount(0)
})

test('what is kept is what is seen as it is pressed, and not what it was as she began to ask', async ({ context }) => {
  const page = await open(context, 'self=taste')
  await written(page)
  await press(page, 'The peach one')
  await planned(page)
  const look = page.locator('.self-look')
  await look.getByRole('button', { name: 'Change how it looks' }).click()
  await look.getByRole('button', { name: 'Night' }).click()
  await expect(now(page).last()).toContainText('Just for this one', { timeout: 12_000 })
  // One goes on choosing as she asks: that question goes, and is asked again of the one it is by then.
  await look.getByRole('button', { name: 'Mint' }).click()
  await expect(page.getByRole('button', { name: 'New things too' })).toHaveCount(0)
  await press(page, 'New things too')
  await expect(page.locator('.self-weekend')).toHaveAttribute('data-paper', 'mint')
  await expect(taste(page)).toHaveAttribute('data-paper', 'mint')
})

for (const hour of [11, 21])
  test(`all that is written on it can be read, on every paper and in both writings, at ${String(hour)}`, async ({
    context,
  }) => {
    test.setTimeout(150_000)
    const page = await open(context, 'self=taste', SIZES[0], hour)
    await written(page)
    await press(page, 'The peach one')
    const look = page.locator('.self-look')
    const onEach = async (what: string) => {
      await look.getByRole('button', { name: 'Change how it looks' }).click()
      for (const writing of ['Plain', 'Like a book'])
        for (const paper of ['White', 'Peach', 'Mint', 'Sky', 'Night']) {
          await look.getByRole('button', { name: writing, exact: true }).click()
          await look.getByRole('button', { name: paper, exact: true }).click()
          // It goes there little by little: it is read as it is by then.
          await page.waitForTimeout(1700)
          const { least, where, small } = await reads(page)
          expect(least, `${what} on ${paper}, ${writing}: “${where}”`).toBeGreaterThanOrEqual(4.5)
          expect(small, `${what} on ${paper}, ${writing}`).toBeGreaterThanOrEqual(12)
        }
    }
    await press(page, 'Keep it')
    await press(page, 'No, leave it there')
    await onEach('The letter')
    await send(page, 'Plan the weekend')
    await press(page, 'Leave it unchecked')
    await onEach('The weekend')
    await taste(page).click()
    await expect(page.locator('.self-taste')).toHaveAttribute('data-open', '')
    await page.waitForTimeout(600)
    expect((await reads(page)).least, 'their taste').toBeGreaterThanOrEqual(4.5)
  })

test('where nobody’s taste is kept, nothing is said of it', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await page.locator('.self-tab[data-of="flat"]').click()
  await expect(margin(page)).toContainText('Save as a file')
  await expect(margin(page)).not.toContainText('looks')
})
