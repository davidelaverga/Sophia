import { expect, test, type Page } from '@playwright/test'

// The guest's side of the door (docs/plans/lobby-guest.md), on its fixture page: the Studio's own /join flow over a
// faked API and the fake LiveKit. Each step a guest meets: the invitation, a closed link, the knock, the wait, the
// room's answer (in, not this time, blocked).

test.use({ timezoneId: 'UTC', locale: 'en-US' })

const asked = (page: Page) => page.evaluate(() => [...(window.joinFixture?.asked ?? [])])
const name = (page: Page) => page.getByPlaceholder('Your name')
const knock = (page: Page) => page.getByRole('button', { name: 'Ask to come in' })

async function knockAs(page: Page, who: string) {
  await name(page).fill(who)
  await knock(page).click()
}

test('join · the invitation says who invited them, where to, and asks their name', async ({ page }) => {
  await page.goto('/join.html')
  await expect(page.getByRole('heading', { name: 'Host invited you to the room' })).toBeVisible()
  await expect(page.getByText('“Fixture project” is a room')).toBeVisible()
  await expect(knock(page)).toBeDisabled()
  await name(page).fill('Ana')
  await expect(knock(page)).toBeEnabled()
  expect(await asked(page)).toEqual(['/api/v1/join/preview'])
})

for (const [state, words] of [
  ['expired', 'This invitation has expired.'],
  ['revoked', 'This link was closed by the room.'],
  ['used_up', 'This link has been used as many times as it allows.'],
] as const) {
  test(`join · a ${state} link says so, and asks nothing more`, async ({ page }) => {
    await page.goto(`/join.html?state=${state}`)
    await expect(page.getByRole('heading', { name: 'This door is closed' })).toBeVisible()
    await expect(page.getByText(words)).toBeVisible()
    await expect(name(page)).toHaveCount(0)
    expect(await asked(page)).toEqual(['/api/v1/join/preview'])
  })
}

test('join · an invited member reads what continuing means before the code is sent (Codex P2 on #366)', async ({
  page,
}) => {
  await page.goto('/join.html?kind=member')
  await expect(page.getByRole('button', { name: 'Email me a sign-in code' })).toBeVisible()
  await expect(page.getByText(/Sign in with ana@sophia\.test/)).toBeVisible()
  const line = page.locator('.signin-legal')
  await expect(line).toHaveText('By continuing you agree to the Terms and acknowledge the Privacy notice.')
  await expect(line.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms')
  await expect(line.getByRole('link', { name: 'Privacy notice' })).toHaveAttribute('href', '/privacy')
  // Nothing was sent to read it: the page only asked for the preview.
  expect(await asked(page)).toEqual(['/api/v1/join/preview'])
})

test('join · a knock waits, by name, until someone lets them in; then the room', async ({ page }) => {
  await page.goto('/join.html')
  await knockAs(page, 'Ana Ruiz')
  await expect(page.getByRole('heading', { name: 'Waiting to be let in, Ana Ruiz' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Stop waiting' })).toBeVisible()
  await page.evaluate(() => window.joinFixture?.answer('admit'))
  await expect(page.getByText('You’ve been let in')).toBeVisible({ timeout: 8000 })
  expect(await asked(page)).toContain('/api/v1/join/knock')
  // In: Join asks for the room's token and the call starts.
  await page.getByRole('button', { name: 'Join the room' }).click()
  await expect.poll(async () => (await asked(page)).some((p) => p.endsWith('/room-token'))).toBe(true)
})

test('join · while waiting her light breathes as at the door; let in, it forms the mark, then the room (guest-light-opens.md)', async ({
  page,
}) => {
  await page.goto('/join.html')
  await knockAs(page, 'Ana Ruiz')
  const light = page.locator('.screen .light')
  await expect(page.getByRole('heading', { name: 'Waiting to be let in, Ana Ruiz' })).toBeVisible()
  await expect(light).toHaveAttribute('data-waiting', '')
  await expect(light).not.toHaveAttribute('data-mark')
  await page.evaluate(() => window.joinFixture?.answer('admit'))
  // The same screen: the light carries on, no longer waiting, and the mark forms where it rests.
  await expect(page.getByRole('heading', { name: 'You’ve been let in' })).toBeVisible({ timeout: 8000 })
  await expect(light).toHaveAttribute('data-mark', /\d+ \d+ \d+/)
  await expect(light).not.toHaveAttribute('data-waiting')
  await expect(page.locator('.screen .threshold')).toBeVisible()
  await expect(page).toHaveTitle('You’re let in · Sophia')
  // Then the room.
  await expect(page.getByRole('button', { name: 'Join the room' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'You’ve been let in' })).toHaveCount(0)
})

test('join · not let in this time: it says so, and offers to ask again', async ({ page }) => {
  await page.goto('/join.html?answer=deny')
  await knockAs(page, 'Ana Ruiz')
  await expect(page.getByRole('heading', { name: 'Not this time' })).toBeVisible({ timeout: 8000 })
  await expect(page.getByRole('button', { name: /Ask again/ })).toBeVisible()
})

test('join · blocked: it says they can’t join, with no door left to try', async ({ page }) => {
  await page.goto('/join.html?answer=block')
  await knockAs(page, 'Ana Ruiz')
  await expect(page.getByRole('heading', { name: 'You can’t join this room' })).toBeVisible({ timeout: 8000 })
  await expect(page.getByRole('button', { name: /Ask again|Ask to come in|Try again/ })).toHaveCount(0)
})

test('join · the wait says how long from a minute on, and who sees the knock after two (guest-wait-says-more.md)', async ({
  page,
}) => {
  await page.clock.install()
  await page.goto('/join.html?session=1')
  await knockAs(page, 'Ana Ruiz')
  await expect(page.getByRole('heading', { name: 'Waiting to be let in, Ana Ruiz' })).toBeVisible()
  const waited = page.locator('.join-waited')
  const noAnswer = page.getByText('No answer yet. Members see your knock when they open the project.')
  await expect(waited).toHaveCount(0)
  await expect(noAnswer).toHaveCount(0)
  // The project in the text's ink, not in quotes; the one way out, a press of the kit.
  await expect(page.locator('.join-place')).toHaveText('Fixture project')
  await expect(page.getByRole('button', { name: 'Stop waiting' })).toHaveClass(/\bpill\b/)
  await page.clock.fastForward('01:05')
  await expect(waited).toHaveText('Waiting · 1 min')
  await expect(noAnswer).toHaveCount(0)
  await page.clock.fastForward('01:00')
  await expect(waited).toHaveText('Waiting · 2 min')
  await expect(noAnswer).toBeVisible()
  // Read before the title, as it is seen.
  const order = await page.locator('.screen-body').evaluate((body) => [...body.children].map((el) => el.tagName))
  expect(order.slice(0, 2)).toEqual(['P', 'H1'])
})

test('join · a session the invitation names is said under it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/join.html?session=1')
  const line = page.locator('.join-session')
  await expect(line).toContainText('Pilot review')
  // Today needs no saying beside its hours; when it starts is set apart, in the text's ink (guest-wait-says-more.md).
  await expect(line).not.toContainText('Today')
  await expect(line.locator('.join-session-when')).toHaveText(/^starts in /)
  // A sentence on one line: not the capitals of a label.
  await expect(line).toHaveCSS('text-transform', 'none')
  const lines = await line.evaluate((el) =>
    Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)),
  )
  expect(lines).toBe(1)
})

test('join · Accept refused for another address: the error, then sign out as that address or go home (demo-findings-1 #10)', async ({
  page,
}) => {
  await page.goto('/join.html?kind=member&signed=outsider&accept=other')
  await page.getByRole('button', { name: 'Accept and open the project' }).click()
  // Said as the sign-in check says it before Accept, not in the API's words (review P3-5).
  await expect(page.getByRole('alert')).toHaveText(
    'This invitation is for ana@sophia.test; you’re signed in as outsider@sophia.test.',
  )
  // Accept would only fail again: the way on is the sign-out the Supabase branch offers, and home.
  await expect(page.getByRole('button', { name: 'Accept and open the project' })).toHaveCount(0)
  // It takes the focus Accept had: never left on the page.
  await expect(page.getByRole('button', { name: 'Sign out and continue as ana@sophia.test' })).toBeFocused()
  await expect(page.getByRole('link', { name: 'Go to Sophia' })).toHaveAttribute('href', '/')
  await page.getByRole('button', { name: 'Sign out and continue as ana@sophia.test' }).click()
  await expect.poll(() => page.evaluate(() => window.joinFixture?.signedOut)).toBe(1)
})

test('join · Accept that fails for any other reason keeps Accept and offers the way home (demo-findings-1 #10)', async ({
  page,
}) => {
  await page.goto('/join.html?kind=member&signed=outsider&accept=down')
  await page.getByRole('button', { name: 'Accept and open the project' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Accept and open the project' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Go to Sophia' })).toHaveAttribute('href', '/')
  await expect(page.getByRole('button', { name: /^Sign out/ })).toHaveCount(0)
})
