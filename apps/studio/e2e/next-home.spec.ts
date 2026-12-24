// The Violet pilot's Home on its own fixture page (fixtures/next-home.html: the repository's canned needs read through
// the Studio's own client, simulated, fictional people). The card surface as a person meets it: a card opens as a
// dialog over the page and gives the focus back, the lead carries a private aside, a live room shows its people, and
// the cards keep their size and their places on a phone and on a desk.
import { expect, test, type Page } from '@playwright/test'

const PAGE = '/next-home.html'
const cards = (page: Page) => page.locator('[data-next] .vs-slot > .vs-stays .vs-card')

async function open(page: Page, query = '') {
  await page.goto(`${PAGE}${query}`)
  await expect(page.locator('[data-next] .vs-slot').first()).toBeVisible({ timeout: 15_000 })
}

test.describe('next home · a card opens as a dialog', () => {
  test('pressing a card brings its focus view forward with a veil, and Esc closes it and the focus returns to the opener', async ({
    page,
  }) => {
    await open(page)
    const card = page.locator('.vs-slot', { hasText: 'Ship the retry' })
    const opener = card.locator('[data-opener]')
    await expect(opener).toHaveAccessibleName(/Open/)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await opener.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog).toHaveAttribute('aria-modal', 'true')
    await expect(dialog).toContainText('Ship the retry')
    await expect(page.locator('[data-veil]')).toBeVisible()
    // The card stays in its place, unseen and inert, so nothing around it moves.
    await expect(card).toHaveAttribute('data-open', 'true')
    await expect(card.locator('.vs-stays')).toHaveAttribute('inert', '')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('[data-veil]')).toHaveCount(0)
    await expect(card).not.toHaveAttribute('data-open', /.*/)
    await expect(opener).toBeFocused()
  })
})

test.describe('next home · closing and keeping to a dialog', () => {
  test('a press on the veil closes it too, and the focus returns to the same opener', async ({ page }) => {
    await open(page)
    const opener = page.locator('.vs-slot', { hasText: 'Claude Code asks' }).locator('[data-opener]')
    await opener.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.locator('[data-veil]').click({ position: { x: 4, y: 4 } })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(opener).toBeFocused()
  })

  test('the Close press closes it and returns the focus', async ({ page }) => {
    await open(page)
    const opener = page.locator('.vs-slot', { hasText: 'Marco Pereira' }).locator('[data-opener]')
    await opener.click()
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(opener).toBeFocused()
  })

  test('Tab stays inside the dialog, forward and back', async ({ page }) => {
    await open(page)
    await page.locator('.vs-slot', { hasText: 'Ship the retry' }).locator('[data-opener]').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    const inside = () => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab')
      expect(await inside(), `Tab ${i + 1}`).toBe(true)
    }
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Shift+Tab')
      expect(await inside(), `Shift+Tab ${i + 1}`).toBe(true)
    }
  })

  test('every card has an opener, and a pill card’s focus view holds the press its card leaves out', async ({
    page,
  }) => {
    await open(page)
    await expect(page.locator('[data-next] [data-opener]')).toHaveCount(await cards(page).count())
    const reply = page.locator('.vs-slot', { hasText: 'launch date' })
    await expect(reply.getByRole('button', { name: 'Read', exact: true })).toHaveCount(0)
    await reply.locator('[data-opener]').click()
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Read', exact: true })).toBeVisible()
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Mark seen' })).toBeVisible()
  })
})

test.describe('next home · the aside and the people', () => {
  test('the lead shows the private aside, marked as seen by this person alone, and no other card does', async ({
    page,
  }) => {
    await open(page)
    const lead = page.locator('.vs-card[data-lead="true"]')
    await expect(lead).toHaveCount(1)
    const aside = lead.locator('[data-aside]')
    await expect(aside).toHaveCount(1)
    await expect(aside).toContainText('Only you see this')
    await expect(aside).toContainText(/more things? wait/)
    await expect(page.locator('[data-next] [data-aside]')).toHaveCount(1)
    // Its focus view carries it too.
    await lead.locator('xpath=ancestor::*[@data-slot]').locator('[data-opener]').click()
    await expect(page.getByRole('dialog').locator('[data-aside]')).toContainText('Only you see this')
  })

  test('a live room shows its people as chips, named once in a label', async ({ page }) => {
    await open(page, '?room=1&without=permission:wait-w1')
    const room = page.locator('.vs-slot', { hasText: 'Atlas launch' })
    const people = room.locator('.vs-people').first()
    await expect(people).toBeVisible()
    await expect(people).toHaveAttribute('role', 'img')
    await expect(people).toHaveAttribute('aria-label', /^In the room: Ana Ruiz, Marco Pereira, Li Wei, Noor Haddad/)
    await expect(people.locator('.vs-person:not(.vs-person-more)')).toHaveCount(4)
    await expect(people.locator('.vs-person-more')).toHaveText('+1')
    await expect(people.locator('.vs-person').first()).toHaveText('AR')
  })

  test('the aside counts what else waits in the lead’s project, and drops what is gone', async ({ page }) => {
    await open(page)
    await expect(page.locator('[data-next] [data-aside]')).toContainText('3 more things wait on you in Fixture project')
    await open(page, '?without=permission:wait-w1')
    await expect(page.locator('[data-next] [data-aside]')).toContainText('2 more things wait on you in Fixture project')
  })
})

/** Whether two cards share some of their width: one stands under the other, not beside it. */
const overlaps = (a: { left: number; right: number }, b: { left: number; right: number }) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 100

test.describe('next home · the arrangement', () => {
  test('at 1280 px the lower-left card stands directly under the upper-left card', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await open(page)
    await expect(cards(page)).toHaveCount(5)
    const stood = () =>
      cards(page).evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect()
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }
        }),
      )
    // The cards settle in and the layout hook lifts the lower ones: wait for the lower left to stand close under.
    await expect.poll(async () => ((await stood())[3]?.top ?? 1e9) - ((await stood())[1]?.bottom ?? 0)).toBeLessThan(40)
    const boxes = await stood()
    const [, upperLeft, upperRight, lowerLeft, lowerRight] = boxes
    expect(upperLeft && lowerLeft && upperRight && lowerRight).toBeTruthy()
    if (!upperLeft || !lowerLeft || !upperRight || !lowerRight) return
    // Left under left, right under right (the cards are staggered, so their columns overlap rather than match), and
    // nothing hangs in a hole.
    expect(overlaps(lowerLeft, upperLeft)).toBe(true)
    expect(lowerLeft.top - upperLeft.bottom).toBeGreaterThanOrEqual(0)
    expect(lowerLeft.top - upperLeft.bottom).toBeLessThan(40)
    expect(overlaps(lowerRight, upperRight)).toBe(true)
    expect(lowerRight.top - upperRight.bottom).toBeGreaterThanOrEqual(0)
    expect(lowerRight.top - upperRight.bottom).toBeLessThan(40)
  })
})

test.describe('next home · on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('cards stand in one row that scrolls sideways: the one in front is whole, its neighbour peeks, the page itself never scrolls sideways', async ({
    page,
  }) => {
    await open(page, '?room=1')
    await expect(cards(page)).toHaveCount(5)
    await expect(cards(page).first()).toHaveAttribute('data-front', '')
    const boxes = await cards(page).evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) }
      }),
    )
    const [front, next] = boxes
    expect(front && front.left >= 0 && front.right <= 390, JSON.stringify(front)).toBe(true)
    expect(front?.width).toBeGreaterThanOrEqual(280)
    expect(next && next.left < 390 && next.left > 340, JSON.stringify(next)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })

  test('scrolling the row brings the next card to the front, and the dots follow', async ({ page }) => {
    await open(page, '?room=1')
    await expect(page.locator('[data-dots] [data-on]')).toHaveCount(1)
    await cards(page).nth(1).scrollIntoViewIfNeeded()
    await page.locator('.vs-cards').evaluate((row, card) => {
      const el = row.querySelectorAll<HTMLElement>(card)[1]
      el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' })
    }, '.vs-stays > .vs-card')
    await expect(cards(page).nth(1)).toHaveAttribute('data-front', '')
    await expect(cards(page).first()).not.toHaveAttribute('data-front', '')
    await expect(page.locator('[data-dots] > :nth-child(2)')).toHaveAttribute('data-on', 'true')
    const second = await cards(page).nth(1).boundingBox()
    expect(second && second.x >= 0 && second.x + second.width <= 390, JSON.stringify(second)).toBe(true)
  })
})
