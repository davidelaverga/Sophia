import { expect, test, type Page } from '@playwright/test'

// Reconnecting, said over video too (docs/plans/reconnecting-on-video.md): with video on the stage a dropped link
// showed frozen tiles and no word; Sophia's line, which says it, is drawn only without video. The fake LiveKit loses
// the link and brings it back (`window.fixture.linkLost`). Every name is synthetic.

const stage = (page: Page) => page.getByRole('region', { name: 'Project room' })
const reconnecting = (page: Page) => stage(page).getByRole('status').filter({ hasText: 'Reconnecting…' })

async function joinedStage(page: Page, mode: 'gallery' | 'light') {
  const room = stage(page)
  await expect(room).toHaveAttribute('data-mode', mode)
  // The stage can already be visible while the room token or connection is pending.
  await expect(room).toHaveAttribute('data-live', 'true')
  await expect(page.getByRole('button', { name: 'Microphone', exact: true })).toHaveAttribute('aria-pressed', 'true')
  return room
}

async function setLinkLost(page: Page, lost: boolean) {
  await page.evaluate((isLost) => {
    const fixture = window.fixture
    if (!fixture) throw new Error('The room fixture did not start')
    fixture.linkLost(isLost)
  }, lost)
}

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => url.origin !== 'http://127.0.0.1:5199',
    (route) => route.abort(),
  )
})

test('reconnecting · with cameras on, a lost link says so over the tiles, and the word goes when it is back', async ({
  page,
}) => {
  await page.goto('/room.html?call=on&people=2&video=camera')
  await joinedStage(page, 'gallery')
  await setLinkLost(page, true)
  await expect(reconnecting(page)).toBeVisible()
  await setLinkLost(page, false)
  await expect(reconnecting(page)).toHaveCount(0)
})

test('reconnecting · without video, Sophia’s line says it, as before', async ({ page }) => {
  await page.goto('/room.html?call=on&people=2')
  const room = await joinedStage(page, 'light')
  const line = room.locator('.line-text')
  await setLinkLost(page, true)
  await expect(line).toHaveText('Reconnecting…')
  await setLinkLost(page, false)
  await expect(line).not.toHaveText('Reconnecting…')
})
