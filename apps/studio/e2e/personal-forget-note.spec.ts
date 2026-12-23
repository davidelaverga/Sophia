import { expect, test, type Page } from '@playwright/test'

// A note kept can be forgotten later (docs/plans/personal-forget-note.md), and its words go from the conversation too
// (docs/plans/personal-forget-words.md): beside Carry, Forget shows first which messages go with it, and the focus
// goes on to the next note. The notice's Undo only takes the note back. Every note here is synthetic.

const PAGE = '/personal.html?notes=open&ready=1&many=1'
const FIRST = 'Start the deck from one number I trust'
const SAID = 'The numbers. I’m not sure they hold.'
const ANSWERED = 'Then start there, with one number you trust.'
const panel = (page: Page) => page.locator('#c-notes')
const forgotten = (page: Page) => page.evaluate(() => [...(window.personalFixture?.forgotten ?? [])])
const note = (page: Page, words: string) => panel(page).locator('.c2-t', { hasText: words })
const talk = (page: Page) => page.locator('.c3-convo')

test('notes · Forget shows the messages that go; confirmed, they go with the note, and the focus goes to the next one', async ({
  page,
}) => {
  await page.goto(PAGE)
  const first = note(page, FIRST)
  await expect(talk(page)).toContainText(SAID)
  await first.getByRole('button', { name: 'Forget' }).click()
  // It asks, the focus on the safe answer, with each message that goes.
  await expect(first).toContainText('This note is erased for good, and so are these 2 messages:')
  await expect(first).toContainText('Other messages that mention it may stay.')
  await expect(first.getByRole('listitem')).toHaveCount(2)
  await expect(first.getByRole('listitem').first()).toContainText(SAID)
  await expect(first.getByRole('listitem').last()).toContainText(ANSWERED)
  await expect(first.getByRole('button', { name: 'Keep it' })).toBeFocused()
  await first.getByRole('button', { name: 'Keep it' }).click()
  expect(await forgotten(page)).toEqual([])
  await expect(talk(page)).toContainText(SAID)
  // Asked again and confirmed.
  await first.getByRole('button', { name: 'Forget' }).click()
  await first.getByRole('button', { name: 'Forget it' }).click()
  await expect(note(page, FIRST)).toHaveCount(0)
  await expect(talk(page)).not.toContainText(SAID)
  await expect(talk(page)).not.toContainText(ANSWERED)
  expect(await forgotten(page)).toEqual(['note-1'])
  expect(await page.evaluate(() => window.personalFixture?.toasts.at(-1))).toBe('Forgotten')
  await expect(panel(page).locator('.c2-t').first().getByRole('button', { name: 'Carry' })).toBeFocused()
})

test('notes · a note no message repeats says so', async ({ page }) => {
  await page.goto(PAGE)
  const second = note(page, 'Ask finance for the March close')
  await second.getByRole('button', { name: 'Forget' }).click()
  await expect(second).toContainText('This note is erased for good. No message repeats it.')
  await expect(second.getByRole('listitem')).toHaveCount(0)
  await second.getByRole('button', { name: 'Forget it' }).click()
  await expect(second).toHaveCount(0)
  await expect(talk(page)).toContainText(SAID)
})

for (const [when, param, says] of [
  ['while Sophia is writing', 'forgetWriting', 'Sophia is writing. You can forget it once she’s done.'],
  ['when the check gets no answer', 'forgetCheckFails', 'Couldn’t check what goes with it'],
] as const) {
  test(`notes · nothing can be forgotten ${when}; Check again reads it again`, async ({ page }) => {
    await page.goto(`${PAGE}&${param}=1`)
    const first = note(page, FIRST)
    await first.getByRole('button', { name: 'Forget' }).click()
    await expect(first).toContainText(says)
    await expect(first.getByRole('button', { name: 'Forget it' })).toBeDisabled()
    await first.getByRole('button', { name: 'Check again' }).click()
    // It goes as it checks: the focus is on the safe answer, never on the page.
    await expect(first.getByRole('button', { name: 'Keep it' })).toBeFocused()
    await expect(first.getByRole('listitem')).toHaveCount(2)
    await expect(first.getByRole('button', { name: 'Forget it' })).toBeEnabled()
  })
}

test('notes · Forget takes the place of an open Carry, and another note that says the same is named', async ({
  page,
}) => {
  await page.goto(PAGE)
  const first = note(page, FIRST)
  await panel(page).getByRole('textbox', { name: 'Write a note' }).fill(FIRST.toUpperCase())
  await panel(page).getByRole('textbox', { name: 'Write a note' }).press('Enter')
  await first.last().getByRole('button', { name: 'Carry' }).click()
  await expect(page.getByRole('button', { name: 'Keep here' })).toBeVisible()
  await first.last().getByRole('button', { name: 'Forget' }).click()
  await expect(page.getByRole('button', { name: 'Keep here' })).toHaveCount(0)
  await expect(first.last().getByRole('button', { name: 'Keep it' })).toBeFocused()
  await expect(first.last()).toContainText('Your other note that says the same stays.')
})

test('notes · Undo on a note just kept takes the note back and forgets no message', async ({ page }) => {
  await page.goto(PAGE)
  await panel(page).getByRole('textbox', { name: 'Write a note' }).fill('Call the venue')
  await panel(page).getByRole('textbox', { name: 'Write a note' }).press('Enter')
  await expect(note(page, 'Call the venue')).toHaveCount(1)
  await page.evaluate(() => window.personalFixture?.undo?.())
  await expect(note(page, 'Call the venue')).toHaveCount(0)
  expect(await page.evaluate(() => window.personalFixture?.undone.length)).toBe(1)
  expect(await forgotten(page)).toEqual([])
  await expect(talk(page)).toContainText(SAID)
})

test('notes · the last note forgotten leaves the notes saying none are kept', async ({ page }) => {
  await page.goto('/personal.html?notes=open&ready=1')
  const only = note(page, FIRST)
  await only.getByRole('button', { name: 'Forget' }).click()
  await only.getByRole('button', { name: 'Forget it' }).click()
  await expect(panel(page).locator('.c2-t')).toHaveCount(0)
  await expect(panel(page).locator('.ps-empty')).toBeVisible()
})
