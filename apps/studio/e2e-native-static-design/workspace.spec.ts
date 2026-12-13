import { expect, test, type Locator, type Page } from '@playwright/test'
import type { ReportSource } from '@sophia/contracts'
import { wireList } from '../fixtures/conversation-wire.ts'
import { briefText, draft, finch, newTerms, oldTerms, reviewPath, title } from './finch.ts'
import { revisionFixture } from './revision-fixture.ts'

const workspace = (page: Page) => page.getByRole('region', { name: 'Native static design' })
const confirm = (page: Page) => workspace(page).getByRole('checkbox', { name: 'Use these design terms' })
const start = (page: Page) => workspace(page).getByRole('button', { name: 'Start static design' })
const stage = (page: Page) => page.getByRole('region', { name: 'Project room' })

async function openBrief(page: Page, recovered = false) {
  const toggle = page.locator('.panel-toggles [data-panel="brief"]')
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click()
  const name = recovered ? 'Design workspace' : 'Design from Brief'
  await workspace(page).getByRole('button', { name, exact: true }).click()
}

async function accept(page: Page) {
  await confirm(page).focus()
  await page.keyboard.press('Space')
  await start(page).focus()
  await page.keyboard.press('Enter')
}

test('holds work when no resource qualifies or the terms name another Brief', async ({ page }) => {
  const state = await finch(page, { unavailable: true })
  await page.goto(reviewPath)
  await openBrief(page)
  await expect(workspace(page).getByText('No qualified design resource is available.')).toBeVisible()
  await expect(start(page)).toHaveCount(0)
  state.unavailable = false
  state.mismatchedBrief = true
  await workspace(page).getByRole('button', { name: 'Check design resources' }).click()
  await expect(workspace(page).getByText('The accepted Brief changed.', { exact: false })).toBeVisible()
  await expect(start(page)).toHaveCount(0)
  expect(state.attempts).toEqual([])
})

test('confirms exact terms again after the cap changes and restores an unanswered request after reload', async ({
  page,
}, testInfo) => {
  const state = await finch(page)
  await page.goto(reviewPath)
  const room = stage(page)
  await room.evaluate((node) => node.setAttribute('data-native-design-room', 'same room'))
  await openBrief(page)
  await expect(workspace(page).getByText(briefText, { exact: false })).toBeVisible()
  await expect(workspace(page).getByText('USD 1.00')).toBeVisible()
  await expect(workspace(page).getByText('Fictional Sophia project allocation')).toBeVisible()
  await expect(start(page)).toBeDisabled()
  state.updated = true
  await accept(page)
  await expect(workspace(page).getByRole('alert')).toContainText('The design terms changed.')
  await expect(workspace(page).getByText('USD 3.00')).toBeVisible()
  await expect(start(page)).toBeDisabled()
  expect(state.saved).toBeNull()
  expect(state.attempts).toHaveLength(1)
  expect(state.attempts[0]?.body).toMatchObject({ termsId: oldTerms })
  await page.screenshot({ path: testInfo.outputPath('changed-terms.png') })

  state.loseReply = true
  await accept(page)
  await expect(workspace(page).getByText('Not confirmed.', { exact: true })).toBeVisible()
  await expect(room).toHaveAttribute('data-native-design-room', 'same room')
  await page.reload()
  await openBrief(page, true)
  await expect(start(page)).toHaveCount(0)
  await expect(workspace(page).getByText('Not confirmed.', { exact: true })).toBeVisible()
  await workspace(page).getByRole('button', { name: 'Check original request' }).click()
  await expect(workspace(page).getByText('The accepted request is queued.')).toBeVisible()
  expect(state.attempts).toHaveLength(3)
  expect(state.attempts[1]).toEqual(state.attempts[2])
  expect(state.attempts[1]?.body).toMatchObject({ termsId: newTerms })
  await page.getByRole('tab', { name: 'Chat', exact: true }).click()
  await expect(page.getByRole('complementary', { name: 'Chat', exact: true })).toBeVisible()
  await page.getByRole('tab', { name: 'Brief', exact: true }).click()
  await expect(workspace(page).getByText('The accepted request is queued.')).toBeVisible()
  expect(state.attempts).toHaveLength(3)
})

async function preview(page: Page) {
  await workspace(page).getByRole('button', { name: 'Read static preview' }).click()
  const frame = workspace(page).locator('iframe.report-html-frame')
  await expect(frame).toHaveAttribute('sandbox', '')
  return frame.contentFrame()
}

async function feedback(page: Page, version: number) {
  await workspace(page).getByText(`Draft feedback for version ${version}`, { exact: true }).click()
  return workspace(page).getByRole('textbox', { name: 'Change to make' })
}

test('reads checked Finch HTML and keeps the original B1 draft after viewing the retained B2 version', async ({
  page,
}, testInfo) => {
  const state = await finch(page, { updated: true, published: true })
  await page.goto(reviewPath)
  await openBrief(page)
  await accept(page)
  await expect(workspace(page).getByRole('heading', { name: title })).toBeVisible()
  const html = await preview(page)
  await expect(html.getByRole('heading', { name: 'A · Shore queue first' })).toBeVisible()
  await expect(html.getByText('B1: A vessel team member acknowledges first.', { exact: false })).toBeVisible()
  const b1 = await feedback(page, 2)
  await workspace(page)
    .getByRole('combobox', { name: 'Section', exact: true })
    .selectOption({ label: 'Vessel handover' })
  await b1.fill(draft)
  await expect(workspace(page).getByText('Unsent draft. Native revision sending is unavailable.')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('finch-b1-feedback.png') })

  const selector = workspace(page).getByLabel('Displayed version')
  await selector.selectOption({ label: 'Version 3' })
  await expect(html.getByText(`B2: ${draft}`)).toBeVisible()
  await expect(await feedback(page, 3)).toHaveValue('')
  await selector.selectOption({ label: 'Version 2' })
  await page.reload()
  await openBrief(page, true)
  await expect(selector.locator('option:checked')).toHaveText('Version 2')
  await preview(page)
  await expect(await feedback(page, 2)).toHaveValue(draft)
  await expect(
    workspace(page).getByRole('combobox', { name: 'Section', exact: true }).locator('option:checked'),
  ).toHaveText('Vessel handover')
  const olderId = await selector.locator('option:checked').getAttribute('value')
  await workspace(page).getByRole('button', { name: 'Version history and comparison' }).click()
  await expect(page.getByRole('complementary', { name: title })).toBeVisible()
  expect(new URL(page.url()).searchParams.get('version')).toBe(olderId)
  expect(state.attempts).toHaveLength(1)
})

test('holds dispatch when the original request cannot be stored before sending', async ({ page }) => {
  const state = await finch(page)
  await page.addInitScript(() => {
    const save: unknown = Reflect.get(Storage.prototype, 'setItem')
    if (typeof save !== 'function') throw new Error('Storage unavailable')
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('sophia.held.v1:') && key.includes('native-static-design'))
        throw new DOMException('Storage blocked')
      Reflect.apply(save, this, [key, value])
    }
  })
  await page.goto(reviewPath)
  await openBrief(page)
  await accept(page)
  await expect(workspace(page).getByRole('alert')).toContainText('Starting work is held.')
  expect(state.attempts).toEqual([])
})

test('dismisses only an acknowledged unavailable receipt after authoritative withdrawal', async ({ page }) => {
  const state = await finch(page)
  await page.goto(reviewPath)
  await openBrief(page)
  await accept(page)
  await expect(workspace(page).getByText('The accepted request is queued.')).toBeVisible()
  const originalReads = state.preflights
  const original = state.saved?.id
  expect(original).toBeTruthy()
  state.updated = true
  state.replacementBrief = true
  state.receiptFailure = 'temporary'
  await page.reload()
  await openBrief(page, true)
  const dismiss = workspace(page).getByRole('button', { name: 'Dismiss unavailable receipt' })
  const retry = workspace(page).getByRole('button', { name: 'Check again' })
  const unavailable = workspace(page).getByText('The design receipt is unavailable.')
  await expect(unavailable).toBeVisible()
  await expect(dismiss).toHaveCount(0)

  for (const failure of ['forbidden', 'missing', 'other-invalid'] as const) {
    state.receiptFailure = failure
    const checked = page.waitForResponse((response) => response.url().endsWith(`/native-static-designs/${original}`))
    await retry.click()
    await checked
    await expect(unavailable).toBeVisible()
    await expect(dismiss).toHaveCount(0)
  }
  expect(state.preflights).toBe(originalReads)
  expect(state.attempts).toHaveLength(1)

  state.receiptFailure = 'withdrawn'
  await retry.click()
  await expect(dismiss).toBeVisible()
  await page.reload()
  await openBrief(page, true)
  await expect(dismiss).toBeVisible()
  expect(state.preflights).toBe(originalReads)
  await dismiss.focus()
  await page.keyboard.press('Enter')
  await expect(workspace(page).getByRole('button', { name: 'Design from Brief', exact: true })).toBeFocused()
  await expect(workspace(page).getByText('Fictional Finch replacement Brief', { exact: false })).toBeVisible()
  await expect(workspace(page).getByText('USD 3.00')).toBeVisible()
  await expect(start(page)).toBeDisabled()
  await expect(confirm(page)).not.toBeChecked()
  expect(state.attempts).toHaveLength(1)
  expect(state.preflights).toBe(originalReads + 1)
})

test('gives the exact static version reading space and keeps the Room a keyboard action away', async ({ page }) => {
  await finch(page, { published: true })
  await page.goto(reviewPath)
  await openBrief(page)
  await accept(page)

  const room = page.locator('.panel-toggles [data-panel="brief"]')
  const launch = workspace(page).getByRole('button', { name: 'Read static preview' })
  await launch.focus()
  await page.keyboard.press('Enter')
  const pane = workspace(page).locator('iframe.report-html-frame')
  const frame = pane.contentFrame()
  await expect(frame.getByRole('heading', { name: 'A · Shore queue first' })).toBeVisible()
  await expect(workspace(page).getByLabel('Displayed version')).toHaveValue('00000000-0000-4000-8000-000000000105')
  const back = workspace(page).getByRole('button', { name: 'Back to Brief' })
  await expect(back).toBeFocused()
  const viewport = page.viewportSize()
  if (!viewport) throw new Error('test needs a known width')
  const bounds = await pane.boundingBox()
  if (!bounds) throw new Error('checked preview must have a box')
  expect(bounds.width).toBeGreaterThanOrEqual(viewport.width > 760 ? 540 : 340)
  expect(bounds.y).toBeLessThan(320)
  expect(bounds.height).toBeGreaterThan(500)

  await page.keyboard.press('Enter')
  await expect(launch).toBeFocused()
  await expect(pane).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(pane).toBeVisible()
  const showRoom = page.getByRole('button', { name: 'Show Sophia’s room' })
  await expect(showRoom).toBeVisible()
  await showRoom.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('complementary', { name: 'Brief', exact: true })).toBeHidden()
  await expect(room).toBeFocused()
  await expect(stage(page)).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(pane).toBeVisible()
  await expect(workspace(page).getByLabel('Displayed version')).toHaveValue('00000000-0000-4000-8000-000000000105')
})

test('returns by keyboard from the phone Room to the earlier exact preview after a newer version arrives', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'The desktop room stays beside the preview.')
  const state = await finch(page, { published: true, laterVisible: false })
  await page.goto(reviewPath)
  await openBrief(page)
  await accept(page)

  const design = workspace(page)
  const html = await preview(page)
  await expect(html.getByText('B1: A vessel team member acknowledges first.', { exact: false })).toBeVisible()
  const selected = design.getByLabel('Displayed version')
  const originalId = '00000000-0000-4000-8000-000000000105'
  await expect(selected).toHaveValue(originalId)
  await expect(selected.locator('option')).toHaveCount(1)
  const words = await feedback(page, 2)
  const section = design.getByRole('combobox', { name: 'Section', exact: true })
  await section.selectOption({ label: 'Vessel handover' })
  await words.fill(draft)

  await page.getByRole('button', { name: 'Show Sophia’s room', exact: true }).press('Enter')
  const resume = stage(page).getByRole('button', { name: 'Back to preview · v2', exact: true })
  await expect(resume).toHaveText('Back to preview · v2')
  await expect(resume).toBeFocused()
  await page.screenshot({ path: testInfo.outputPath('room-back-to-preview-v2.png') })

  state.laterVisible = true
  const versions = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/versions') && response.status() === 200,
  )
  await page.keyboard.press('Enter')
  expect(await (await versions).json()).toMatchObject([{ versionNumber: 3 }, { versionNumber: 2 }])
  await expect(selected).toHaveValue(originalId)
  await expect(html.getByText('B1: A vessel team member acknowledges first.', { exact: false })).toBeVisible()
  await expect(await feedback(page, 2)).toHaveValue(draft)
  await expect(section.locator('option:checked')).toHaveText('Vessel handover')
  await page.screenshot({ path: testInfo.outputPath('restored-v2-unsent-feedback.png') })

  await selected.selectOption({ label: 'Version 3' })
  await expect(html.getByText(`B2: ${draft}`)).toBeVisible()
  await expect(await feedback(page, 3)).toHaveValue('')
  await expect(section).toHaveValue('')
  await page.getByRole('button', { name: 'Show Sophia’s room', exact: true }).press('Enter')
  await expect(stage(page).getByRole('button', { name: 'Back to preview · v3', exact: true })).toBeFocused()
  expect(state.attempts).toHaveLength(1)
})

test('Escape after a refused phone Room return leaves the ordinary Brief control', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'The Room return is specific to the phone.')
  const state = await finch(page, { published: true })
  await page.goto(reviewPath)
  await openBrief(page)
  await accept(page)

  const design = workspace(page)
  const html = await preview(page)
  await design.getByLabel('Displayed version').selectOption({ label: 'Version 3' })
  await expect(html.getByText(`B2: ${draft}`)).toBeVisible()
  const words = await feedback(page, 3)
  await design.getByRole('combobox', { name: 'Section', exact: true }).selectOption({ label: 'Vessel handover' })
  await words.fill('Keep the original vessel entry visible.')
  await page.getByRole('button', { name: 'Show Sophia’s room', exact: true }).press('Enter')
  await expect(stage(page).getByRole('button', { name: 'Back to preview · v3', exact: true })).toBeFocused()

  state.receiptFailure = 'forbidden'
  const denial = page.waitForResponse(
    (response) => response.request().method() === 'GET' && response.url().includes('/native-static-designs/'),
  )
  await page.keyboard.press('Enter')
  expect((await denial).status()).toBe(403)
  await expect(design.getByText('The design receipt is unavailable.')).toBeVisible()
  await expect(design.locator('iframe')).toHaveCount(0)
  await expect(words).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('current-receipt-refused.png') })

  await page.getByRole('tab', { name: 'Brief', exact: true }).focus()
  await page.keyboard.press('Escape')
  await expect(stage(page).getByRole('button', { name: 'Brief', exact: true })).toBeFocused()
  await expect(stage(page).getByRole('button', { name: /^Back to preview/ })).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('room-after-refused-return-escape.png') })
  expect(state.attempts).toHaveLength(1)
})

test('credits only retained sources of the chosen design version and opens that exact Sources tab', async ({
  page,
}, testInfo) => {
  const b1 = '00000000-0000-4000-8000-000000000105'
  const later = '00000000-0000-4000-8000-000000000104'
  const input: ReportSource = {
    sourceId: '00000000-0000-4000-8000-000000000108',
    kind: 'input',
    provider: null,
    title: null,
    url: null,
    coverage: null,
    originHttpStatus: null,
    limitations: [],
    mime: 'text/markdown',
    retrievedAt: null,
  }
  const amendedInput = {
    ...input,
    sourceId: '00000000-0000-4000-8000-000000000122',
    title: 'Revised operations note',
  }
  const state = await finch(page, { published: true, sourceLists: { [b1]: [input], [later]: [amendedInput] } })
  await page.goto(reviewPath)
  await openBrief(page)
  await accept(page)
  await preview(page)
  const briefSource = workspace(page).getByRole('button', { name: 'Open cited source Accepted Brief 3' })
  await expect(briefSource).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('accepted-brief-credit.png') })

  const select = workspace(page).getByLabel('Displayed version')
  await select.selectOption(later)
  await expect(briefSource).toHaveCount(0)
  const otherSource = workspace(page).getByRole('button', { name: 'Open cited source Revised operations note' })
  await expect(otherSource).toBeVisible()
  await otherSource.click()
  const reader = page.getByRole('complementary', { name: title })
  await expect(reader).toBeVisible()
  await expect(reader.getByRole('tab', { name: 'Sources 1' })).toHaveAttribute('aria-selected', 'true')
  await expect(reader.getByText('Revised operations note')).toBeVisible()
  expect(new URL(page.url()).searchParams.get('version')).toBe(later)

  state.sourceLists = { [b1]: [input] }
  await reader.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(reader).toBeHidden()
  const briefToggle = page.locator('.panel-toggles [data-panel="brief"]')
  if ((await briefToggle.getAttribute('aria-pressed')) !== 'true') await briefToggle.click()
  await expect(select).toHaveValue(later)
  await select.selectOption(b1)
  await expect(briefSource).toBeVisible()
  await select.selectOption(later)
  await expect(workspace(page).getByText('Source unknown')).toBeVisible()
  await expect(otherSource).toHaveCount(0)
  await expect(briefSource).toHaveCount(0)
  await expect(workspace(page).getByText('Draft feedback for version 3')).toBeVisible()
})

test('keeps B1 feedback and reconciles the original confirmed revision request across reload', async ({
  page,
}, testInfo) => {
  const { base, state } = await revisionFixture(page)
  const design = workspace(page)
  const check = design.getByRole('button', { name: 'Check revision terms' })
  const confirmRevision = design.getByRole('checkbox', { name: 'Use these revision terms' })
  const startRevision = design.getByRole('button', { name: 'Start static revision' })
  const prior = () => feedback(page, 2)
  await page.goto(reviewPath)
  await openBrief(page)
  await accept(page)
  await preview(page)
  const field = await prior()
  await design.getByRole('combobox', { name: 'Section', exact: true }).selectOption({ label: 'Vessel handover' })
  await field.fill(draft)
  await design.getByRole('button', { name: 'Save feedback', exact: true }).click()
  await expect(design.getByRole('paragraph').filter({ hasText: draft })).toHaveText(draft)
  await expect(field).toHaveValue('')
  expect(state.saves).toHaveLength(1)
  expect(state.starts).toHaveLength(0)
  await expect(check).toHaveCount(0)

  base.replacementBrief = true
  await page.reload()
  await openBrief(page, true)
  await preview(page)
  await prior()
  await expect(design.getByRole('paragraph').filter({ hasText: draft })).toHaveText(draft)
  await check.click()
  await expect(design.getByText(/USD 1.500000 cap/)).toBeVisible()
  await expect(startRevision).toBeDisabled()
  await confirmRevision.check()
  state.changed = true
  await startRevision.click()
  await expect(design.getByText('The revision terms changed. Check them again.')).toBeVisible()
  expect(state.receipt).toBeNull()
  await check.click()
  await expect(design.getByText(/USD 3.500000 cap/)).toBeVisible()
  await expect(confirmRevision).not.toBeChecked()
  await page.screenshot({ path: testInfo.outputPath('confirmed-terms-required.png') })

  state.loseReply = true
  await confirmRevision.check()
  await startRevision.click()
  await expect(design.getByText('Not confirmed.', { exact: true })).toBeVisible()
  await page.reload()
  await openBrief(page, true)
  await preview(page)
  await prior()
  await design.getByRole('button', { name: 'Check original revision request' }).click()
  await expect(design.getByText('Revision · The accepted request is queued.')).toBeVisible()
  expect(state.starts).toHaveLength(3)
  expect(state.starts[1]).toEqual(state.starts[2])
  await expect(design.getByLabel('Displayed version').locator('option')).toHaveCount(1)
  await showPublishedRevision(page, state, testInfo.outputPath('revision-published-while-viewing-b1.png'))
})

async function showPublishedRevision(
  page: Page,
  state: Awaited<ReturnType<typeof revisionFixture>>['state'],
  screenshot: string,
) {
  state.published = true
  await page.reload()
  await openBrief(page, true)
  const document = await preview(page)
  await feedback(page, 2)
  const design = workspace(page)
  const stillOnB1 = design.getByText('Revision published. You’re still viewing version 2.')
  const select = design.getByLabel('Displayed version')
  await expect(select.locator('option:checked')).toHaveText('Version 2')
  await expect(stillOnB1).toBeVisible()
  await expect(design.getByRole('button', { name: 'Clear this revision from the workspace' })).toHaveCount(0)
  await stillOnB1.scrollIntoViewIfNeeded()
  await page.screenshot({ path: screenshot })
  await select.selectOption({ label: 'Version 3' })
  await expect(document.getByText(`B2: ${draft}`)).toBeVisible()
  await expect(design.getByLabel('Saved feedback')).toHaveCount(0)
  await expect(stillOnB1).toHaveCount(0)
  await select.selectOption({ label: 'Version 2' })
  await feedback(page, 2)
  await expect(stillOnB1).toBeVisible()
  await expect(design.getByRole('paragraph').filter({ hasText: draft })).toHaveText(draft)
  expect(state.saves).toHaveLength(1)
  expect(state.starts).toHaveLength(3)
}

const clearRevision = (page: Page) =>
  workspace(page).getByRole('button', { name: 'Clear this revision from the workspace' })

async function openActiveRevision(page: Page) {
  const setup = await openTwoSavedComments(page)
  const { design } = setup
  await design.getByRole('button', { name: 'Check revision terms' }).click()
  await design.getByRole('checkbox', { name: 'Use these revision terms' }).check()
  await design.getByRole('button', { name: 'Start static revision' }).click()
  await expect(design.getByText('Revision · The accepted request is queued.')).toBeVisible()
  await expect(clearRevision(page)).toHaveCount(0)
  return setup
}

async function reloadActiveRevision(page: Page) {
  await page.reload()
  await openBrief(page, true)
  await preview(page)
  await feedback(page, 2)
}

for (const result of ['research-failed', 'research-unstarted', 'design-failed'] as const) {
  test(`clears the exact settled ${result} revision locally before checking fresh terms`, async ({ page }) => {
    const { state, design, second } = await openActiveRevision(page)
    const settled = state.receipt
    const newerDraft = 'Keep the alternate shore plan available for the next discussion.'
    await design.getByRole('combobox', { name: 'Section', exact: true }).selectOption('shore-first')
    await design.getByRole('textbox', { name: 'Change to make' }).fill(newerDraft)
    state.result = result
    await reloadActiveRevision(page)
    await expect(clearRevision(page)).toBeEnabled()
    await clearRevision(page).press('Enter')
    const check = design.getByRole('button', { name: 'Check revision terms' })
    const confirmTerms = design.getByRole('checkbox', { name: 'Use these revision terms' })
    const send = design.getByRole('button', { name: 'Start static revision' })
    await expect(check).toBeVisible()
    await expect(confirmTerms).toHaveCount(0)
    await expect(design.getByRole('textbox', { name: 'Change to make' })).toHaveValue(newerDraft)
    await expect(design.getByLabel('Saved feedback')).toHaveValue(second.id)
    await expect(design.getByLabel('Displayed version').locator('option:checked')).toHaveText('Version 2')
    expect(state.receipt).toEqual(settled)
    expect(state.quotes).toHaveLength(1)
    expect(state.starts).toHaveLength(1)

    await reloadActiveRevision(page)
    await expect(clearRevision(page)).toHaveCount(0)
    await expect(send).toHaveCount(0)
    expect(state.quotes).toHaveLength(1)
    expect(state.starts).toHaveLength(1)
    state.noFreshQuote = result === 'research-unstarted'
    await check.click()
    if (state.noFreshQuote) {
      await expect(design.getByText('Revision terms are unavailable.')).toBeVisible()
      await expect(send).toHaveCount(0)
    } else {
      await expect(confirmTerms).toBeVisible()
      await expect(confirmTerms).not.toBeChecked()
      await expect(send).toBeDisabled()
    }
    expect(state.quotes).toHaveLength(2)
    expect(state.starts).toHaveLength(1)
  })
}

test('holds the original revision through unknown, mismatched and refused task evidence', async ({ page }) => {
  const { state, design } = await openActiveRevision(page)
  state.result = 'research-unknown'
  await reloadActiveRevision(page)
  await expect(design.getByText('Revision · The task’s outcome is unknown.')).toBeVisible()
  await expect(clearRevision(page)).toHaveCount(0)

  state.result = 'wrong-artifact'
  await reloadActiveRevision(page)
  await expect(design.getByText('Revision · The static design wasn’t published.')).toBeVisible()
  await expect(clearRevision(page)).toHaveCount(0)

  state.result = 'research-failed'
  state.refuseTask = true
  await reloadActiveRevision(page)
  await expect(design.getByText('Revision · This design’s task status is unavailable.')).toBeVisible()
  await expect(clearRevision(page)).toHaveCount(0)

  state.refuseTask = false
  state.refuseReceipt = true
  await reloadActiveRevision(page)
  await expect(design.getByRole('button', { name: 'Check revision receipt' })).toBeVisible()
  await expect(clearRevision(page)).toHaveCount(0)
  await expect(design.getByRole('button', { name: 'Check revision terms' })).toHaveCount(0)
  expect(state.quotes).toHaveLength(1)
  expect(state.starts).toHaveLength(1)

  state.refuseReceipt = false
  await design.getByRole('button', { name: 'Check revision receipt' }).click()
  await expect(clearRevision(page)).toBeEnabled()
  expect(state.starts).toHaveLength(1)
})

async function saveFeedbackComment(design: Locator, sectionId: string, text: string) {
  await design.getByRole('combobox', { name: 'Section', exact: true }).selectOption(sectionId)
  await design.getByRole('textbox', { name: 'Change to make' }).fill(text)
  await design.getByRole('button', { name: 'Save feedback', exact: true }).click()
}

async function openTwoSavedComments(page: Page) {
  const { base, state } = await revisionFixture(page)
  const design = workspace(page)
  const picked = design.getByLabel('Saved feedback').locator('option:checked')
  await page.goto(reviewPath)
  await openBrief(page)
  await accept(page)
  await preview(page)
  const words = await feedback(page, 2)
  await saveFeedbackComment(design, 'handover', 'Keep the vessel acknowledgment visible.')
  await expect(picked).toHaveText('Vessel handover · Keep the vessel acknowledgment visible.')
  await saveFeedbackComment(design, 'shore-first', 'Move queue timing into the opening.')
  const secondText = 'A · Shore queue first · Move queue timing into the opening.'
  await expect(picked).toHaveText(secondText)
  await expect(words).toHaveValue('')

  base.replacementBrief = true
  await page.reload()
  await openBrief(page, true)
  await preview(page)
  await feedback(page, 2)
  await expect(picked).toHaveText(secondText)
  const [first, second] = [...state.keptFeedback.values()]
  if (!first || !second) throw new Error('need two verified feedback receipts')
  return { state, design, first, second }
}

for (const replay of [false, true]) {
  const phase = replay ? 'an original-key replay' : 'a delayed acknowledgment'
  test(`quotes the newest or just saved B1 feedback and keeps a later pick through ${phase}`, async ({ page }) => {
    const { state, design, first, second } = await openTwoSavedComments(page)
    const saved = design.getByLabel('Saved feedback')
    const section = design.getByRole('combobox', { name: 'Section', exact: true })
    const words = design.getByRole('textbox', { name: 'Change to make' })
    const check = design.getByRole('button', { name: 'Check revision terms' })
    const startRevision = design.getByRole('button', { name: 'Start static revision' })
    const confirmRevision = design.getByRole('checkbox', { name: 'Use these revision terms' })
    await check.click()
    await expect(confirmRevision).toBeVisible()
    expect(state.quotes.at(-1)).toMatchObject({ feedbackId: second.id })
    await confirmRevision.check()

    // Choosing an existing comment requires fresh terms. A subsequent free save selects its acknowledgment.
    await saved.selectOption(first.id)
    await expect.poll(() => state.quotes.at(-1)).toMatchObject({ feedbackId: first.id })
    await expect(confirmRevision).toBeVisible()
    await expect(confirmRevision).not.toBeChecked()
    await saveFeedbackComment(design, 'shore-first', 'Put assignment order above the notes.')
    await expect(saved.locator('option:checked')).toHaveText(
      'A · Shore queue first · Put assignment order above the notes.',
    )
    const third = [...state.keptFeedback.values()][2]
    if (!third) throw new Error('need the newly saved feedback receipt')
    await expect.poll(() => state.quotes.at(-1)).toMatchObject({ feedbackId: third.id })
    await expect(confirmRevision).toBeVisible()
    await expect(confirmRevision).not.toBeChecked()

    const release = Promise.withResolvers<void>()
    if (replay) state.loseFeedbackReply = true
    else state.feedbackGate = release.promise
    await saveFeedbackComment(design, 'handover', 'Keep the vessel handover note separate.')
    await expect.poll(() => state.saves.length).toBe(4)
    if (replay) await expect(design.getByText('Not confirmed.', { exact: true })).toBeVisible()
    else await expect(design.getByText('Saving feedback…', { exact: true })).toBeVisible()
    await saved.selectOption(first.id)
    await section.selectOption('shore-first')
    const later = 'Let the shore analyst review the assignment note.'
    await words.fill(later)
    if (replay) await design.getByRole('button', { name: 'Check original feedback' }).click()
    else release.resolve()
    await expect(design.getByRole('button', { name: 'Save feedback', exact: true })).toBeEnabled()
    await expect(saved.locator('option')).toHaveCount(4)
    expect(state.saves).toHaveLength(replay ? 5 : 4)
    if (replay) expect(state.saves[4]).toEqual(state.saves[3])
    expect(state.keptFeedback.size).toBe(4)
    await expect(saved).toHaveValue(first.id)
    await expect(words).toHaveValue(later)
    await expect(section).toHaveValue('shore-first')

    await check.click()
    await expect(confirmRevision).not.toBeChecked()
    await confirmRevision.check()
    await startRevision.click()
    await expect(design.getByText('Revision · The accepted request is queued.')).toBeVisible()
    expect(state.quotes.at(-1)).toMatchObject({ feedbackId: first.id })
    expect(state.starts).toHaveLength(1)
    expect(state.starts[0]?.body).toMatchObject({ feedbackId: first.id })
    expect(state.receipt?.target).toEqual(first.target)
    await expect(words).toHaveValue(later)
  })
}

async function reopenFeedbackFromHome(page: Page) {
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await expect(workspace(page)).toHaveCount(0)
  await page.goBack()
  await openBrief(page, true)
  await preview(page)
  await feedback(page, 2)
}

for (const replay of [false, true]) {
  const phase = replay ? 'retrying the original save' : 'receiving the delayed acknowledgment'
  test(`returns from Home with the pending feedback choice before ${phase}`, async ({ page }) => {
    await page.addInitScript(() => {
      Reflect.deleteProperty(window, 'SpeechRecognition')
    })
    const { state, design, first } = await openTwoSavedComments(page)
    const saved = design.getByLabel('Saved feedback')
    const section = design.getByRole('combobox', { name: 'Section', exact: true })
    const words = design.getByRole('textbox', { name: 'Change to make' })
    const later = 'Please leave the new assignment draft with the shore team.'
    const release = Promise.withResolvers<void>()
    if (replay) state.loseFeedbackReply = true
    else state.feedbackGate = release.promise
    await saveFeedbackComment(design, 'handover', 'Replace the vessel label for the third comment.')
    const holding = replay ? 'Not confirmed.' : 'Saving feedback…'
    await expect(design.getByText(holding, { exact: true })).toBeVisible()
    await saved.selectOption(first.id)
    await section.selectOption('shore-first')
    await words.fill(later)

    await reopenFeedbackFromHome(page)
    await expect(saved).toHaveValue(first.id)
    await expect(design.getByText(holding, { exact: true })).toBeVisible()
    if (replay) {
      state.feedbackGate = release.promise
      await design.getByRole('button', { name: 'Check original feedback' }).click()
      await expect.poll(() => state.saves.length).toBe(4)
      expect(state.saves[2]).toEqual(state.saves[3])
    }
    const refreshed = page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' && response.url().endsWith('/feedback') && response.status() === 200,
    )
    release.resolve()
    await refreshed
    await expect(saved.locator('option')).toHaveCount(3)
    await expect(saved).toHaveValue(first.id)
    await expect(section).toHaveValue('shore-first')
    await expect(words).toHaveValue(later)
    await design.getByRole('button', { name: 'Check revision terms' }).click()
    await expect(design.getByRole('checkbox', { name: 'Use these revision terms' })).toBeVisible()
    expect(state.quotes.at(-1)).toMatchObject({ feedbackId: first.id })
    expect(state.starts).toHaveLength(0)
    expect(state.saves).toHaveLength(replay ? 4 : 3)
    expect(state.keptFeedback.size).toBe(3)

    // Once that pending save is settled, an ordinary reopen defaults to the newest authorized entry.
    await reopenFeedbackFromHome(page)
    await expect(saved.locator('option:checked')).toHaveText(
      'Vessel handover · Replace the vessel label for the third comment.',
    )
    await expect(words).toHaveValue(later)
  })
}

async function fillTabStorage(page: Page) {
  const size = await page.evaluate(() => {
    let fits = 0
    let upper = 16 * 1024 * 1024
    while (fits < upper) {
      const length = Math.ceil((fits + upper) / 2)
      try {
        sessionStorage.setItem('synthetic-other-tab-state', 'x'.repeat(length))
        fits = length
      } catch (error) {
        if (!(error instanceof DOMException) || error.name !== 'QuotaExceededError') throw error
        upper = length - 1
      }
    }
    return fits
  })
  expect(size).toBeGreaterThan(0)
}

test('retains the current feedback choice when pending selection hits tab storage quota', async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'SpeechRecognition')
  })
  const { state, design, first, second } = await openTwoSavedComments(page)
  const recoverable = Promise.withResolvers<void>()
  const saved = design.getByLabel('Saved feedback')
  state.feedbackGate = recoverable.promise
  await saveFeedbackComment(design, 'handover', 'Keep the third handover label by the vessel note.')
  await expect(design.getByText('Saving feedback…', { exact: true })).toBeVisible()
  await expect(saved).toHaveValue(second.id)
  await fillTabStorage(page)
  try {
    await saved.selectOption(first.id)
    await expect(design.getByText('This tab couldn’t keep that feedback choice.')).toBeVisible()
    await expect(saved).toHaveValue(second.id)
  } finally {
    await page.evaluate(() => sessionStorage.removeItem('synthetic-other-tab-state'))
  }
  const section = design.getByRole('combobox', { name: 'Section', exact: true })
  const words = design.getByRole('textbox', { name: 'Change to make' })
  const later = 'Keep the amended shore draft intact.'
  await section.selectOption('shore-first')
  await words.fill(later)
  await reopenFeedbackFromHome(page)
  recoverable.resolve()
  const third = [...state.keptFeedback.values()][2]
  if (!third) throw new Error('need the third feedback receipt')
  await expect(saved).toHaveValue(third.id)
  await expect(design.getByRole('button', { name: 'Save feedback', exact: true })).toBeEnabled()
  await expect(section).toHaveValue('shore-first')
  await expect(words).toHaveValue(later)
  await design.getByRole('button', { name: 'Check revision terms' }).click()
  await expect(design.getByRole('checkbox', { name: 'Use these revision terms' })).toBeVisible()
  expect(state.quotes).toEqual([expect.objectContaining({ feedbackId: third.id })])
  expect(state.starts).toHaveLength(0)
})

test('withholds a pending choice missing from the fresh authorized feedback list', async ({ page }) => {
  const { state, design, first } = await openTwoSavedComments(page)
  const saved = design.getByLabel('Saved feedback')
  state.loseFeedbackReply = true
  await saveFeedbackComment(design, 'handover', 'Keep the third handover label by the vessel note.')
  await expect(design.getByText('Not confirmed.', { exact: true })).toBeVisible()
  await saved.selectOption(first.id)
  await page.route('**/feedback', (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const allowed = [...state.keptFeedback.values()].filter((item) => item.id !== first.id).toReversed()
    return route.fulfill({ json: allowed })
  })
  await page.reload()
  await openBrief(page, true)
  await preview(page)
  await feedback(page, 2)
  await expect(saved.locator('option')).toHaveCount(2)
  await expect(saved.locator('option:checked')).toHaveText(
    'Vessel handover · Keep the third handover label by the vessel note.',
  )
  await design.getByRole('button', { name: 'Check original feedback' }).click()
  await expect(design.getByRole('button', { name: 'Check original feedback' })).toHaveCount(0)
  await design.getByRole('button', { name: 'Check revision terms' }).click()
  await expect(design.getByRole('checkbox', { name: 'Use these revision terms' })).toBeVisible()
  const third = [...state.keptFeedback.values()][2]
  if (!third) throw new Error('need the latest authorized feedback receipt')
  expect(state.quotes.at(-1)).toMatchObject({ feedbackId: third.id })
  expect(
    state.quotes.some(
      (quote) => typeof quote === 'object' && quote !== null && Reflect.get(quote, 'feedbackId') === first.id,
    ),
  ).toBe(false)
  expect(state.saves[2]).toEqual(state.saves[3])
})

test('recovers the late original receipt after Home and checks access before exposing it', async ({ page }) => {
  const fixture = await finch(page)
  // Hold the authorized response at the browser's fetch boundary while navigation remounts the workspace.
  await page.addInitScript(() => {
    // The headless shell has no local speech service for the Home composer.
    Reflect.deleteProperty(window, 'SpeechRecognition')
    const fetch = window.fetch
    window.fetch = async (input, init) => {
      const response = await fetch(input, init)
      const url = input instanceof Request ? input.url : input.toString()
      if (init?.method === 'POST' && url.endsWith('/native-static-designs')) {
        document.documentElement.dataset.fixtureNativeResponse = String(response.status)
        await new Promise<void>((finish) =>
          window.addEventListener('fixture-release-native-design', () => finish(), { once: true }),
        )
      }
      return response
    }
  })
  await page.goto(reviewPath)
  await openBrief(page)
  const design = workspace(page)
  await design.evaluate((node) => node.setAttribute('data-before-home', 'original'))
  await accept(page)
  await expect.poll(() => fixture.attempts.length).toBe(1)
  await expect(page.locator('html')).toHaveAttribute('data-fixture-native-response', '202')
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await expect(design).toHaveCount(0)
  await page.goBack()
  await openBrief(page, true)
  await expect(design).not.toHaveAttribute('data-before-home', 'original')
  const couldRepeat = await design.getByRole('button', { name: 'Check original request' }).isVisible()
  fixture.receiptFailure = 'forbidden'
  await page.evaluate(() => window.dispatchEvent(new Event('fixture-release-native-design')))
  await expect(design.getByText('The design receipt is unavailable.')).toBeVisible()
  expect(couldRepeat).toBe(false)
  await expect(design.getByText('The accepted request is queued.')).toHaveCount(0)
  await expect(start(page)).toHaveCount(0)
  await expect(design.getByRole('button', { name: 'Dismiss unavailable receipt' })).toHaveCount(0)
  expect(fixture.attempts).toHaveLength(1)

  fixture.receiptFailure = null
  await design.getByRole('button', { name: 'Check again' }).click()
  await expect(design.getByText('The accepted request is queued.')).toBeVisible()
  expect(fixture.attempts).toHaveLength(1)
})

for (const recovered of [false, true]) {
  const phase = recovered ? 'the original feedback retry' : 'the first feedback acknowledgment'
  test(`keeps newer words and section after ${phase}`, async ({ page }) => {
    const { state } = await revisionFixture(page)
    const release = Promise.withResolvers<void>()
    if (recovered) state.loseFeedbackReply = true
    else state.feedbackGate = release.promise
    await page.goto(reviewPath)
    await openBrief(page)
    await accept(page)
    await preview(page)
    const words = await feedback(page, 2)
    const design = workspace(page)
    const scope = design.getByRole('combobox', { name: 'Section', exact: true })
    await scope.selectOption({ label: 'Vessel handover' })
    await words.fill(draft)
    await design.getByRole('button', { name: 'Save feedback', exact: true }).click()
    await expect.poll(() => state.saves.length).toBe(1)
    if (recovered) await expect(design.getByText('Not confirmed.', { exact: true })).toBeVisible()

    const later = 'Review the shore queue while the vessel’s reply is pending.'
    await scope.selectOption({ label: 'A · Shore queue first' })
    await words.fill(later)
    if (recovered) await design.getByRole('button', { name: 'Check original feedback' }).click()
    else release.resolve()

    await expect(design.getByText(draft, { exact: true })).toBeVisible()
    await expect(words).toHaveValue(later)
    await expect(scope.locator('option:checked')).toHaveText('A · Shore queue first')
    expect(state.saves).toHaveLength(recovered ? 2 : 1)
    if (recovered) expect(state.saves[1]).toEqual(state.saves[0])
    expect(state.starts).toHaveLength(0)
    expect(state.feedback?.target.sectionId).toBe('handover')
    expect(state.feedback?.text).toBe(draft)

    await page.reload()
    await openBrief(page, true)
    await preview(page)
    await expect(await feedback(page, 2)).toHaveValue(later)
    await expect(scope.locator('option:checked')).toHaveText('A · Shore queue first')
  })
}

for (const hasB2 of [false, true]) {
  const phase = hasB2 ? 'on earlier B1 after B2' : 'on the original B1'
  test(`reconciles delayed feedback after Home ${phase} without a duplicate save`, async ({ page }) => {
    const { state } = await revisionFixture(page)
    state.published = hasB2
    const release = Promise.withResolvers<void>()
    state.feedbackGate = release.promise
    await page.addInitScript(() => {
      // The headless shell does not supply the optional speech service in Home.
      Reflect.deleteProperty(window, 'SpeechRecognition')
    })
    await page.goto(reviewPath)
    await openBrief(page)
    await accept(page)
    await preview(page)
    const words = await feedback(page, 2)
    const design = workspace(page)
    const save = design.getByRole('button', { name: 'Save feedback', exact: true })
    const section = design.getByRole('combobox', { name: 'Section', exact: true })
    await section.selectOption({ label: 'Vessel handover' })
    await words.fill(draft)
    await save.click()
    await expect.poll(() => state.saves.length).toBe(1)
    await page.getByRole('button', { name: 'Home', exact: true }).click()
    await expect(design).toHaveCount(0)
    await page.goBack()
    await openBrief(page, true)
    await preview(page)
    await expect(await feedback(page, 2)).toHaveValue(draft)
    const confirmedRead = page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' && response.url().endsWith('/feedback') && response.status() === 200,
    )
    release.resolve()
    await confirmedRead
    await expect(design.getByText(draft, { exact: true })).toBeVisible()
    await expect(words).toHaveValue('')
    await expect(save).toBeDisabled()
    expect(state.saves).toHaveLength(1)

    await section.selectOption({ label: 'Vessel handover' })
    await words.fill(draft)
    await save.click()
    await expect.poll(() => state.keptFeedback.size).toBe(2)
    expect(state.saves[1]?.key).not.toBe(state.saves[0]?.key)
    expect(state.saves[1]?.body).toEqual(state.saves[0]?.body)
    await expect(words).toHaveValue('')
  })
}

test('keeps longer local drafts and sends at most 1,000 Unicode code points', async ({ page }) => {
  const { state } = await revisionFixture(page)
  await page.goto(reviewPath)
  await openBrief(page)
  await accept(page)
  await preview(page)
  const words = await feedback(page, 2)
  const design = workspace(page)
  const save = design.getByRole('button', { name: 'Save feedback', exact: true })
  await design.getByRole('combobox', { name: 'Section', exact: true }).selectOption({ label: 'Vessel handover' })
  const longer = 'x'.repeat(1001)
  await words.fill(longer)
  await expect(design.getByText('1,001 of 1,000 characters for saved feedback.')).toBeVisible()
  await expect(save).toBeDisabled()
  await page.reload()
  await openBrief(page, true)
  await preview(page)
  await expect(await feedback(page, 2)).toHaveValue(longer)
  await expect(save).toBeDisabled()
  expect(state.saves).toHaveLength(0)
  const allowed = '😀'.repeat(1000)
  await words.fill(allowed)
  await expect(design.getByText('1,000 of 1,000 characters for saved feedback.')).toBeVisible()
  await save.click()
  await expect(words).toHaveValue('')
  expect(state.feedback?.text).toBe(allowed)
  expect(state.saves).toHaveLength(1)
})

test('recovers a historical whitespace receipt and leaves new blank feedback unsent', async ({ page }) => {
  const { state } = await revisionFixture(page)
  await page.goto(reviewPath)
  await openBrief(page)
  await accept(page)
  await preview(page)
  const words = await feedback(page, 2)
  const design = workspace(page)
  const save = design.getByRole('button', { name: 'Save feedback', exact: true })
  await design.getByRole('combobox', { name: 'Section', exact: true }).selectOption({ label: 'Vessel handover' })

  await expect(save).toBeDisabled()
  for (const blank of [' ', '\t\n', '\u00a0', ' \t\u00a0\n ']) {
    await words.fill(blank)
    await expect(design.getByText('Enter a change before saving.')).toBeVisible()
    await expect(save).toBeDisabled()
  }
  expect(state.saves).toHaveLength(0)

  state.loseFeedbackReply = true
  await words.fill(draft)
  await save.click()
  await expect(design.getByText('Not confirmed.', { exact: true })).toBeVisible()
  const original = state.saves[0]
  if (!original?.key || typeof original.body !== 'object' || original.body === null || !state.feedback)
    throw new Error('need the held feedback and its server receipt')

  // Simulate an existing intent and receipt from a client that could submit visible whitespace.
  const historical = ' \t\u00a0\n'
  state.feedback.text = '\u00a0'
  await page.evaluate(
    ({ key, text }) => {
      const entries = Object.keys(sessionStorage).filter((entry) => entry.startsWith('sophia.held.v1:'))
      for (const entry of entries) {
        const record: unknown = JSON.parse(sessionStorage.getItem(entry) ?? 'null')
        if (typeof record !== 'object' || record === null || Reflect.get(record, 'key') !== key) continue
        const body: unknown = Reflect.get(record, 'body')
        if (typeof body !== 'object' || body === null) throw new Error('need the historical body')
        sessionStorage.setItem(entry, JSON.stringify({ ...record, body: { ...body, text } }))
        return
      }
      throw new Error('need the historical held-write slot')
    },
    { key: original.key, text: historical },
  )
  await page.reload()
  await openBrief(page, true)
  await preview(page)
  await feedback(page, 2)
  await design.getByRole('button', { name: 'Check original feedback' }).click()
  await expect.poll(() => state.saves.length).toBe(2)
  expect(state.saves[1]).toEqual({ key: original.key, body: { ...original.body, text: historical } })
  expect(state.keptFeedback.size).toBe(1)
  await expect(design.getByRole('button', { name: 'Check original feedback' })).toHaveCount(0)
  await expect(design.getByRole('combobox', { name: 'Saved feedback' })).toHaveValue(state.feedback.id)

  await words.fill('Recheck the shore handoff.')
  await save.click()
  await expect.poll(() => state.keptFeedback.size).toBe(2)
  expect(state.saves[2]?.key).not.toBe(original.key)
  await expect(words).toHaveValue('')
})

test('offers a fresh unchecked Brief after authorized research ends without starting HTML', async ({ page }) => {
  const reason = 'The HTML was not designed: no capture renderer was asking for work when the report was published'
  const state = await finch(page, { published: true, html: { state: 'not_started', reason } })
  await page.goto(reviewPath)
  await openBrief(page)
  await accept(page)

  const design = workspace(page)
  const clear = design.getByRole('button', { name: 'Clear this request from the workspace' })
  await expect(design.getByText(`${reason}.`, { exact: true })).toBeVisible()
  await expect(clear).toBeVisible()
  await expect(design.getByRole('button', { name: 'Read static preview' })).toHaveCount(0)
  await expect(design.getByRole('button', { name: 'Ask Sophia about this design' })).toHaveCount(0)

  state.denyTaskRead = true
  await page.reload()
  await openBrief(page, true)
  await expect(design.getByText('This design’s task status is unavailable.')).toBeVisible()
  await expect(clear).toHaveCount(0)
  await expect(start(page)).toHaveCount(0)

  state.denyTaskRead = false
  state.updated = true
  await page.reload()
  await openBrief(page, true)
  await expect(clear).toBeVisible()
  await clear.focus()
  await page.keyboard.press('Enter')
  await expect(design.getByRole('button', { name: 'Design from Brief', exact: true })).toBeFocused()
  await expect(design.getByText('USD 3.00')).toBeVisible()
  await expect(start(page)).toBeDisabled()
  await expect(confirm(page)).not.toBeChecked()
  expect(state.attempts).toHaveLength(1)
})

async function workQuestionFixtures(page: Page) {
  const thread = {
    id: '00000000-0000-4000-8000-0000000000c1',
    title: 'Finch Work',
    summary: null,
    lastAt: '2026-12-08T10:00:00Z',
    contributors: [],
    sophia: false,
    openQuestions: 0,
    output: null,
  }
  const posted: Array<{ key: string | undefined; body: unknown }> = []
  const checks: Array<string | null> = []
  const relatedRevisionId = '00000000-0000-4000-8000-0000000000c2'
  let available = false
  let includeRelated = true
  await page.route(/\/api\/v1\/projects\/[^/]+\/conversations$/, (route) =>
    route.fulfill({ json: wireList([thread], {}, { lastShown: false, viewer: false, admin: true }) }),
  )
  await page.route(/\/native-static-designs\/[^/]+\/question(?:\?.*)?$/, async (route) => {
    const request = route.request()
    if (request.method() === 'GET') {
      const query = new URL(request.url()).searchParams
      expect(query.get('conversationId')).toBe(thread.id)
      checks.push(query.get('viewedVersionId'))
      return route.fulfill({ json: available && includeRelated ? { available, relatedRevisionId } : { available } })
    }
    if (request.method() !== 'POST') return route.fallback()
    posted.push({ key: request.headers()['idempotency-key'], body: request.postDataJSON() })
    if (posted.length === 1) return route.abort('connectionreset')
    return route.fulfill({
      status: 403,
      json: { code: 'forbidden', message: 'Fixture reply egress revoked', requestId: thread.id, retry: 'never' },
    })
  })

  return {
    thread,
    posted,
    checks,
    relatedRevisionId,
    approve: () => {
      available = true
    },
    revokeRelated: () => {
      includeRelated = false
    },
  }
}

test('opens a named Work question for the verified older design and retries only its original subject', async ({
  page,
}) => {
  await finch(page, { updated: true, published: true })
  const { thread, posted, checks, relatedRevisionId, approve } = await workQuestionFixtures(page)
  await page.goto(reviewPath)
  await openBrief(page)
  await accept(page)
  await expect(workspace(page).getByRole('heading', { name: title })).toBeVisible()
  await expect(workspace(page).getByRole('button', { name: 'Ask Sophia about this design' })).toHaveCount(0)
  const older = await workspace(page).getByLabel('Displayed version').inputValue()
  await preview(page)
  const ask = () => workspace(page).getByRole('button', { name: 'Ask Sophia about this design' }).click()
  const sheet = page.getByRole('dialog', { name: 'Ask about this design in Work' })
  const select = () => sheet.getByLabel('Existing Work conversation').selectOption({ label: thread.title })
  await ask()
  await expect(sheet.getByText('About version 2', { exact: false })).toBeVisible()
  await select()
  const question = 'Who acts first, and what is happening now?'
  await sheet.getByLabel('Your question').fill(question)
  await expect(sheet.getByText('An approved Work reply resource or the design evidence is unavailable.')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Send question' })).toBeDisabled()
  expect(posted).toEqual([])

  await sheet.getByRole('button', { name: 'Close' }).click()
  approve()
  await ask()
  await select()
  await sheet.getByLabel('Your question').fill(question)
  await expect(sheet.getByText('the stage of its approved revision', { exact: false })).toBeVisible()
  await sheet.getByRole('button', { name: 'Send question' }).click()
  await expect(sheet.getByText('Send isn’t confirmed.', { exact: false })).toBeVisible()
  expect(posted[0]?.body).toEqual({
    conversationId: thread.id,
    viewedVersionId: older,
    relatedRevisionId,
    text: question,
  })

  await sheet.getByRole('button', { name: 'Close' }).click()
  const version = workspace(page).getByLabel('Displayed version')
  await version.selectOption({ label: 'Version 3' })
  await expect(
    workspace(page).locator('iframe.report-html-frame').contentFrame().getByText(`B2: ${draft}`),
  ).toBeVisible()
  await ask()
  await expect(sheet.getByLabel('Your question')).toHaveValue('')
  await expect(sheet.getByRole('button', { name: 'Retry Send' })).toHaveCount(0)
  await sheet.getByRole('button', { name: 'Close' }).click()
  await version.selectOption({ label: 'Version 2' })
  await ask()
  await expect(sheet.getByLabel('Your question')).toHaveValue(question)
  await sheet.getByRole('button', { name: 'Retry Send' }).click()
  await expect(sheet.getByRole('alert')).toContainText('Work can’t answer about this design now.')
  expect(posted).toHaveLength(2)
  expect(posted[0]).toEqual(posted[1])
  expect(checks.every((versionId) => versionId === older)).toBe(true)
})

async function personalHasNoDraft(page: Page, question: string) {
  await page.goto('/personal')
  await expect(page).toHaveURL(/\/personal$/u)
  await expect(page.getByRole('dialog', { name: 'Ask about this design in Work' })).toHaveCount(0)
  expect(
    await page
      .locator('textarea')
      .evaluateAll((fields) => fields.flatMap((f) => (f instanceof HTMLTextAreaElement ? [f.value] : []))),
  ).not.toContain(question)
}

async function escapeOnePanelAtATime(page: Page, sheet: Locator, words: Locator) {
  const ask = workspace(page).getByRole('button', { name: 'Ask Sophia about this design' })
  const brief = page.getByRole('complementary', { name: 'Brief', exact: true })
  await words.press('Escape')
  await expect(sheet).toHaveCount(0)
  await expect(brief).toBeVisible()
  await expect(ask).toBeFocused()
  await ask.press('Escape')
  await expect(brief).toBeHidden()
  await page.locator('.panel-toggles [data-panel="brief"]').click()
  await expect(ask).toBeVisible()
}

test('keeps unsent design question and destination through close, scope changes and reload', async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(window, 'SpeechRecognition'))
  await finch(page, { updated: true, published: true })
  const { thread, posted, approve, revokeRelated } = await workQuestionFixtures(page)
  approve()
  await page.goto(reviewPath)
  await openBrief(page)
  await accept(page)
  await preview(page)
  const ask = () => workspace(page).getByRole('button', { name: 'Ask Sophia about this design' }).click()
  const sheet = page.getByRole('dialog', { name: 'Ask about this design in Work' })
  const words = sheet.getByLabel('Your question')
  const destination = sheet.getByLabel('Existing Work conversation')
  const close = () => sheet.getByRole('button', { name: 'Close' }).click()
  const question = 'Where does this draft belong while the vessel responds?'
  await ask()
  await destination.selectOption({ label: thread.title })
  await words.fill(question)
  const send = sheet.getByRole('button', { name: 'Send question' })
  await expect(send).toBeEnabled()
  await escapeOnePanelAtATime(page, sheet, words)
  await ask()
  await expect(words).toHaveValue(question)
  await expect(destination).toHaveValue(thread.id)
  await close()

  await page.getByRole('tab', { name: 'Chat', exact: true }).click()
  await expect(page.getByRole('complementary', { name: 'Chat', exact: true })).toBeVisible()
  await expect(words).toHaveCount(0)
  await page.getByRole('tab', { name: 'Brief', exact: true }).click()
  const selector = workspace(page).getByLabel('Displayed version')
  await selector.selectOption({ label: 'Version 3' })
  await ask()
  await expect(words).toHaveValue('')
  await expect(destination).toHaveValue('')
  await close()
  await selector.selectOption({ label: 'Version 2' })

  revokeRelated()
  await page.reload()
  await openBrief(page, true)
  await preview(page)
  await ask()
  await expect(words).toHaveValue(question)
  await expect(destination).toHaveValue(thread.id)
  await expect(sheet.getByText('The draft’s approved context has changed.', { exact: false })).toBeVisible()
  await expect(send).toBeDisabled()
  await sheet.getByRole('button', { name: 'Discard draft' }).click()
  await expect(words).toHaveValue('')
  await expect(destination).toHaveValue('')
  await close()
  await ask()
  await expect(words).toHaveValue('')
  await expect(destination).toHaveValue('')
  await words.fill(question)
  await close()
  await personalHasNoDraft(page, question)
  expect(posted).toEqual([])
})
