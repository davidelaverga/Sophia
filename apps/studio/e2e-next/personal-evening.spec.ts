// An evening with Sophia in the person's own space (docs/plans/personal-face-to-face.md): she is heard and hears, makes things, says all along what
// she does, and where she couldn't, why. Her voice and what she makes are simulated (fixtures/self-story.ts): neither is served yet.
import { expect, test, type Page } from '@playwright/test'
import { her, now, open, press, send, SIZES, still } from './self-support.ts'

test.setTimeout(100_000)
const TALK = [
  'I want to write to my sister. We haven’t really talked since August.',
  'Nothing big. I cancelled on her twice, and then it felt too late to call.',
  'The way she laughs at her own jokes before she finishes them.',
]
const SHE = [/What happened/, /What do you miss/, /Shall I write it/]
async function tells(page: Page) {
  for (const [i, words] of TALK.entries()) {
    await send(page, words)
    await expect(now(page).last()).toHaveText(SHE[i] ?? /./, { timeout: 12_000 })
    await expect(her(page)).not.toContainText('is answering', { timeout: 12_000 })
  }
}
const letter = (page: Page) => page.locator('.self-letter')
async function hasLetter(page: Page, keep = 'No, leave it there') {
  await tells(page)
  await press(page, 'Yes, write it')
  await press(page, 'Keep it')
  await press(page, keep)
}
const toHome = (page: Page) => page.locator('#root .bar-places').getByRole('button', { name: /^Home/ }).click()
const drag = async (page: Page, what: string, dx: number, dy: number) => {
  const r = await page.locator(what).boundingBox()
  if (!r) throw new Error(`${what} isn't there`)
  await page.mouse.move(r.x + r.width / 2, r.y + 14)
  await page.mouse.down()
  await page.mouse.move(r.x + r.width / 2 + dx, r.y + 14 + dy, { steps: 12 })
  await page.mouse.up()
}

test('talked with, what is said is seen as it is said, and she can be cut in on, muted and ended', async ({
  context,
}) => {
  const page = await open(context, 'self=tonight')
  await expect(her(page)).toContainText(/Press Talk\s*and Sophia listens/)
  await press(page, 'Talk')
  await expect(her(page)).toContainText('is listening')
  await expect(now(page).last()).toContainText('I want to write to my sister')
  await press(page, 'Cut in')
  await press(page, 'Mute me')
  await expect(her(page)).toContainText('You’re muted.', { timeout: 12_000 })
  await expect(her(page)).toContainText('Sophia can’t hear you')
  // One way back, and it is the microphone.
  await expect(page.getByRole('button', { name: /unmute/i })).toHaveCount(1)
  await press(page, 'Unmute me')
  await press(page, 'Hang up')
  await expect(her(page)).toContainText('Your microphone is off.')
  // By the keyboard too: the space bar talks and mutes, and Esc puts away what is open.
  await page.locator('#c-log').focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Hang up' })).toBeVisible()
  await press(page, 'Hang up')
  await page.locator('.self-tab[data-of="flat"]').click()
  await expect(page.locator('.self-list[data-open]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.self-list[data-open]')).toHaveCount(0)
  // All of that is written down.
  await press(page, 'Sophia: what has happened')
  await expect(page.locator('.self-did')).toContainText('You ended the talk. No recording was kept')
  await expect(page.locator('.self-did')).toContainText('You cut in after')
})

for (const size of [SIZES[0], SIZES[1], SIZES[3]])
  test(`the letter is written, looked over and changed at ${String(size.width)}`, async ({ context }) => {
    const page = await open(context, 'self=tonight', size)
    await tells(page)
    await still(page)
    await press(page, 'Yes, write it')
    await expect(her(page)).toContainText('is writing the letter', { timeout: 12_000 })
    await expect(page.getByRole('button', { name: 'Keep it', exact: true })).toBeVisible({ timeout: 40_000 })
    await still(page)
    await press(page, 'Keep it')
    await press(page, 'No, leave it there')
    await letter(page).locator('p[data-p="miss"]').click()
    if (size.width > 700)
      await expect(page.locator('.self-margin:not([inert], [inert] *)')).toContainText('Go to that moment')
    await press(page, 'Make it warmer')
    await press(page, 'Yes')
    await expect(letter(page)).toContainText('I’ve missed it every week since August.')
    await expect(page.locator('.self-margin:not([inert], [inert] *)')).toContainText('Version 2 of 2')
    await press(page, 'See what changed')
    await expect(letter(page).locator('ins').first()).toBeVisible()
    await press(page, 'Hide what changed')
    await press(page, 'The version before')
    await expect(letter(page)).toContainText('Nobody else does that.')
    await press(page, 'Go back to this one')
    await expect(page.locator('.self-margin:not([inert], [inert] *)')).toContainText('Version 3 of 3')
    await still(page)
  })

test('stopped, or broken off, what is written stays, and it goes on from there', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await tells(page)
  await page.getByText('Simulation').click()
  await press(page, 'Break it halfway')
  await press(page, 'Yes, write it')
  await expect(her(page)).toContainText('is writing the letter', { timeout: 12_000 })
  await press(page, 'Stop')
  await expect(her(page)).toContainText('stopped: you asked her to')
  await press(page, 'Go on')
  await expect(her(page)).toContainText('couldn’t finish the letter', { timeout: 30_000 })
  await still(page)
  await press(page, 'Go on from there')
  await expect(page.getByRole('button', { name: 'Keep it', exact: true })).toBeVisible({ timeout: 40_000 })
})

test('the weekend says what couldn’t be checked, is moved by hand, and refuses with why', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await send(page, 'Plan the weekend')
  await expect(her(page)).toContainText('couldn’t check the train', { timeout: 40_000 })
  await press(page, 'Why?')
  await expect(her(page)).toContainText('The timetable didn’t answer, twice')
  await still(page)
  await press(page, 'Ask again')
  await press(page, 'No, thanks')
  await press(page, 'Don’t remember it')
  await expect(her(page)).toContainText('is here', { timeout: 12_000 })
  const { width = 0, height = 0 } = (await page.locator('.self-blocks').boundingBox()) ?? {}
  const [day, hour] = [width / 3, height / 13]
  await drag(page, '.self-blocks [data-b="dinner"]', 0, -76)
  await expect(her(page)).toContainText('Walk to the lighthouse is now at')
  await press(page, 'Put it back')
  await expect(page.locator('.self-blocks [data-b="dinner"]')).toContainText('20:00')
  await drag(page, '.self-blocks [data-b="market"]', day, 60)
  await expect(her(page)).toContainText('It’s only open on Saturday')
  await drag(page, '.self-blocks [data-b="cook"]', day, -9 * hour)
  await expect(her(page)).toContainText('would run into the train at 13:00')
  await still(page)
})

test('the picture goes on the letter, by hand, and it is a card that turns', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await hasLetter(page)
  await send(page, 'Paint the sea')
  await press(page, 'Keep them apart')
  await press(page, 'Don’t remember it')
  await expect(her(page)).toContainText('is here', { timeout: 12_000 })
  await page.locator('.self-tab[data-of="letter"]').click()
  await still(page)
  const [from, to] = [await page.locator('.self-tab[data-of="sea"]').boundingBox(), await letter(page).boundingBox()]
  if (!from || !to) throw new Error('Nothing to take, or nowhere to take it')
  await page.mouse.move(from.x + 40, from.y + 14)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 14 })
  await expect(letter(page)).toHaveAttribute('data-takes', '')
  await page.mouse.up()
  await press(page, 'Turn to the letter')
  await expect(page.locator('.self-tab[data-of="sea"]')).toHaveCount(0)
  await press(page, 'Turn to the picture')
  await still(page)
})

test('with no connection she says so and goes on by herself; and what is made is there from Home', async ({
  context,
}) => {
  const page = await open(context, 'self=tonight')
  await page.getByText('Simulation').click()
  await send(page, 'Paint the sea')
  await expect(her(page)).toContainText('is painting', { timeout: 12_000 })
  await press(page, 'Drop the connection')
  await expect(her(page)).toContainText('You’re offline.')
  await press(page, 'Bring the connection back')
  await expect(her(page)).toContainText('is painting')
  await press(page, 'Remember it')
  await expect(now(page).last()).toContainText('I’ll remember it', { timeout: 12_000 })
  await page.getByText('Simulation').click()
  await toHome(page)
  await expect(page.locator('.hb-her')).toBeVisible()
  await expect(page.locator('.hb-notes')).toContainText('Asking Inés to the sea in January')
  await page.locator('.hb-space').click()
  await expect(page.locator('.self-sea[data-id="sea"]')).toBeVisible()
})

test('the talk goes on Home until it is hung up, and the next day she takes up what was left', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await press(page, 'Talk')
  await expect(her(page)).toContainText('is listening')
  await toHome(page)
  await press(page, 'Hang up')
  await expect(page.locator('.hb-her')).toBeVisible({ timeout: 9000 })
  await page.locator('.hb-space').click()
  await expect(page.getByRole('button', { name: 'Talk', exact: true })).toBeVisible()
  await page.getByText('Simulation').click()
  await press(page, 'The next day')
  await expect(now(page).last()).toContainText('Three things are left for the flat')
  await press(page, 'Open the list')
  await page.locator('.self-list li button').nth(2).click()
  await expect(page.locator('.self-margin:not([inert], [inert] *)')).toContainText('Version 2 of 2')
})

test('talked aloud, each thing that goes wrong is told apart, with the way on', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await page.getByText('Simulation').click()
  for (const name of ['Unplug it as I talk', 'Hear me wrong', 'Weaken the connection']) await press(page, name)
  await press(page, 'Talk')
  // The microphone goes as one speaks: what was heard is kept.
  await expect(her(page)).toContainText('Your microphone is disconnected', { timeout: 15_000 })
  await expect(now(page).last()).toContainText('I want to ride to my …')
  await still(page)
  // Plugged in again nothing has to be pressed: she says so aloud, and one goes on from there.
  await press(page, 'Plug it back in')
  await expect(now(page).last()).toContainText('There you are. Go on, I have what you said so far.', {
    timeout: 12_000,
  })
  await expect(her(page)).toContainText('The connection is weak.', { timeout: 20_000 })
  // Of the word she isn't sure of she asks, and it is put right where it is.
  await expect(page.locator('.self-w[data-doubt]')).toHaveText('ride', { timeout: 20_000 })
  await expect(now(page).last()).toContainText('Did you say “write”, or “ride”?')
  await press(page, '“Write”')
  await expect(now(page).first()).toContainText('I want to write to my sister.')
  await expect(page.locator('.self-w[data-put]')).toHaveText('write')
  await expect(now(page).last()).toContainText('What happened, if you want to tell me?', { timeout: 15_000 })
})

test('a word that isn’t what one said is pressed, and changed there', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await press(page, 'Talk')
  await expect(her(page)).toContainText('is speaking', { timeout: 12_000 })
  await page.locator('.self-w[data-nth="3"]').first().click()
  const fix = page.getByRole('textbox', { name: 'What you said, to put right' })
  await expect(fix).toBeFocused()
  await still(page)
  // That word is taken, and only that.
  await page.keyboard.type('sing')
  await press(page, 'Done')
  await expect(now(page).first()).toContainText('I want to sing to my sister.')
  await expect(her(page)).toContainText('is speaking', { timeout: 12_000 })
  // By the keyboard all of it is there, and Esc leaves it as it was.
  await press(page, 'That’s not what I said')
  await fix.fill('Nothing of the sort')
  await page.keyboard.press('Escape')
  await expect(now(page).first()).toContainText('I want to sing to my sister.')
})

test('muted halfway through a sentence, she hears no more of it, and then all the rest', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await press(page, 'Talk')
  await page.locator('.self-w.on').first().waitFor({ timeout: 12_000 })
  await press(page, 'Mute me')
  await expect(her(page)).toContainText('Sophia can’t hear you')
  const heard = await page.locator('.self-w.on').count()
  await page.waitForTimeout(1500)
  expect(await page.locator('.self-w.on').count()).toBe(heard)
  expect(heard).toBeLessThan(13)
  await press(page, 'Unmute me')
  await expect(now(page).last()).toContainText('What happened, if you want to tell me?', { timeout: 15_000 })
  await expect(now(page).first().locator('.self-w.on')).toHaveCount(13)
})

test('with the connection gone as she speaks she comes back by herself, says so, and says it again', async ({
  context,
}) => {
  const page = await open(context, 'self=tonight')
  await page.getByText('Simulation').click()
  await press(page, 'Talk')
  await expect(her(page)).toContainText('is speaking', { timeout: 12_000 })
  await press(page, 'Drop the connection')
  await expect(her(page)).toContainText('Sophia goes on when you’re back')
  await still(page)
  await press(page, 'Bring the connection back')
  await expect(now(page).last()).toContainText('You’re back. I have everything you said.')
  await expect(now(page).last()).toContainText('What happened, if you want to tell me?', { timeout: 12_000 })
  await expect(her(page)).toContainText('is speaking')
})

test('what one is about to press by her name or by one’s words doesn’t move from under the hand', async ({
  context,
}) => {
  const page = await open(context, 'self=tonight')
  await press(page, 'Talk')
  const not = page.getByRole('button', { name: 'That’s not what I said' })
  await expect(her(page)).toContainText('is thinking', { timeout: 12_000 })
  const was = await not.boundingBox()
  if (!was) throw new Error('Nothing to press')
  await page.mouse.move(was.x + was.width / 2, was.y + was.height / 2)
  // She begins to speak, and all of it makes room for what she says.
  await expect(her(page)).toContainText('is speaking', { timeout: 12_000 })
  await page.waitForTimeout(700)
  await page.mouse.down()
  await page.mouse.up()
  await expect(page.getByRole('textbox', { name: 'What you said, to put right' })).toBeVisible()
})

test('when nobody speaks she waits, and then says it may be the microphone', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await page.getByText('Simulation').click()
  await press(page, 'Say nothing')
  await press(page, 'Talk')
  // Aloud, for one may not be looking.
  await expect(now(page).last()).toContainText('I can’t hear you yet. Is it the right microphone?', { timeout: 20_000 })
  await expect(page.getByRole('button', { name: 'Try another microphone' })).toBeVisible({ timeout: 12_000 })
  await still(page)
  await press(page, 'Write instead')
  await expect(page.getByRole('textbox', { name: 'Message Sophia' })).toBeFocused()
  await expect(page.getByRole('button', { name: 'Talk', exact: true })).toBeVisible()
})
