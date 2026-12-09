import { expect, test, type Page } from '@playwright/test'

const PAGE = '/room.html?place=conversations&demo=1'
const form = (page: Page) => page.getByRole('form', { name: 'New conversation' })
const open = (page: Page) => page.getByRole('region', { name: 'Open conversation' })
const field = (page: Page) => open(page).getByRole('textbox', { name: 'Continue this conversation' })

async function openForm(page: Page) {
  await page
    .getByRole('region', { name: 'All conversations' })
    .getByRole('button', { name: 'New conversation' })
    .click()
  return form(page)
}

function workWrites(page: Page) {
  return page.evaluate(() =>
    (window.fixture?.served ?? []).filter((entry) => /^conversation-(message|start):/.test(entry)),
  )
}

function listReads(page: Page) {
  return page.evaluate(() => (window.fixture?.served ?? []).filter((entry) => entry === 'conversations:read').length)
}

test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => window.fixture?.unexpected ?? [])).toEqual([])
})

test('ask off · blocks Sophia by mouse and Enter, restores the intended recipient, then sends explicitly to the team', async ({
  page,
}) => {
  await page.goto(`${PAGE}&ask=calls_exhausted`)
  const recipient = open(page).getByRole('radiogroup', { name: 'Message recipient' })
  await expect(recipient).toHaveAccessibleDescription(/Visible to project members.*call limit.*grant owner/)
  await field(page).fill('Who can approve the Finch assignment?')
  const ask = open(page).getByRole('button', { name: 'Send to Sophia' })
  await expect(ask).toBeDisabled()
  await ask.dispatchEvent('click')
  await field(page).press('Enter')
  await expect(open(page).getByRole('group', { name: 'Ask Sophia in one press' })).toHaveCount(0)
  expect(await workWrites(page)).toEqual([])

  await page.reload()
  await expect(field(page)).toHaveValue('Who can approve the Finch assignment?')
  const sophia = open(page).getByRole('radio', { name: 'Message Sophia' })
  await expect(sophia).toBeChecked()
  await sophia.focus()
  await page.keyboard.press('ArrowRight')
  await expect(open(page).getByRole('radio', { name: 'Message team' })).toBeChecked()
  await expect(recipient).toHaveAccessibleDescription(
    /Visible to project members.*Sending posts to the conversation without requesting a Sophia reply/,
  )
  await field(page).press('Enter')
  await expect(open(page).getByText('Who can approve the Finch assignment?')).toBeVisible()
  expect(await workWrites(page)).toEqual(['conversation-message:Who can approve the Finch assignment?:no'])
})

test('ask off · a new conversation blocks Start until a permitted recipient is chosen', async ({ page }) => {
  await page.goto(`${PAGE}&ask=off`)
  const f = await openForm(page)
  const question = f.getByRole('textbox', { name: 'Question' })
  await question.fill('Who signs off the Finch rollout?')
  await expect(f.getByRole('button', { name: 'Start', exact: true })).toBeDisabled()
  await question.press('Enter')
  expect(await workWrites(page)).toEqual([])
  await f.getByRole('radio', { name: 'Message team' }).check()
  await question.press('Enter')
  await expect(open(page).getByRole('heading', { name: 'Who signs off the Finch rollout?' })).toBeVisible()
  expect(await workWrites(page)).toEqual(['conversation-start:Who signs off the Finch rollout?:no'])
})

test('ask off · unknown reasons remain blocked and Check reply availability reads the current list', async ({
  page,
}) => {
  await page.goto(`${PAGE}&ask=some_new_reason`)
  await expect(open(page).getByText(/reply availability couldn’t be confirmed/)).toBeVisible()
  const before = await listReads(page)
  await open(page).getByRole('button', { name: 'Check reply availability' }).click()
  await expect.poll(() => listReads(page)).toBe(before + 1)
  await expect(open(page).getByRole('button', { name: 'Send to Sophia' })).toBeDisabled()
})

test('ask off · records a once-ready message and identifies the blocked reply separately', async ({ page }) => {
  await page.goto('/room.html?place=conversations&conversations=1&allowance=runsOut')
  await expect(open(page).getByText(/Requests a reply from Sophia/)).toBeVisible()
  await field(page).fill('Can we still ask her?')
  await field(page).press('Enter')
  const row = open(page).getByRole('listitem').filter({ hasText: 'Can we still ask her?' })
  await expect(row.getByText('Message saved to the project.')).toBeVisible()
  await expect(row.getByText(/she didn’t answer this/)).toBeVisible()
  await expect(open(page).getByText(/call limit was reached/)).toBeVisible()
  await expect(open(page).getByRole('radio', { name: 'Message Sophia' })).toBeChecked()
  expect(await workWrites(page)).toEqual(['conversation-message:Can we still ask her?:yes'])
})

test('ask off · the hosted reason is legible on a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${PAGE}&ask=runtime_unavailable`)
  await page
    .getByRole('region', { name: 'All conversations' })
    .getByRole('button', { name: /Short or long briefs/ })
    .click()
  await expect(open(page).getByRole('radiogroup', { name: 'Message recipient' })).toHaveAccessibleDescription(
    /Visible to project members.*Sophia can’t be reached right now/,
  )
  await expect(open(page).getByRole('button', { name: 'Check reply availability' })).toBeInViewport()
  expect(await open(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test('ask off · a lost receipt keeps its original Sophia request held when readiness changes', async ({ page }) => {
  await page.goto('/room.html?place=conversations&conversations=1&allowance=runsOut&send=lost')
  await expect(open(page).getByText(/Requests a reply from Sophia/)).toBeVisible()
  await field(page).fill('Does Finch have a designated approver?')
  await field(page).press('Enter')
  await expect(open(page).getByText(/Not confirmed\. Retry when the original destination is available/)).toBeVisible()
  await expect(open(page).getByRole('button', { name: 'Send original request again' })).toBeDisabled()
  await expect(open(page).getByRole('radio', { name: 'Message team' })).toBeDisabled()
  await field(page).press('Enter')
  expect(await workWrites(page)).toEqual(['conversation-message:Does Finch have a designated approver?:yes'])
})
