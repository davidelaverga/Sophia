import { expect, test, type Page } from '@playwright/test'

const stage = (page: Page) => page.locator('.room-stage')
const panel = (page: Page) => page.getByRole('complementary', { name: 'Chat', exact: true })
const chatToggle = (page: Page) => stage(page).getByRole('button', { name: 'Chat', exact: true })
const chatTab = (page: Page) => panel(page).getByRole('tab', { name: 'Chat', exact: true })
const writeToSophia = (page: Page) => stage(page).getByRole('button', { name: 'Write to Sophia', exact: true })
const join = (page: Page) => panel(page).getByRole('button', { name: 'Join in text to chat with Sophia' })
const composer = (page: Page) => panel(page).getByRole('textbox')

function roomEffects(page: Page) {
  return page.evaluate(() =>
    (window.fixture?.served ?? []).filter((entry) => entry === 'room-token' || entry.startsWith('contribution:')),
  )
}

test.beforeEach(async ({ context, page, baseURL }) => {
  const local = new URL(baseURL ?? 'http://127.0.0.1:5199')
  await context.route(
    (url) => url.origin !== local.origin,
    (route) => route.abort(),
  )
  await context.routeWebSocket(
    (url) => url.host !== local.host,
    (socket) => socket.close(),
  )
  await page.goto('/room.html?fresh=1')
})

for (const viewport of [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
]) {
  for (const key of ['Tab', 'Shift+Tab']) {
    test(`@phone ${viewport.width}px · ${key} can reach the header and Chat, and skips the covered Room`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await chatToggle(page).tap()
      await expect(chatTab(page)).toBeFocused()
      const reached = new Set<string>()
      for (let step = 0; step < 32; step++) {
        await page.keyboard.press(key)
        const focus = await page.evaluate(() => {
          const active = document.activeElement
          return {
            stage: !!active?.closest('.room-stage'),
            panel: !!active?.closest('.side-panel'),
            header: !!active?.closest('.topbar'),
            label: active?.getAttribute('aria-label') ?? active?.textContent.trim().slice(0, 60),
          }
        })
        expect(focus.stage, `${key} press ${step + 1} reached ${focus.label}`).toBe(false)
        if (focus.panel) reached.add('Chat')
        if (focus.header) reached.add('header')
      }
      expect([...reached]).toEqual(expect.arrayContaining(['Chat', 'header']))
      expect(await roomEffects(page)).toEqual([])
    })
  }

  test(`@phone ${viewport.width}px · a linked Chat opens on its tab without starting a conversation`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.goto('/room.html?fresh=1&panel=chat')
    await expect(chatTab(page)).toBeFocused()
    await expect(composer(page)).not.toBeFocused()
    expect(await roomEffects(page)).toEqual([])
    await page.keyboard.press('Escape')
    await expect(chatToggle(page)).toBeFocused()
  })

  test(`@phone ${viewport.width}px · Close and Escape expose Write to Sophia and keep a Room draft through explicit Join`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await chatToggle(page).tap()
    await expect(chatTab(page)).toBeFocused()
    const draft = 'Fictional unsent Room draft'
    await composer(page).fill(draft)
    await panel(page).getByRole('button', { name: 'Close', exact: true }).tap()
    await expect(panel(page)).toBeHidden()
    await expect(chatToggle(page)).toBeFocused()

    await writeToSophia(page).tap()
    await expect(join(page)).toBeFocused()
    await expect(join(page)).toBeInViewport()
    await expect(join(page)).toHaveAccessibleDescription('Others see you in the room. Your microphone stays off.')
    await expect(composer(page)).toHaveAttribute('placeholder', 'Message the room…')
    await expect(composer(page)).toHaveValue(draft)
    await page.keyboard.press('Escape')
    await expect(panel(page)).toBeHidden()
    await expect(chatToggle(page)).toBeFocused()

    await writeToSophia(page).tap()
    await expect(join(page)).toBeFocused()
    expect(await roomEffects(page)).toEqual([])
    await join(page).tap()
    await expect(composer(page)).toBeFocused()
    await expect(composer(page)).toHaveAttribute('placeholder', 'Message the room…')
    await expect(composer(page)).toHaveValue(draft)
    expect(await roomEffects(page)).toEqual(['room-token'])
  })
}

test('Room and Chat stay interactive side by side, and focus follows when the viewport covers the Room', async ({
  page,
}) => {
  await chatToggle(page).click()
  await expect(composer(page)).toBeFocused()
  await writeToSophia(page).click()
  await expect(join(page)).toBeFocused()
  await chatTab(page).click()
  await page.keyboard.press('Shift+Tab')
  await expect(stage(page).getByRole('button', { name: 'Brief', exact: true })).toBeFocused()

  await page.setViewportSize({ width: 760, height: 800 })
  await expect(chatTab(page)).toBeFocused()
  await expect(stage(page)).toHaveJSProperty('inert', true)

  await page.setViewportSize({ width: 761, height: 800 })
  await expect(stage(page)).toHaveJSProperty('inert', false)
  await expect(chatTab(page)).toBeFocused()
  await writeToSophia(page).click()
  await expect(join(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(chatToggle(page)).toBeFocused()
  expect(await roomEffects(page)).toEqual([])
})
