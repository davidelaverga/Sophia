// The Violet pilot's look (VP-01, fixtures/next-look.html): the field, Sophia's light and three cards in each of two
// candidate treatments. Measured, not judged: contrast with e2e/contrast.ts, pill sizes, equal widths, reduced motion.
// That the generated CSS is current is checked by src/next/theme/tokens.test.ts (node:test), not here.
import { expect, test, type Page } from '@playwright/test'
import { contrastOf, lowContrast } from './contrast.ts'

const PAGE = '/next-look.html'
const CARDS = ['pill', 'tiles', 'action'] as const

async function open(page: Page, query = '') {
  await page.goto(`${PAGE}${query}`)
  await expect(page.locator('[data-next] [data-card]')).toHaveCount(6, { timeout: 15_000 })
}

/** The widths of an action card's two pills in one candidate. */
const pillWidths = (page: Page, candidate: 'a' | 'b') =>
  page
    .locator(`[data-candidate="${candidate}"] [data-card="action"] .vn-pill`)
    .evaluateAll((pills) => pills.map((p) => p.getBoundingClientRect().width))

test('next look · every text in the cards, the pills and the composer reaches 4.5:1 on its real ground', async ({
  page,
}) => {
  await open(page)
  expect(await lowContrast(page, '[data-next]')).toEqual([])
})

test('next look · the contrast check can fail: a card word set in the halo is caught', async ({ page }) => {
  await open(page)
  await page
    .locator('[data-card="pill"] .vn-scope span')
    .first()
    .evaluate((el) => {
      el.style.color = 'var(--vn-color-card-hairline)'
    })
  const found = await lowContrast(page, '[data-next]')
  expect(found.length).toBeGreaterThan(0)
})

test('next look · every pill and the composer have a boundary or fill of at least 3:1', async ({ page }) => {
  await open(page)
  const seen = await page.locator('.vn-pill, .vn-composer').evaluateAll((els) =>
    els.map((el) => {
      const own = getComputedStyle(el)
      const filled = el.getAttribute('data-kind') === 'primary'
      const grounds: string[] = []
      for (let up = el.parentElement; up; up = up.parentElement) grounds.push(getComputedStyle(up).backgroundColor)
      return { name: el.textContent.trim(), ink: filled ? own.backgroundColor : own.borderTopColor, grounds }
    }),
  )
  expect(seen.length).toBe(6)
  for (const { name, ink, grounds } of seen) {
    const ratio = contrastOf({ words: name, ink, opacity: 1, grounds, size: 13 })
    expect(ratio, name).toBeGreaterThanOrEqual(3)
  }
})

test('next look · each card says whose it is, with a state word and that it is simulated', async ({ page }) => {
  await open(page)
  for (const candidate of ['a', 'b']) {
    for (const card of CARDS) {
      const scope = page.locator(`[data-candidate="${candidate}"] [data-card="${card}"] [data-scope]`)
      await expect(scope).toHaveCount(1)
      await expect(scope).toContainText(/only you|shared with \d+/)
      await expect(scope.locator('.vn-state')).not.toBeEmpty()
      await expect(scope).toContainText('simulated')
    }
  }
})

test('next look · a candidate’s secondary and primary pill are as wide as each other, and the two candidates agree', async ({
  page,
}) => {
  await open(page)
  const [aSecond = 0, aPrimary = 1] = await pillWidths(page, 'a')
  const [bSecond = 0, bPrimary = 1] = await pillWidths(page, 'b')
  expect(Math.abs(aSecond - aPrimary)).toBeLessThanOrEqual(1)
  expect(Math.abs(bSecond - bPrimary)).toBeLessThanOrEqual(1)
  expect(Math.abs(aPrimary - bPrimary)).toBeLessThanOrEqual(1)
})

test('next look · the candidates differ only in the primary pill’s ground and words', async ({ page }) => {
  await open(page)
  const looks = await page
    .locator('[data-kind="primary"]')
    .evaluateAll((pills) =>
      pills.map((p) => ({ bg: getComputedStyle(p).backgroundColor, ink: getComputedStyle(p).color })),
    )
  expect(looks).toEqual([
    { bg: 'rgb(29, 27, 34)', ink: 'rgb(251, 248, 243)' },
    { bg: 'rgb(85, 70, 184)', ink: 'rgb(255, 255, 255)' },
  ])
  const markup = (c: string) =>
    page.locator(`[data-candidate="${c}"] .vn-card`).evaluateAll((cards) => cards.map((card) => card.innerHTML))
  expect(await markup('a')).toEqual(await markup('b'))
})

test('next look · the field has its own light ground under either Studio appearance', async ({ page }) => {
  const grounds: string[] = []
  for (const theme of ['light', 'dark']) {
    await open(page, `?theme=${theme}`)
    grounds.push(await page.locator('[data-next]').evaluate((el) => getComputedStyle(el).backgroundColor))
    expect(await lowContrast(page, '[data-next]'), theme).toEqual([])
  }
  expect(grounds).toEqual(['rgb(243, 240, 249)', 'rgb(243, 240, 249)'])
})

test('next look · cards settle with opacity and a small move; Sophia’s light is embedded at rest', async ({ page }) => {
  await open(page)
  const enter = await page
    .locator('.vn-card')
    .first()
    .evaluate((el) => {
      const s = getComputedStyle(el)
      return { name: s.animationName, duration: s.animationDuration, ease: s.animationTimingFunction }
    })
  expect(enter).toEqual({ name: 'vn-card-in', duration: '0.24s', ease: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
  await expect(page.locator('[data-next] .light[data-mode="rest"]')).toHaveCount(1)
})

test('next look · under reduced motion nothing under the field runs on transform', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  const moving = await page.evaluate(() => {
    const field = document.querySelector('[data-next]')
    const running = document
      .getAnimations()
      .filter((a) => a.effect instanceof KeyframeEffect && field?.contains(a.effect.target))
      .filter((a) => a.effect instanceof KeyframeEffect && a.effect.getKeyframes().some((k) => 'transform' in k))
    const transitions = [...(field?.querySelectorAll('*') ?? [])]
      .map((el) => getComputedStyle(el))
      .filter((s) => /transform|all/.test(s.transitionProperty) && parseFloat(s.transitionDuration) > 0)
    return { running: running.length, transitions: transitions.length }
  })
  expect(moving).toEqual({ running: 0, transitions: 0 })
  const enter = await page
    .locator('.vn-card')
    .first()
    .evaluate((el) => getComputedStyle(el).animationName)
  expect(enter).toBe('vn-card-fade')
})

test('next look · @phone pills, the Room entrance and the composer are at least 40 px tall', async ({ page }) => {
  await open(page)
  const heights = await page
    .locator('.vn-pill, .vn-composer')
    .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height * 10) / 10))
  expect(heights.length).toBe(6)
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(40)
})

test('next look · @phone the candidates stack, nothing runs past the edge, and the text still reads', async ({
  page,
}) => {
  await open(page)
  const [a, b] = await Promise.all(['a', 'b'].map((c) => page.locator(`[data-candidate="${c}"]`).boundingBox()))
  expect(b?.y ?? 0).toBeGreaterThan((a?.y ?? 0) + (a?.height ?? 0) - 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(await lowContrast(page, '[data-next]')).toEqual([])
  const [aSecond = 0, aPrimary = 1] = await pillWidths(page, 'a')
  expect(Math.abs(aSecond - aPrimary)).toBeLessThanOrEqual(1)
})
