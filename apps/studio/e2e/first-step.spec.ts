// A new project's first step (docs/plans/first-step.md): Sophia's line says to tell her what the project is for, by
// voice («Talk it through») or in writing («Write to Sophia»); once the call begins, or anything is recorded, it goes.
import { expect, test, type Page } from '@playwright/test'

test('first step · a new project says to tell Sophia what it is for, with both ways', async ({ page }) => {
  await page.goto('/room.html?fresh=1')
  const stage = page.getByRole('region', { name: 'Project room' })
  await expect(stage).toContainText('A new project')
  await expect(stage).toContainText('Start by telling Sophia what it’s for.')
  await stage.getByRole('button', { name: 'Write to Sophia' }).click()
  // Out of the call, the chat's way in says it joins the room, and what that means (chat-start-says-join.md).
  const join = page.getByRole('button', { name: 'Join in text to chat with Sophia' })
  await expect(join).toBeVisible()
  await expect(join).toHaveAccessibleDescription('Others see you in the room. Your microphone stays off.')
})

test('first step · «Talk it through» joins the room, and the step goes', async ({ page }) => {
  await page.goto('/room.html?fresh=1')
  const stage = page.getByRole('region', { name: 'Project room' })
  await stage.getByRole('button', { name: 'Talk it through' }).click()
  await expect(stage).not.toContainText('A new project')
  await expect(stage.getByRole('button', { name: 'Talk it through' })).toHaveCount(0)
})

test('first step · a project with records says the room is ready', async ({ page }) => {
  await page.goto('/room.html')
  const stage = page.getByRole('region', { name: 'Project room' })
  await expect(stage).toContainText('The room is ready')
  await expect(stage).not.toContainText('A new project')
})

// «Write to Sophia» puts the focus on her way in (write-to-sophia-focus.md, Davide on #629): not on the room's bar,
// where the next words would go to the members. Joining stays one press of its own, on the button that says it joins.
const joinIn = (page: Page) => page.getByRole('button', { name: 'Join in text to chat with Sophia' })
const roomBar = (page: Page) => page.locator('#converse-draft')
const writeTo = (page: Page) =>
  page.getByRole('region', { name: 'Project room' }).getByRole('button', { name: 'Write to Sophia' })

test('first step · «Write to Sophia» focuses her way in, not the room’s bar; Enter there opens her field, nothing said', async ({
  page,
}) => {
  await page.goto('/room.html?fresh=1')
  await writeTo(page).click()
  await expect(joinIn(page)).toBeFocused()
  await expect(roomBar(page)).toHaveAttribute('placeholder', 'Message the room…')
  await expect(roomBar(page)).not.toBeFocused()
  const said = await page.locator('.discussion > li').count()
  await page.keyboard.press('Enter')
  await expect(roomBar(page)).toHaveAttribute('placeholder', 'Message Sophia…')
  await expect(roomBar(page)).toBeFocused()
  await expect(roomBar(page)).toHaveValue('')
  await expect(page.locator('.discussion > li')).toHaveCount(said)
})

test('first step · by keyboard: Enter on «Write to Sophia» focuses her way in; the same Enter held joins nothing', async ({
  page,
}) => {
  await page.goto('/room.html?fresh=1')
  await writeTo(page).focus()
  await page.keyboard.down('Enter')
  await expect(joinIn(page)).toBeFocused()
  // Still held: the key repeats on the way in, and a repeat is not a press.
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await expect(joinIn(page)).toBeVisible()
  await expect(joinIn(page)).toBeFocused()
  await expect(roomBar(page)).toHaveAttribute('placeholder', 'Message the room…')
  await page.keyboard.press('Space')
  await expect(roomBar(page)).toHaveAttribute('placeholder', 'Message Sophia…')
  await expect(roomBar(page)).toBeFocused()
})

test('first step · with the chat already open, «Write to Sophia» still moves the focus to her way in', async ({
  page,
}) => {
  await page.goto('/room.html?fresh=1&panel=chat')
  await expect(roomBar(page)).toBeVisible()
  await writeTo(page).click()
  await expect(joinIn(page)).toBeFocused()
})

test('first step · the corner Chat toggle still opens on the room’s bar, never on her way in', async ({ page }) => {
  await page.goto('/room.html?fresh=1')
  await page.locator('.panel-toggles [data-panel="chat"]').click()
  await expect(roomBar(page)).toBeFocused()
  await expect(joinIn(page)).not.toBeFocused()
})

test('@phone first step · a tap on «Write to Sophia» opens the chat over the room, her way in focused and in reach', async ({
  page,
}) => {
  await page.goto('/room.html?fresh=1')
  await writeTo(page).tap()
  const join = joinIn(page)
  await expect(join).toBeFocused()
  await expect(join).toBeInViewport()
  // Nothing covers it: the point at its centre is the button itself.
  const covered = await join.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return !(at && el.contains(at))
  })
  expect(covered).toBe(false)
  await join.tap()
  await expect(roomBar(page)).toHaveAttribute('placeholder', 'Message Sophia…')
})
