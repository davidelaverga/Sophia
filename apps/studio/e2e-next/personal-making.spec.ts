// What Sophia makes in the person's own space, and each way it can go wrong (docs/plans/personal-face-to-face.md, «What she makes»): what there is of it
// is kept, it says so, and there is a way on. What she makes is simulated (fixtures/self-fails.ts).
import { expect, test, type Page } from '@playwright/test'
import { her, now, open, press, send, SIZES, still } from './self-support.ts'

test.setTimeout(90_000)
/** Each is made to go wrong once, by the simulation's own buttons, which aren't on a small window. */
const wrong = (page: Page, ...names: string[]) =>
  page.evaluate((all) => {
    for (const name of all)
      [...document.querySelectorAll<HTMLElement>('.tale button')].find((one) => one.textContent === name)?.click()
  }, names)
const tab = (page: Page, of: string) => page.locator(`.self-tab[data-of="${of}"]`)
const color = (page: Page) =>
  page.locator('.self').evaluate((el) => getComputedStyle(el).getPropertyValue('--feels').split(' ').map(Number))

for (const size of [SIZES[0], SIZES[3]])
  test(`one that can’t be begun leaves nothing behind, and is asked for again, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, 'self=tonight', size)
    await wrong(page, 'Fail to start it')
    await send(page, 'Paint the sea')
    await expect(her(page)).toContainText('couldn’t start the picture', { timeout: 15_000 })
    await expect(her(page)).toContainText('Nothing you told her is lost.')
    await expect(page.locator('.self-sea')).toHaveCount(0)
    await still(page)
    await press(page, 'Try again')
    await expect(her(page)).toContainText('is painting', { timeout: 15_000 })
  })

test('one that breaks off is kept as far as it came; left, it says so, and is gone on with whenever one comes back', async ({
  context,
}) => {
  const page = await open(context, 'self=tonight')
  await wrong(page, 'Break it halfway')
  await send(page, 'Paint the sea')
  await expect(her(page)).toContainText('couldn’t finish the picture', { timeout: 30_000 })
  await expect(her(page)).toContainText('What’s painted is kept.')
  await still(page)
  await press(page, 'Leave it for now')
  await expect(tab(page, 'sea')).toContainText('Unfinished')
  await tab(page, 'sea').click()
  await press(page, 'Go on with it')
  await expect(her(page)).toContainText('is painting the water', { timeout: 15_000 })
  await expect(page.locator('.self-margin:not([inert], [inert] *)')).toContainText('Save as a file', {
    timeout: 30_000,
  })
})

test('broken off twice, she offers to finish it by herself, and says when it is there', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await wrong(page, 'Break it halfway', 'Break it again')
  await send(page, 'Plan the weekend')
  await expect(her(page)).toContainText('couldn’t finish the weekend', { timeout: 30_000 })
  await press(page, 'Go on from there')
  await expect(her(page)).toContainText('this time either', { timeout: 30_000 })
  await still(page)
  await press(page, 'Finish it later')
  await expect(her(page)).toContainText('She’ll tell you when it’s ready.')
  await expect(tab(page, 'weekend')).toContainText('Being finished')
  await expect(now(page).last()).toContainText('I’ve finished the weekend. Do you want to see it?', { timeout: 30_000 })
  await press(page, 'Show me')
  await expect(page.locator('.self-weekend')).toHaveAttribute('data-open', '')
  await expect(page.locator('.self-margin:not([inert], [inert] *)')).toContainText('Save as a file')
})

test('one that takes long says so, and can be stopped', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await wrong(page, 'Take long')
  await send(page, 'Paint the sea')
  await expect(her(page)).toContainText('is still painting the picture', { timeout: 30_000 })
  await expect(her(page)).toContainText('You can do something else meanwhile.')
  await press(page, 'Stop')
  await expect(her(page)).toContainText('stopped: you asked her to')
})

test('one that can’t be saved is only here, and says so until it is', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await wrong(page, 'Fail to save it')
  await send(page, 'Paint the sea')
  await expect(her(page)).toContainText('couldn’t save the picture', { timeout: 30_000 })
  await expect(her(page)).toContainText('It’s only on this page for now.')
  // Not as one that is kept.
  await expect(page.locator('.self-margin:not([inert], [inert] *)')).not.toContainText('Version')
  await press(page, 'Save it again')
  await expect(page.locator('.self-margin:not([inert], [inert] *)')).toContainText('Save as a file', {
    timeout: 15_000,
  })
})

test('two that can’t be made one are each as they were, and can be tried again', async ({ context }) => {
  const page = await open(context, 'self=tonight')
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
  for (const way of ['Yes, write it', 'Keep it', 'No, leave it there']) await press(page, way)
  await send(page, 'Paint the sea')
  await wrong(page, 'Fail to join them')
  await press(page, 'Yes, put it on')
  await expect(her(page)).toContainText('couldn’t put them together', { timeout: 20_000 })
  await expect(her(page)).toContainText('Both are just as they were.')
  await expect(tab(page, 'sea')).toBeVisible()
  await still(page)
  await press(page, 'Try again')
  await expect(page.getByRole('button', { name: /^Turn to the/ })).toBeVisible({ timeout: 20_000 })
})

test('one that is thrown away can be had back, as it was', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await wrong(page, 'Break it halfway')
  await send(page, 'Paint the sea')
  await press(page, 'Leave it for now')
  await tab(page, 'sea').click()
  await press(page, 'Throw it away')
  await expect(her(page)).toContainText('You threw the picture away.')
  await expect(tab(page, 'sea')).toHaveCount(0)
  await press(page, 'Bring it back')
  await expect(page.locator('.self-sea')).toHaveAttribute('data-open', '')
  await expect(page.getByRole('button', { name: 'Go on with it' })).toBeVisible()
})

test('no more today is said before anything is begun, and she goes on talking', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await wrong(page, 'Nothing more today')
  await send(page, 'Paint the sea')
  await expect(her(page)).toContainText('can’t make more today', { timeout: 15_000 })
  await expect(page.locator('.self-sea')).toHaveCount(0)
  await press(page, 'OK')
  await expect(her(page)).toContainText('Sophia is here')
})

test('from Home one knows she is at it, and that she couldn’t', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await wrong(page, 'Break it halfway')
  await send(page, 'Paint the sea')
  await expect(her(page)).toContainText('is painting', { timeout: 15_000 })
  await page.locator('#root .bar-places').getByRole('button', { name: /^Home/ }).click()
  const space = page.locator('.hb-space')
  await expect(space).toContainText('Sophia is painting')
  await expect(space).toContainText('Sophia couldn’t finish the picture', { timeout: 30_000 })
  await space.click({ position: { x: 20, y: 20 } })
  await expect(her(page)).toContainText('couldn’t finish the picture')
  await press(page, 'Go on from there')
  await expect(her(page)).toContainText('is painting')
})

test('left to be finished later, Home says that, and then that it is ready', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await wrong(page, 'Break it halfway', 'Break it again')
  await send(page, 'Paint the sea')
  await press(page, 'Go on from there')
  await press(page, 'Finish it later')
  await page.locator('#root .bar-places').getByRole('button', { name: /^Home/ }).click()
  const space = page.locator('.hb-space')
  await expect(space).toContainText('Sophia will finish the picture later')
  await expect(space).toContainText('It’s ready', { timeout: 30_000 })
  await space.click({ position: { x: 20, y: 20 } })
  await press(page, 'Show me')
  await expect(page.locator('.self-sea')).toHaveAttribute('data-open', '')
})

test('what she feels is seen in her light: red where a microphone was lost, and none with no connection', async ({
  context,
}) => {
  const page = await open(context, 'self=tonight')
  const [, , calm = 0] = await color(page)
  expect(calm).toBeGreaterThan(190)
  await wrong(page, 'Unplug it as I talk')
  await press(page, 'Talk')
  await expect(her(page)).toContainText('Your microphone is disconnected', { timeout: 15_000 })
  await expect
    .poll(async () => {
      const [r = 0, g = 0, b = 0] = await color(page)
      return r > 180 && r - g > 100 && r - b > 80
    })
    .toBe(true)
  await wrong(page, 'Plug it back in')
  await expect(her(page)).toContainText('is speaking', { timeout: 15_000 })
  await wrong(page, 'Drop the connection')
  await expect
    .poll(async () => {
      const all = await color(page)
      return Math.max(...all) - Math.min(...all) < 24
    })
    .toBe(true)
})
